use std::path::Path;
use std::time::Duration;

use reqwest::Client;
use tokio::fs::{File, OpenOptions};
use tokio::io::BufWriter;
use tokio::process::Command;

/// Tamaño compartido del buffer de descarga en streaming (256 KiB).
pub const DOWNLOAD_BUFFER_BYTES: usize = 256 * 1024;

/// User-Agent único para todas las peticiones HTTP salientes de Basalt Desktop.
pub const APP_USER_AGENT: &str = concat!("basalt-desktop/", env!("CARGO_PKG_VERSION"));

/// Construye un cliente HTTP `reqwest` (`rustls-tls`) reutilizando `APP_USER_AGENT`.
pub fn build_http_client(timeout: Option<Duration>) -> Client {
    let mut builder = Client::builder().user_agent(APP_USER_AGENT);
    if let Some(t) = timeout {
        builder = builder.timeout(t);
    }
    builder.build().unwrap_or_else(|_| Client::new())
}

/// Evita destellos de ventana de consola en Windows al lanzar subprocesos desde la GUI.
pub fn apply_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        cmd.creation_flags(0x0800_0000);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

/// Normaliza hosts comodín (`""`, `0.0.0.0`, `::`) a direcciones de loopback para conectar localmente.
pub fn normalize_connect_host(host: &str) -> String {
    let trimmed = host.trim().trim_matches(|c| c == '[' || c == ']');
    match trimmed {
        "" | "0.0.0.0" => "127.0.0.1".to_string(),
        "::" => "::1".to_string(),
        other => other.to_string(),
    }
}

/// Formatea `host:port` entre corchetes si `host` es IPv6.
pub fn format_host_port(host: &str, port: u16) -> String {
    if host.contains(':') {
        format!("[{host}]:{port}")
    } else {
        format!("{host}:{port}")
    }
}

/// Calcula el porcentaje completado acotado entre `0.0` y `100.0`.
pub fn compute_percent(done: u64, total: Option<u64>) -> Option<f64> {
    total.and_then(|t| (t > 0).then(|| ((done as f64 / t as f64) * 100.0).min(100.0)))
}

/// Abre un archivo con `BufWriter` de 256 KiB para descargas grandes (en modo append o nuevo).
pub async fn create_buffered_writer(path: &Path, append: bool) -> Result<BufWriter<File>, String> {
    let mut opts = OpenOptions::new();
    if append {
        opts.append(true);
    } else {
        opts.create(true).write(true).truncate(true);
    }
    let file = opts
        .open(path)
        .await
        .map_err(|e| format!("no se pudo abrir '{}': {e}", path.display()))?;
    Ok(BufWriter::with_capacity(DOWNLOAD_BUFFER_BYTES, file))
}
