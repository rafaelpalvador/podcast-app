//! Miniaturas das capas (protocolo `thumb:`).
//!
//! Muitos feeds publicam a capa em 3000×3000. Mostrar isso numa lista de 48 px obriga o
//! WebView a baixar megabytes e decodificar ~36 MB de pixels por capa, o que trava a rolagem
//! e enche a memória no celular. Aqui a capa é baixada uma vez, recortada em quadrado,
//! reduzida para o tamanho pedido e guardada em disco como JPEG pequeno.

use std::{
    collections::HashMap,
    fs,
    io::Cursor,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
};
use tauri::{http, Manager, Runtime};
use tokio::sync::{watch, Semaphore};

const MAX_IMG_BYTES: usize = 15 * 1024 * 1024; // 15 MB
const MAX_CACHE_FILES: usize = 500;
const FAST_JPEG_MAX_BYTES: usize = 160 * 1024; // 160 KB: JPEG já pequeno e quadrado vai direto sem recodificar

/// Downloads simultâneos: 12 aproveitam bem 5G/HTTP2 sem congestionar
fn net_sem() -> &'static Semaphore {
    static S: OnceLock<Semaphore> = OnceLock::new();
    S.get_or_init(|| Semaphore::new(12))
}

/// Redimensionamento em CPU separado da rede: evita que decode de 3000×3000 trave novos downloads
fn cpu_sem() -> &'static Semaphore {
    static S: OnceLock<Semaphore> = OnceLock::new();
    S.get_or_init(|| Semaphore::new(4))
}

type ThumbResult = Option<Arc<(String, Vec<u8>)>>;

fn inflight() -> &'static Mutex<HashMap<String, watch::Receiver<Option<ThumbResult>>>> {
    static M: OnceLock<Mutex<HashMap<String, watch::Receiver<Option<ThumbResult>>>>> = OnceLock::new();
    M.get_or_init(|| Mutex::new(HashMap::new()))
}

static WRITE_COUNT: AtomicU64 = AtomicU64::new(0);

