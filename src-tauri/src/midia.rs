//! Controles de mídia do sistema no Linux (MPRIS).
//!
//! Faz o Podcast aparecer no controle de mídia do KDE Plasma/GNOME (central de
//! notificações, tela de bloqueio, teclas de mídia, KDE Connect) e permite que o
//! widget controle o app pelo D-Bus (`org.mpris.MediaPlayer2.podcast`).
//! Em outros sistemas os comandos não fazem nada.

use serde::Serialize;

#[derive(Serialize, Clone)]
pub struct Ev {
    /// play | pause | toggle | next | previous | stop | seek | pos | raise
    pub a: String,
    /// segundos (seek: deslocamento; pos: posição absoluta)
    pub v: f64,
}

#[cfg(target_os = "linux")]
mod imp {
    use super::Ev;
    use souvlaki::{MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig, SeekDirection};
    use std::sync::{mpsc, Mutex, OnceLock};
    use std::time::Duration;
    use tauri::{Emitter, Manager};

    pub enum Cmd {
        Meta { title: String, artist: String, album: String, art: String, dur: f64 },
        State { state: String, pos: f64 },
    }

    static TX: OnceLock<Mutex<mpsc::Sender<Cmd>>> = OnceLock::new();

    pub fn send(c: Cmd) {
        if let Some(tx) = TX.get() {
            if let Ok(tx) = tx.lock() {
                let _ = tx.send(c);
            }
        }
    }

