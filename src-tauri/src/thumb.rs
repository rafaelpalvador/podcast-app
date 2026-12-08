//! Miniaturas das capas (protocolo `thumb:`).
//!
//! Muitos feeds publicam a capa em 3000×3000. Mostrar isso numa lista de 48 px obriga o
//! WebView a baixar megabytes e decodificar ~36 MB de pixels por capa, o que trava a rolagem
//! e enche a memória no celular. Aqui a capa é baixada uma vez, recortada em quadrado,
//! reduzida para o tamanho pedido e guardada em disco como JPEG pequeno.

use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
};
use tauri::{http, Manager, Runtime};
use tokio::sync::{Notify, Semaphore};

const MAX_IMG_BYTES: usize = 15 * 1024 * 1024; // 15 MB
const MAX_CACHE_FILES: usize = 500;

fn sem() -> &'static Semaphore {
    static S: OnceLock<Semaphore> = OnceLock::new();
    S.get_or_init(|| Semaphore::new(4))
}

fn inflight() -> &'static Mutex<HashMap<String, Arc<Notify>>> {
    static M: OnceLock<Mutex<HashMap<String, Arc<Notify>>>> = OnceLock::new();
    M.get_or_init(|| Mutex::new(HashMap::new()))
}

static WRITE_COUNT: AtomicU64 = AtomicU64::new(0);

struct InflightGuard {
    key: String,
    notify: Arc<Notify>,
}
impl Drop for InflightGuard {
    fn drop(&mut self) {
        if let Ok(mut map) = inflight().lock() {
            map.remove(&self.key);
        }
        self.notify.notify_waiters();
    }
}

fn fnv(s: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", h)
}

fn cache_dir<R: Runtime>(app: &tauri::AppHandle<R>) -> Option<PathBuf> {
    let d = app.path().app_cache_dir().ok()?.join("capas");
    fs::create_dir_all(&d).ok()?;
    Some(d)
}

fn prune_cache(dir: PathBuf) {
    let Ok(rd) = fs::read_dir(&dir) else { return };
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = rd
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|s| s.to_str()) != Some("jpg") {
                return None;
            }
            let m = e.metadata().ok()?;
            let t = m.modified().unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            Some((t, p))
        })
        .collect();
    if files.len() <= MAX_CACHE_FILES {
        return;
    }
    files.sort_by_key(|(t, _)| *t);
    let drop_n = files.len().saturating_sub(MAX_CACHE_FILES - 80);
    for (_, p) in files.into_iter().take(drop_n) {
        let _ = fs::remove_file(p);
    }
}

fn reply(status: u16, ctype: &str, body: Vec<u8>) -> http::Response<Vec<u8>> {
    http::Response::builder()
        .status(status)
        .header("Content-Type", ctype)
        .header("Cache-Control", "public, max-age=31536000, immutable")
        .header("Access-Control-Allow-Origin", "*")
        .body(body)
        .unwrap_or_else(|_| http::Response::new(Vec::new()))
}

fn shrink(bytes: &[u8], size: u32) -> Option<Vec<u8>> {
    let img = image::load_from_memory(bytes).ok()?;
    let (w, h) = (img.width(), img.height());
    if w == 0 || h == 0 {
        return None;
    }
    let m = w.min(h);
    let sq = if w != h { img.crop_imm((w - m) / 2, (h - m) / 2, m, m) } else { img };
    let t = if m > size { sq.thumbnail_exact(size, size) } else { sq };
    let rgb = t.to_rgb8();
    let mut out = Vec::with_capacity(16 * 1024);
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 84);
    enc.encode_image(&rgb).ok()?;
    Some(out)
}

async fn read_cached(file: &Option<PathBuf>) -> Option<Vec<u8>> {
    let f = file.clone()?;
    tauri::async_runtime::spawn_blocking(move || fs::read(f).ok())
        .await
        .ok()
        .flatten()
}

