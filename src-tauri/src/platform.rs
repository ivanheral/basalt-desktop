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

/// Construye un cliente HTTP `reqwest` (`rustls-tls`) reutilizando `APP_USER_AGENT` y timeout de conexión.
pub fn build_http_client(timeout: Option<Duration>) -> Client {
    let mut builder = Client::builder()
        .user_agent(APP_USER_AGENT)
        .connect_timeout(Duration::from_secs(15));
    if let Some(t) = timeout {
        builder = builder.timeout(t);
    }
    builder.build().unwrap_or_else(|_| Client::new())
}

/// Reemplaza `dst` por `src` de forma atómica sin borrar antes el archivo destino.
pub fn replace_file_atomic(src: &Path, dst: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::{
            MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
        };
        let src_w: Vec<u16> = src
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let dst_w: Vec<u16> = dst
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        // SAFETY: ambos buffers UTF-16 terminan en cero y MoveFileExW reemplaza sin borrar antes el destino.
        let ok = unsafe {
            MoveFileExW(
                src_w.as_ptr(),
                dst_w.as_ptr(),
                MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
            )
        };
        if ok == 0 {
            return Err(format!(
                "no se pudo finalizar '{}' (comprueba si el archivo está en uso)",
                dst.display()
            ));
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        std::fs::rename(src, dst)
            .map_err(|e| format!("no se pudo finalizar '{}': {e}", dst.display()))
    }
}

/// Devuelve `true` si un nombre de variable o flag parece contener un secreto o credencial.
pub fn is_secret_name(name: &str) -> bool {
    let upper = name.to_ascii_uppercase();
    upper.contains("KEY")
        || upper.contains("TOKEN")
        || upper.contains("SECRET")
        || upper.contains("PASSWORD")
        || upper.contains("AUTH")
        || upper.contains("CREDENTIAL")
}

/// Enmascara valores sensibles (como `--api-key <secreto>` o `--token=...`) antes de mostrar o loguear CLI args.
pub fn redact_cli_secrets(args: &[String]) -> Vec<String> {
    let mut out = Vec::with_capacity(args.len());
    let mut redact_next = false;
    for arg in args {
        if redact_next {
            out.push("***".to_string());
            redact_next = false;
            continue;
        }
        if let Some((flag, _)) = arg.split_once('=') {
            if flag.starts_with('-') && is_secret_name(flag) && !flag.ends_with("-file") {
                out.push(format!("{flag}=***"));
                continue;
            }
        }
        if arg.starts_with('-') && is_secret_name(arg) && !arg.ends_with("-file") {
            redact_next = true;
        }
        out.push(arg.clone());
    }
    out
}

/// Ejecuta un subproceso con pipes, `kill_on_drop(true)`, sin ventana en Windows y timeout acotado.
pub async fn run_cmd_capture(
    program: &Path,
    args: &[String],
    cwd: Option<&Path>,
    timeout: Duration,
) -> Result<std::process::Output, String> {
    use std::process::Stdio;
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    apply_no_window(&mut cmd);
    tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| format!("tiempo de espera agotado ({} s)", timeout.as_secs()))?
        .map_err(|e| format!("error al ejecutar '{}': {e}", program.display()))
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

/// Ejecuta `fut` hasta completarse o hasta que `cancel_rx` pase a `true` (sin requerir `tokio/macros`).
pub async fn race_cancel<F, T>(
    cancel_rx: &mut tokio::sync::watch::Receiver<bool>,
    fut: F,
) -> Option<T>
where
    F: std::future::Future<Output = T>,
{
    use futures_util::future::{select, Either};
    if *cancel_rx.borrow() {
        return None;
    }
    let cancel_fut = std::pin::pin!(cancel_rx.wait_for(|&c| c));
    let work_fut = std::pin::pin!(fut);
    match select(cancel_fut, work_fut).await {
        Either::Left(_) => None,
        Either::Right((val, _)) => Some(val),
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

/// Calcula el digest SHA-256 en hexadecimal minúsculas de un archivo local sin cargarlo entero en RAM.
pub fn sha256_file_hex(path: &Path) -> Result<String, String> {
    sha256_file_hex_with_progress(path, |_, _| true)
}

/// Calcula SHA-256 con buffer de 4 MiB reportando bytes leídos; devolver `false` en el callback cancela.
pub fn sha256_file_hex_with_progress<F>(path: &Path, mut on_progress: F) -> Result<String, String>
where
    F: FnMut(u64, Option<u64>) -> bool,
{
    use sha2::{Digest, Sha256};
    use std::io::Read;

    let mut file = std::fs::File::open(path)
        .map_err(|e| format!("no se pudo leer '{}': {e}", path.display()))?;
    let total = file.metadata().ok().map(|m| m.len());
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 4 * 1024 * 1024];
    let mut read_bytes: u64 = 0;
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("error calculando SHA-256 de '{}': {e}", path.display()))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        read_bytes = read_bytes.saturating_add(n as u64);
        if !on_progress(read_bytes, total) {
            return Err("__cancelled__".to_string());
        }
    }
    Ok(format!("{:x}", hasher.finalize()))
}