/// Garante remoção da entrada do mapa e acorda todos os waiters sem risco de lost-wakeup
struct InflightGuard {
    key: String,
    tx: Option<watch::Sender<Option<ThumbResult>>>,
}
impl InflightGuard {
    fn finish(mut self, res: ThumbResult) {
        if let Ok(mut map) = inflight().lock() {
            map.remove(&self.key);
        }
        if let Some(tx) = self.tx.take() {
            let _ = tx.send(Some(res));
        }
    }
}
impl Drop for InflightGuard {
    fn drop(&mut self) {
        if let Some(tx) = self.tx.take() {
            if let Ok(mut map) = inflight().lock() {
                map.remove(&self.key);
            }
            let _ = tx.send(Some(None));
        }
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

/// Diretório de cache criado uma única vez por execução (antes chamava create_dir_all a cada capa)
fn cache_dir<R: Runtime>(app: &tauri::AppHandle<R>) -> Option<PathBuf> {
    static DIR: OnceLock<Option<PathBuf>> = OnceLock::new();
    DIR.get_or_init(|| {
        let d = app.path().app_cache_dir().ok()?.join("capas");
        fs::create_dir_all(&d).ok()?;
        Some(d)
    })
    .clone()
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

fn shrink(bytes: Vec<u8>, size: u32) -> Option<Vec<u8>> {
    // Caminho rápido: lê só o cabeçalho sem decodificar pixels.
    // Se já é JPEG quadrado, dentro do tamanho pedido e leve, entrega sem recodificar.
    if bytes.len() <= FAST_JPEG_MAX_BYTES {
        if let Ok(reader) = image::ImageReader::new(Cursor::new(&bytes)).with_guessed_format() {
            if reader.format() == Some(image::ImageFormat::Jpeg) {
                if let Ok((w, h)) = reader.into_dimensions() {
                    if w > 0 && w == h && w <= size {
                        return Some(bytes);
                    }
                }
            }
        }
    }
    let img = image::load_from_memory(&bytes).ok()?;
    let (w, h) = (img.width(), img.height());
    if w == 0 || h == 0 {
        return None;
    }
    let m = w.min(h);
    let sq = if w != h { img.crop_imm((w - m) / 2, (h - m) / 2, m, m) } else { img };
    let t = if m > size { sq.thumbnail_exact(size, size) } else { sq };
    let rgb = t.to_rgb8();
    let mut out = Vec::with_capacity(16 * 1024);
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82);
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
        .unwrap_or(320)
        .clamp(32, 1024);

    let key = format!("{}_{}", fnv(&src), size);
    let file = cache_dir(&app).map(|d| d.join(format!("{}.jpg", key)));

    if let Some(b) = read_cached(&file).await {
        return reply(200, "image/jpeg", b);
    }

    // Deduplica pedidos simultâneos da mesma capa com watch::channel (imune a lost-wakeup):
    // o 1º baixa/reduz e compartilha o buffer direto da RAM com os demais sem esperar o disco.
    let role = {
        let mut map = inflight().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(rx) = map.get(&key) {
            Err(rx.clone())
        } else {
            let (tx, rx) = watch::channel(None);
            map.insert(key.clone(), rx);
            Ok(InflightGuard { key: key.clone(), tx: Some(tx) })
        }
    };

    let guard = match role {
        Ok(g) => g,
        Err(mut rx) => {
            if rx.wait_for(|v| v.is_some()).await.is_ok() {
                if let Some(Some(hit)) = rx.borrow().clone() {
                    return reply(200, &hit.0, hit.1.clone());
                }
            }
            if let Some(b) = read_cached(&file).await {
                return reply(200, "image/jpeg", b);
            }
            // Primeiro pedido falhou: tenta baixar diretamente
            let (tx, rx2) = watch::channel(None);
            let mut map = inflight().lock().unwrap_or_else(|e| e.into_inner());
            map.entry(key.clone()).or_insert(rx2);
            InflightGuard { key: key.clone(), tx: Some(tx) }
        }
    };

    // 1) Fase de rede (até 12 simultâneos): solta o semáforo assim que os bytes chegam
    let (ctype, bytes) = {
        let _net = net_sem().acquire().await.ok();
        let rs = match crate::net().get(&src).timeout(std::time::Duration::from_secs(20)).send().await {
            Ok(r) if r.status().is_success() => r,
            _ => return reply(404, "text/plain", Vec::new()),
        };
        let ct = rs
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("image/jpeg")
            .to_string();
        let b = match crate::read_capped(rs, MAX_IMG_BYTES).await {
            Ok(b) => b,
            Err(_) => return reply(404, "text/plain", Vec::new()),
        };
        (ct, b)
    };

    // 2) Fase de CPU (até 4 simultâneos) — não bloqueia novos downloads em 5G
    let small = {
        let _cpu = cpu_sem().acquire().await.ok();
        let work = bytes.clone();
        tauri::async_runtime::spawn_blocking(move || shrink(work, size))
            .await
            .ok()
            .flatten()
    };

    match small {
        Some(out) => {
            let shared = Arc::new(("image/jpeg".to_string(), out.clone()));
            guard.finish(Some(shared));
            // 3) Gravação em cache e limpeza rodam em segundo plano sem atrasar a resposta ao WebView
            if let Some(f) = file {
                let out_w = out.clone();
                let count = WRITE_COUNT.fetch_add(1, Ordering::Relaxed) + 1;
                tauri::async_runtime::spawn_blocking(move || {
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
                });
            }
            reply(200, "image/jpeg", out)
        }
        // Formato que não sabemos reduzir (gif, avif…): entrega o original
        None => {
            let shared = Arc::new((ctype.clone(), bytes.clone()));
            guard.finish(Some(shared));
            reply(200, &ctype, bytes)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_jpeg(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbImage::from_pixel(w, h, image::Rgb([120, 80, 40]));
        let mut out = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 85)
            .encode_image(&img)
            .unwrap();
        out
    }

    #[test]
    fn fast_path_mantem_jpeg_pequeno_sem_recodificar() {
        let orig = make_jpeg(160, 160);
        let res = shrink(orig.clone(), 160).unwrap();
        assert_eq!(res, orig);
    }

    #[test]
    fn reduz_imagem_grande_para_quadrado_pedido() {
        let orig = make_jpeg(600, 400);
        let res = shrink(orig, 160).unwrap();
        let dims = image::ImageReader::new(Cursor::new(&res))
            .with_guessed_format()
            .unwrap()
            .into_dimensions()
            .unwrap();
        assert_eq!(dims, (160, 160));
    }
}