/// `thumb://localhost/<url codificada>?s=<px>` (ou `http://thumb.localhost/...` no Android/Windows)
pub async fn handle<R: Runtime>(app: tauri::AppHandle<R>, uri: String) -> http::Response<Vec<u8>> {
    let parsed: http::Uri = match uri.parse() {
        Ok(u) => u,
        Err(_) => return reply(400, "text/plain", Vec::new()),
    };
    let raw = parsed.path().trim_start_matches('/');
    let src = percent_encoding::percent_decode_str(raw).decode_utf8_lossy().to_string();
    if !(src.starts_with("http://") || src.starts_with("https://")) {
        return reply(400, "text/plain", Vec::new());
    }
    let size: u32 = parsed
        .query()
        .and_then(|q| q.split('&').find_map(|kv| kv.strip_prefix("s=")))
        .and_then(|v| v.parse().ok())
        .unwrap_or(256)
        .clamp(32, 1024);

    let key = format!("{}_{}", fnv(&src), size);
    let app_c = app.clone();
    let key_c = key.clone();
    let file = tauri::async_runtime::spawn_blocking(move || {
        cache_dir(&app_c).map(|d| d.join(format!("{}.jpg", key_c)))
    })
    .await
    .ok()
    .flatten();

    if let Some(b) = read_cached(&file).await {
        return reply(200, "image/jpeg", b);
    }

    // deduplica pedidos simultâneos da mesma capa: baixa e redimensiona uma única vez
    let waiter = {
        let mut map = inflight().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(n) = map.get(&key) {
            Some(Arc::clone(n))
        } else {
            map.insert(key.clone(), Arc::new(Notify::new()));
            None
        }
    };
    if let Some(n) = waiter {
        n.notified().await;
        if let Some(b) = read_cached(&file).await {
            return reply(200, "image/jpeg", b);
        }
        // se o primeiro pedido falhou, tenta baixar normalmente
    }

    let guard = {
        let mut map = inflight().lock().unwrap_or_else(|e| e.into_inner());
        let n = map.entry(key.clone()).or_insert_with(|| Arc::new(Notify::new()));
        InflightGuard { key: key.clone(), notify: Arc::clone(n) }
    };

    let _permit = sem().acquire().await.ok();
    if let Some(b) = read_cached(&file).await {
        drop(guard);
        return reply(200, "image/jpeg", b);
    }

    let rs = match crate::net().get(&src).timeout(std::time::Duration::from_secs(25)).send().await {
        Ok(r) if r.status().is_success() => r,
        _ => return reply(404, "text/plain", Vec::new()),
    };
    let ctype = rs
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/jpeg")
        .to_string();
    let bytes = match crate::read_capped(rs, MAX_IMG_BYTES).await {
        Ok(b) => b,
        Err(_) => return reply(404, "text/plain", Vec::new()),
    };
    let work = bytes.clone();
    let small = tauri::async_runtime::spawn_blocking(move || shrink(&work, size))
        .await
        .ok()
        .flatten();
    match small {
        Some(out) => {
            if let Some(f) = file {
                let out_w = out.clone();
                let count = WRITE_COUNT.fetch_add(1, Ordering::Relaxed);
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    let tmp = crate::unique_tmp(&f, "part");
                    if fs::write(&tmp, &out_w).is_ok() {
                        if fs::rename(&tmp, &f).is_err() {
                            let _ = fs::remove_file(&tmp);
                        }
                    } else {
                        let _ = fs::remove_file(&tmp);
                    }
                    if count % 64 == 0 {
                        if let Some(dir) = f.parent() {
                            prune_cache(dir.to_path_buf());
                        }
                    }
                })
                .await;
            }
            drop(guard);
            reply(200, "image/jpeg", out)
        }
        // formato que não sabemos reduzir (gif, avif…): entrega o original
        None => {
            drop(guard);
            reply(200, &ctype, bytes)
        }
    }
}