    pub fn start(app: tauri::AppHandle) {
        let (tx, rx) = mpsc::channel::<Cmd>();
        if TX.set(Mutex::new(tx)).is_err() {
            return;
        }
        std::thread::spawn(move || {
            let cfg = PlatformConfig { dbus_name: "podcast", display_name: "Podcast", hwnd: None };
            let mut c = match MediaControls::new(cfg) {
                Ok(c) => c,
                Err(_) => return,
            };
            let a = app.clone();
            let _ = c.attach(move |ev: MediaControlEvent| {
                let secs = |d: Duration| d.as_secs_f64();
                let (name, v) = match ev {
                    MediaControlEvent::Play => ("play", 0.0),
                    MediaControlEvent::Pause => ("pause", 0.0),
                    MediaControlEvent::Toggle => ("toggle", 0.0),
                    MediaControlEvent::Next => ("next", 0.0),
                    MediaControlEvent::Previous => ("previous", 0.0),
                    MediaControlEvent::Stop => ("stop", 0.0),
                    MediaControlEvent::Seek(SeekDirection::Forward) => ("next", 0.0),
                    MediaControlEvent::Seek(SeekDirection::Backward) => ("previous", 0.0),
                    MediaControlEvent::SeekBy(SeekDirection::Forward, d) => ("seek", secs(d)),
                    MediaControlEvent::SeekBy(SeekDirection::Backward, d) => ("seek", -secs(d)),
                    MediaControlEvent::SetPosition(MediaPosition(d)) => ("pos", secs(d)),
                    MediaControlEvent::Raise => {
                        if let Some(w) = a.webview_windows().values().next() {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                        return;
                    }
                    _ => return,
                };
                let _ = a.emit("midia", Ev { a: name.into(), v });
            });
            let mut last_state = String::new();
            for cmd in rx {
                match cmd {
                    Cmd::Meta { title, artist, album, art, dur } => {
                        let _ = c.set_metadata(MediaMetadata {
                            title: Some(&title),
                            artist: Some(&artist),
                            album: Some(&album),
                            cover_url: if art.is_empty() { None } else { Some(&art) },
                            duration: if dur > 0.0 { Some(Duration::from_secs_f64(dur)) } else { None },
                        });
                    }
                    Cmd::State { state, pos } => {
                        let progress = Some(MediaPosition(Duration::from_secs_f64(pos.max(0.0))));
                        let pb = match state.as_str() {
                            "playing" => MediaPlayback::Playing { progress },
                            "paused" => MediaPlayback::Paused { progress },
                            _ => MediaPlayback::Stopped,
                        };
                        let _ = c.set_playback(pb);
                        last_state = state;
                    }
                }
            }
            let _ = last_state;
        });
    }
}

#[cfg(target_os = "linux")]
pub fn start(app: tauri::AppHandle) {
    watch_commands(app.clone());
    imp::start(app);
}

/// O widget escreve um comando em ~/.cache/app.rafael.podcast/comando (ex.: "--alternar");
/// o app lê, apaga e obedece. Não depende de achar o executável nem do D-Bus.
#[cfg(target_os = "linux")]
fn watch_commands(app: tauri::AppHandle) {
    use tauri::{Emitter, Manager};
    let dir = match app.path().app_cache_dir() {
        Ok(d) => d,
        Err(_) => return,
    };
    let _ = std::fs::create_dir_all(&dir);
    let file = dir.join("comando");
    let proc_file = dir.join("comando.proc");
    let _ = std::fs::remove_file(&file); // comando velho de antes de abrir
    let _ = std::fs::remove_file(&proc_file);
    let vivo = dir.join("vivo");
    let vivo_tmp = dir.join("vivo.tmp");
    let mut beat: Option<std::time::Instant> = None;
    std::thread::spawn(move || loop {
        // sinal de vida para o widget (feito aqui porque o WebView pode desacelerar timers em segundo plano)
        if beat.map_or(true, |b| b.elapsed() >= std::time::Duration::from_secs(2)) {
            beat = Some(std::time::Instant::now());
            if let Ok(d) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
                if std::fs::write(&vivo_tmp, d.as_millis().to_string()).is_ok() {
                    let _ = std::fs::rename(&vivo_tmp, &vivo);
                }
            }
        }
        // rename atômico evita perder um comando gravado entre read e remove
        if std::fs::rename(&file, &proc_file).is_ok() {
            if let Ok(txt) = std::fs::read_to_string(&proc_file) {
                for line in txt.lines() {
                    let args: Vec<String> = line.split_whitespace().map(|s| s.to_string()).collect();
                    if !args.is_empty() {
                        let _ = app.emit("cli", args);
                    }
                }
            }
            let _ = std::fs::remove_file(&proc_file);
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    });
}
#[cfg(not(target_os = "linux"))]
pub fn start(_app: tauri::AppHandle) {}

#[tauri::command]
pub fn midia_meta(title: String, artist: String, album: String, art: String, dur: f64) {
    #[cfg(target_os = "linux")]
    imp::send(imp::Cmd::Meta { title, artist, album, art, dur });
    #[cfg(not(target_os = "linux"))]
    let _ = (title, artist, album, art, dur);
}

#[tauri::command]
pub fn midia_estado(estado: String, pos: f64) {
    #[cfg(target_os = "linux")]
    imp::send(imp::Cmd::State { state: estado, pos });
    #[cfg(not(target_os = "linux"))]
    let _ = (estado, pos);
}

/// Estado do player para o widget do Plasma: ~/.cache/app.rafael.podcast/agora.json
/// (o widget lê esse arquivo e manda comandos com `podcast --alternar`, `--pular`, `--posicao`, `--tocar`).
#[tauri::command]
pub async fn agora(app: tauri::AppHandle, json: String) -> Result<(), String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let p = dir.join("agora.json");
        let tmp = crate::unique_tmp(&p, "tmp");
        if let Err(e) = std::fs::write(&tmp, json) {
            let _ = std::fs::remove_file(&tmp);
            return Err(e.to_string());
        }
        if let Err(e) = std::fs::rename(&tmp, &p) {
            let _ = std::fs::remove_file(&tmp);
            return Err(e.to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sistema operacional (o WebView do Linux se identifica como Safari de Mac)
#[tauri::command]
pub fn plataforma() -> String {
    std::env::consts::OS.to_string()
}

/// Argumentos da linha de comando (ex.: `podcast --tocar <id>`), lidos pelo app ao iniciar.
#[tauri::command]
pub fn cli_args() -> Vec<String> {
    std::env::args().skip(1).collect()
}
