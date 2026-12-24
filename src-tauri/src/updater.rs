use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use reqwest::header::ACCEPT;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use uuid::Uuid;

use crate::config_manager::{find_in_path, home_dir, is_executable_file, ConfigManager};
use crate::models::{now_epoch_ms, DesktopUpdateInfo, StartServerOptions};
use crate::platform::{
    apply_no_window, build_http_client, compute_percent, create_buffered_writer, sha256_file_hex,
};
use crate::process_manager::{read_normalized_lock, ProcessManager};

use std::sync::atomic::{AtomicBool, Ordering};

pub const EVENT_UPDATE_PROGRESS: &str = "basalt://update-progress";
static UPDATE_ACTIVE: AtomicBool = AtomicBool::new(false);
const RELEASES_LATEST_URL: &str = "https://api.github.com/repos/jesdga95/basalt/releases/latest";
const DESKTOP_RELEASES_LATEST_URL: &str =
    "https://api.github.com/repos/ivanheral/basalt-desktop/releases/latest";
const VERSION_TIMEOUT: Duration = Duration::from_secs(5);
const EXTRACT_TIMEOUT: Duration = Duration::from_secs(120);

/// Información comparativa entre el binario local de Basalt y la última release en GitHub.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BasaltUpdateInfo {
    pub current_version: Option<String>,
    pub current_raw: Option<String>,
    pub latest_version: String,
    pub latest_tag: String,
    pub update_available: bool,
    pub release_url: String,
    pub release_notes: String,
    pub published_at: Option<String>,
    pub asset_name: Option<String>,
    pub asset_url: Option<String>,
    pub asset_size_bytes: Option<u64>,
    pub supported_platform: bool,
    pub checked_at_ms: u64,
}

/// Evento de progreso emitido mientras se descarga, extrae, instala y reinicia Basalt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BasaltUpdateProgress {
    /// `checking`, `downloading`, `extracting`, `stopping`, `installing`, `restarting`, `completed`, `error`.
    pub stage: String,
    pub message: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<f64>,
    pub new_executable: Option<String>,
    pub new_version: Option<String>,
    pub restarted: bool,
    pub error: Option<String>,
}

/// Petición para actualizar el motor Basalt y reiniciar el servidor si estaba activo.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateBasaltRequest {
    pub current_executable: String,
    pub restart_options: Option<StartServerOptions>,
    #[serde(default)]
    pub force_restart: bool,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    body: String,
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    #[serde(default)]
    digest: Option<String>,
}

/// Comprueba si existe una nueva release pública de Basalt Desktop en GitHub.
pub async fn check_desktop_update() -> Result<DesktopUpdateInfo, String> {
    let client = build_http_client(Some(Duration::from_secs(15)));
    let release = fetch_release_from(&client, DESKTOP_RELEASES_LATEST_URL).await?;
    let current = env!("CARGO_PKG_VERSION").to_string();
    let latest_version = normalize_version_str(&release.tag_name);
    let update_available = is_newer_version(&current, &latest_version);
    Ok(DesktopUpdateInfo {
        current_version: current,
        latest_version,
        latest_tag: release.tag_name,
        update_available,
        release_url: release.html_url,
        published_at: release.published_at,
    })
}

/// Comprueba la versión actual de `basalt --version` frente a la última release oficial.
pub async fn check_basalt_update(executable: &str) -> Result<BasaltUpdateInfo, String> {
    let exec_trimmed = executable.trim();
    let (current_version, current_raw) =
        if !exec_trimmed.is_empty() && Path::new(exec_trimmed).is_file() {
            detect_local_basalt_version(Path::new(exec_trimmed)).await
        } else {
            (None, None)
        };

    let client = build_http_client(Some(Duration::from_secs(15)));
    let release = fetch_latest_release(&client).await?;
    let latest_version = normalize_version_str(&release.tag_name);
    let selected_asset = select_release_asset(
        &release.assets,
        std::env::consts::OS,
        std::env::consts::ARCH,
    );
    let supported_platform = matches!(std::env::consts::OS, "windows" | "linux");

    let is_source_checkout = !exec_trimmed.is_empty()
        && resolve_install_root(Path::new(exec_trimmed))
            .ok()
            .is_some_and(|r| r.join(".git").exists());

    let update_available = if is_source_checkout {
        false
    } else {
        match (&current_version, parse_semver(&latest_version)) {
            (Some(cur), Some(_)) => is_newer_version(cur, &latest_version),
            (None, Some(_)) => false,
            _ => false,
        }
    };

    Ok(BasaltUpdateInfo {
        current_version,
        current_raw,
        latest_version,
        latest_tag: release.tag_name,
        update_available,
        release_url: release.html_url,
        release_notes: release.body,
        published_at: release.published_at,
        asset_name: selected_asset.as_ref().map(|a| a.name.clone()),
        asset_url: selected_asset
            .as_ref()
            .map(|a| a.browser_download_url.clone()),
        asset_size_bytes: selected_asset.as_ref().map(|a| a.size),
        supported_platform,
        checked_at_ms: now_epoch_ms(),
    })
}

/// Descarga la última release de Basalt, respalda `bin/`, reemplaza los archivos de engine y reinicia el servidor.
pub async fn update_basalt_engine(
    app: &AppHandle,
    config_manager: &ConfigManager,
    pm: &ProcessManager,
    req: UpdateBasaltRequest,
) -> Result<BasaltUpdateProgress, String> {
    if UPDATE_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("ya hay una actualización de Basalt en curso".to_string());
    }
    struct ResetUpdate;
    impl Drop for ResetUpdate {
        fn drop(&mut self) {
            UPDATE_ACTIVE.store(false, Ordering::SeqCst);
        }
    }
    let _update_guard = ResetUpdate;

    let exec_trimmed = req.current_executable.trim();
    if exec_trimmed.is_empty() {
        return Err("debes seleccionar primero el ejecutable basalt".to_string());
    }
    let exec_path = PathBuf::from(exec_trimmed);
    if !exec_path.is_file() {
        return Err(format!("el ejecutable '{}' no existe", exec_path.display()));
    }

    let install_root = resolve_install_root(&exec_path)?;
    if install_root.join(".git").exists() {
        return Err(
            "esta instalación es un checkout git / build personalizado; no se sobrescribe automáticamente con la release oficial para evitar perder cambios o arquitecturas de una PR."
                .to_string(),
        );
    }
    emit_progress(
        app,
        "checking",
        "Consultando la última release oficial de Basalt…",
        0,
        None,
        None,
        None,
        None,
        false,
        None,
    );

    let client = build_http_client(Some(Duration::from_secs(300)));
    let release = fetch_latest_release(&client).await?;
    let asset = select_release_asset(
        &release.assets,
        std::env::consts::OS,
        std::env::consts::ARCH,
    )
    .ok_or_else(|| {
        format!(
            "no hay binario precompilado para {}-{} en la release {}",
            std::env::consts::OS,
            std::env::consts::ARCH,
            release.tag_name
        )
    })?;

    if !is_allowed_github_url(&asset.browser_download_url) {
        return Err("URL de descarga inesperada (solo se permite GitHub oficial)".to_string());
    }

    let temp_dir = std::env::temp_dir().join(format!("basalt-update-{}", Uuid::new_v4().simple()));
    fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("no se pudo crear directorio temporal: {e}"))?;
    let mut comps = Path::new(&asset.name).components();
    let safe_asset_name = match (comps.next(), comps.next()) {
        (Some(Component::Normal(name)), None) => name.to_os_string(),
        _ => return Err("nombre de archivo de la release inválido".to_string()),
    };
    let archive_path = temp_dir.join(safe_asset_name);
    let extract_dir = temp_dir.join("extracted");

    let update_result = run_update_pipeline(
        app,
        config_manager,
        pm,
        &client,
        &release,
        &asset,
        &exec_path,
        &install_root,
        &archive_path,
        &extract_dir,
        req.restart_options,
        req.force_restart,
    )
    .await;

    let _ = fs::remove_dir_all(&temp_dir);

    if let Err(ref err) = update_result {
        emit_progress(
            app,
            "error",
            "No se pudo completar la actualización de Basalt.",
            0,
            None,
            None,
            None,
            None,
            false,
            Some(err.clone()),
        );
    }

    update_result
}

#[allow(clippy::too_many_arguments)]
async fn run_update_pipeline(
    app: &AppHandle,
    config_manager: &ConfigManager,
    pm: &ProcessManager,
    client: &Client,
    release: &GithubRelease,
    asset: &GithubAsset,
    current_exec: &Path,
    install_root: &Path,
    archive_path: &Path,
    extract_dir: &Path,
    restart_options: Option<StartServerOptions>,
    force_restart: bool,
) -> Result<BasaltUpdateProgress, String> {
    download_asset(app, client, asset, archive_path).await?;

    emit_progress(
        app,
        "extracting",
        &format!("Extrayendo {}…", asset.name),
        asset.size,
        Some(asset.size),
        Some(100.0),
        None,
        None,
        false,
        None,
    );
    fs::create_dir_all(extract_dir)
        .map_err(|e| format!("no se pudo crear carpeta de extracción: {e}"))?;
    extract_archive(archive_path, extract_dir).await?;

    let staged_root = locate_staged_root(extract_dir)?;
    let bin_name = if cfg!(windows) {
        "basalt.exe"
    } else {
        "basalt"
    };
    let staged_bin = staged_root.join("bin").join(bin_name);
    if !staged_bin.is_file() {
        return Err(format!("el paquete descargado no contiene bin/{bin_name}"));
    }

    let was_running = pm.is_running().await;
    if was_running {
        emit_progress(
            app,
            "stopping",
            "Deteniendo el servidor Basalt para liberar el binario…",
            asset.size,
            Some(asset.size),
            Some(100.0),
            None,
            None,
            false,
            None,
        );
        let _ = pm.stop_all(app).await?;
        tokio::time::sleep(Duration::from_millis(600)).await;
    } else {
        // Cierra solo procesos `basalt` cuya línea de comandos coincida exactamente con esta raíz
        // (evita matar instalaciones ajenas o procesos cuyo command_line no sea legible).
        let root_norm = normalize_root_for_match(&install_root.to_string_lossy(), cfg!(windows));
        let blocking_pids: Vec<u32> = tokio::task::spawn_blocking(move || {
            crate::process_manager::list_basalt_processes(None)
                .into_iter()
                .filter(|p| {
                    p.command_line
                        .as_deref()
                        .is_some_and(|c| cmdline_matches_install_root(c, &root_norm))
                })
                .map(|p| p.pid)
                .collect()
        })
        .await
        .unwrap_or_default();
        for pid in blocking_pids {
            let _ = pm.stop_process_by_pid(app, pid).await;
        }
    }

    emit_progress(
        app,
        "installing",
        &format!("Instalando Basalt {}…", release.tag_name),
        asset.size,
        Some(asset.size),
        Some(100.0),
        None,
        None,
        false,
        None,
    );

    let safe_tag: String = release
        .tag_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    let backup_bin_dir = install_root.join(format!(".basalt-backup-before-{safe_tag}"));
    let current_bin_dir = install_root.join("bin");
    let had_backup = if current_bin_dir.is_dir() {
        if backup_bin_dir.exists() {
            let _ = fs::remove_dir_all(&backup_bin_dir);
        }
        copy_dir_recursive(&current_bin_dir, &backup_bin_dir, false)?;
        true
    } else {
        false
    };

    let prev_uv_lock = read_normalized_lock(install_root);
    if let Err(err) = install_from_staged(&staged_root, install_root) {
        if had_backup {
            let failed_dir = install_root.join(format!(".basalt-failed-{safe_tag}"));
            let moved_old = if current_bin_dir.exists() {
                if failed_dir.exists() {
                    let _ = fs::remove_dir_all(&failed_dir);
                }
                fs::rename(&current_bin_dir, &failed_dir).is_ok()
            } else {
                true
            };
            if moved_old {
                if let Err(rb_err) = copy_dir_recursive(&backup_bin_dir, &current_bin_dir, false) {
                    let _ = fs::rename(&failed_dir, &current_bin_dir);
                    return Err(format!("{err} (y falló el rollback de bin/: {rb_err})"));
                }
                let _ = fs::remove_dir_all(&failed_dir);
            }
        }
        return Err(err);
    }

    let mut sync_note: Option<String> = None;
    let new_uv_lock = read_normalized_lock(install_root);
    if new_uv_lock.is_some() && new_uv_lock != prev_uv_lock && install_root.join(".venv").is_dir() {
        emit_progress(
            app,
            "installing",
            "Sincronizando entorno Python (uv sync)…",
            asset.size,
            Some(asset.size),
            Some(100.0),
            None,
            None,
            false,
            None,
        );
        if let Err(err) = run_uv_sync(install_root).await {
            sync_note = Some(format!(
                " (Aviso: uv sync falló: {err}; ejecútalo en '{}')",
                install_root.display()
            ));
        }
    }

    let new_exe_path = {
        let preferred = install_root.join("bin").join(bin_name);
        if preferred.is_file() {
            preferred
        } else {
            current_exec.to_path_buf()
        }
    };
    let (new_version, new_raw) = detect_local_basalt_version(&new_exe_path).await;
    if had_backup && new_version.is_none() && new_raw.is_none() {
        let _ = fs::remove_dir_all(&current_bin_dir);
        let _ = copy_dir_recursive(&backup_bin_dir, &current_bin_dir, false);
        return Err(
            "el nuevo binario no respondió a --version; se restauró la versión anterior"
                .to_string(),
        );
    }
    prune_old_backups(install_root, &backup_bin_dir);
    let new_exe_str = new_exe_path.to_string_lossy().into_owned();

    let mut restarted = false;
    if was_running || force_restart {
        if let Some(mut opts) = restart_options {
            opts.executable = new_exe_str.clone();
            emit_progress(
                app,
                "restarting",
                "Reiniciando el servidor con la nueva versión de Basalt…",
                asset.size,
                Some(asset.size),
                Some(100.0),
                Some(new_exe_str.clone()),
                new_version.clone(),
                false,
                None,
            );
            pm.start(app, config_manager, opts).await?;
            restarted = true;
        }
    }

    let base_msg = if restarted {
        format!("Basalt actualizado a {} y reiniciado.", release.tag_name)
    } else {
        format!("Basalt actualizado a {}.", release.tag_name)
    };
    let final_progress = BasaltUpdateProgress {
        stage: "completed".to_string(),
        message: match sync_note {
            Some(note) => format!("{base_msg}{note}"),
            None => base_msg,
        },
        downloaded_bytes: asset.size,
        total_bytes: Some(asset.size),
        percent: Some(100.0),
        new_executable: Some(new_exe_str),
        new_version: new_version.or_else(|| Some(normalize_version_str(&release.tag_name))),
        restarted,
        error: None,
    };
    let _ = app.emit(EVENT_UPDATE_PROGRESS, &final_progress);
    Ok(final_progress)
}

async fn fetch_latest_release(client: &Client) -> Result<GithubRelease, String> {
    fetch_release_from(client, RELEASES_LATEST_URL).await
}

fn normalize_root_for_match(raw: &str, windows_mode: bool) -> String {
    if windows_mode {
        raw.replace('/', "\\").trim_end_matches('\\').to_lowercase()
    } else {
        raw.trim_end_matches('/').to_string()
    }
}

fn cmdline_matches_install_root_os(cmdline: &str, root_norm: &str, windows_mode: bool) -> bool {
    if root_norm.is_empty() {
        return false;
    }
    let hay = if windows_mode {
        cmdline.replace('/', "\\").to_lowercase()
    } else {
        cmdline.to_string()
    };
    let sep = if windows_mode { b'\\' } else { b'/' };
    let mut start = 0;
    while let Some(pos) = hay[start..].find(root_norm) {
        let abs = start + pos;
        let before_ok =
            abs == 0 || matches!(hay.as_bytes()[abs - 1], b' ' | b'\t' | b'"' | b'\'' | b'=');
        let end = abs + root_norm.len();
        let after_ok = end == hay.len()
            || hay.as_bytes()[end] == sep
            || matches!(hay.as_bytes()[end], b' ' | b'\t' | b'"' | b'\'');
        if before_ok && after_ok {
            return true;
        }
        start = abs + root_norm.len();
    }
    false
}

fn cmdline_matches_install_root(cmdline: &str, root_norm: &str) -> bool {
    cmdline_matches_install_root_os(cmdline, root_norm, cfg!(windows))
}

async fn fetch_release_from(client: &Client, url: &str) -> Result<GithubRelease, String> {
    let resp = client
        .get(url)
        .timeout(Duration::from_secs(15))
        .header(ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("no se pudo consultar GitHub Releases: {e}"))?;

    if !resp.status().is_success() {
        let rate_limited = (resp.status() == reqwest::StatusCode::FORBIDDEN
            || resp.status() == reqwest::StatusCode::TOO_MANY_REQUESTS)
            && resp
                .headers()
                .get("x-ratelimit-remaining")
                .and_then(|v| v.to_str().ok())
                .is_some_and(|v| v.trim() == "0");
        if rate_limited {
            return Err(
                "límite de peticiones anónimas de GitHub API alcanzado; inténtalo de nuevo en unos minutos."
                    .to_string(),
            );
        }
        return Err(format!(
            "GitHub API respondió HTTP {} al comprobar actualizaciones",
            resp.status()
        ));
    }

    resp.json::<GithubRelease>()
        .await
        .map_err(|e| format!("respuesta inesperada de GitHub Releases: {e}"))
}

async fn download_asset(
    app: &AppHandle,
    client: &Client,
    asset: &GithubAsset,
    dest_path: &Path,
) -> Result<(), String> {
    let resp = client
        .get(&asset.browser_download_url)
        .send()
        .await
        .map_err(|e| format!("error al descargar {}: {e}", asset.name))?;

    if !resp.status().is_success() {
        return Err(format!(
            "error HTTP {} al descargar {}",
            resp.status(),
            asset.name
        ));
    }

    let total = resp
        .content_length()
        .or((asset.size > 0).then_some(asset.size));
    let mut file = create_buffered_writer(dest_path, false).await?;

    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();
    let mut stream = resp.bytes_stream();

    emit_progress(
        app,
        "downloading",
        &format!("Descargando {}…", asset.name),
        0,
        total,
        Some(0.0),
        None,
        None,
        false,
        None,
    );

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("descarga interrumpida: {e}"))?;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("error escribiendo paquete temporal: {e}"))?;
        downloaded = downloaded.saturating_add(chunk.len() as u64);

        if last_emit.elapsed() >= Duration::from_millis(180) {
            let pct = compute_percent(downloaded, total);
            emit_progress(
                app,
                "downloading",
                &format!("Descargando {}…", asset.name),
                downloaded,
                total,
                pct,
                None,
                None,
                false,
                None,
            );
            last_emit = Instant::now();
        }
    }

    file.flush()
        .await
        .map_err(|e| format!("error finalizando paquete temporal: {e}"))?;
    drop(file);

    if downloaded == 0 {
        return Err("el paquete descargado está vacío".to_string());
    }
    if asset.size > 0 && downloaded != asset.size {
        return Err(format!(
            "tamaño de descarga inesperado ({downloaded} bytes frente a {} esperados)",
            asset.size
        ));
    }
    if let Some(expected) = asset
        .digest
        .as_deref()
        .and_then(|d| d.trim().strip_prefix("sha256:"))
        .map(|s| s.to_ascii_lowercase())
        .filter(|s| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit()))
    {
        let arc = dest_path.to_path_buf();
        let actual = tokio::task::spawn_blocking(move || sha256_file_hex(&arc))
            .await
            .map_err(|e| format!("error verificando SHA-256: {e}"))??;
        if actual != expected {
            return Err(format!(
                "checksum SHA-256 inválido para {} (esperado {}, obtenido {})",
                asset.name,
                &expected[..12],
                &actual[..12]
            ));
        }
    }

    Ok(())
}

fn find_uv_binary() -> Option<PathBuf> {
    let bin = if cfg!(windows) { "uv.exe" } else { "uv" };
    if let Some(found) = find_in_path(bin) {
        return Some(found);
    }
    if let Some(h) = home_dir() {
        for candidate in [
            h.join(".local").join("bin").join(bin),
            h.join(".cargo").join("bin").join(bin),
        ] {
            if is_executable_file(&candidate) {
                return Some(candidate);
            }
        }
    }
    #[cfg(unix)]
    for candidate in [
        "/opt/homebrew/bin/uv",
        "/usr/local/bin/uv",
        "/home/linuxbrew/.linuxbrew/bin/uv",
    ] {
        let p = PathBuf::from(candidate);
        if is_executable_file(&p) {
            return Some(p);
        }
    }
    #[cfg(windows)]
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local).join("hermes").join("bin").join(bin);
        if is_executable_file(&candidate) {
            return Some(candidate);
        }
    }
    None
}

pub(crate) async fn run_uv_sync(install_root: &Path) -> Result<(), String> {
    let uv = find_uv_binary().ok_or_else(|| "no se encontró 'uv' en el sistema".to_string())?;
    let args = vec!["sync".to_string()];
    let output =
        crate::platform::run_cmd_capture(&uv, &args, Some(install_root), Duration::from_secs(180))
            .await
            .map_err(|e| format!("uv sync falló: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(stderr.trim().chars().take(200).collect());
    }
    Ok(())
}

fn prune_old_backups(install_root: &Path, keep_dir: &Path) {
    let Ok(entries) = fs::read_dir(install_root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path == keep_dir || !path.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with(".basalt-backup-before-") {
            let _ = fs::remove_dir_all(&path);
        }
    }
}

fn has_windows_drive_prefix(normalized: &str) -> bool {
    let bytes = normalized.as_bytes();
    bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':'
}

fn validate_archive_listing(entries_text: &str) -> Result<(), String> {
    for raw_line in entries_text.lines() {
        let entry = raw_line.trim();
        if entry.is_empty() {
            continue;
        }
        let normalized = entry.replace('\\', "/");
        let unsafe_colon =
            has_windows_drive_prefix(&normalized) || (cfg!(windows) && normalized.contains(':'));
        if normalized.starts_with('/')
            || unsafe_colon
            || normalized.split('/').any(|seg| seg == "..")
        {
            return Err(format!(
                "el paquete contiene una ruta no segura y se canceló la extracción: '{entry}'"
            ));
        }
    }
    Ok(())
}

fn is_safe_relative_symlink(entry_path: &str, target: &str) -> bool {
    if target.is_empty() || target.starts_with('/') || target.starts_with('\\') {
        return false;
    }
    let norm_target = target.replace('\\', "/");
    if has_windows_drive_prefix(&norm_target) {
        return false;
    }
    let mut depth: i64 = 0;
    let entry_norm = entry_path.replace('\\', "/");
    if let Some(parent) = entry_norm.rsplit_once('/').map(|(p, _)| p) {
        for seg in parent.split('/') {
            match seg {
                "" | "." => {}
                ".." => {
                    depth -= 1;
                    if depth < 0 {
                        return false;
                    }
                }
                _ => depth += 1,
            }
        }
    }
    for seg in norm_target.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                depth -= 1;
                if depth < 0 {
                    return false;
                }
            }
            _ => depth += 1,
        }
    }
    true
}

fn validate_tar_verbose_listing(verbose_text: &str) -> Result<(), String> {
    for line in verbose_text.lines() {
        if line.starts_with('h') {
            return Err("el paquete contiene enlaces duros no permitidos".to_string());
        }
        if line.starts_with('l') {
            let Some((left, target)) = line.split_once(" -> ") else {
                return Err("el paquete contiene un enlace simbólico inválido".to_string());
            };
            let entry_path = left.split_whitespace().last().unwrap_or("");
            let target_trimmed = target.trim();
            if entry_path.is_empty() || !is_safe_relative_symlink(entry_path, target_trimmed) {
                return Err(format!(
                    "el paquete contiene un enlace simbólico inseguro: '{entry_path} -> {target_trimmed}'"
                ));
            }
        }
    }
    Ok(())
}

async fn validate_tar_entries(archive_path: &Path, gzipped: bool) -> Result<(), String> {
    let flag = if gzipped { "-tzf" } else { "-tf" };
    let mut list_cmd = Command::new("tar");
    list_cmd
        .args([flag, &archive_path.to_string_lossy()])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    apply_no_window(&mut list_cmd);
    let list_out = tokio::time::timeout(EXTRACT_TIMEOUT, list_cmd.output())
        .await
        .map_err(|_| "la inspección del paquete tardó demasiado".to_string())?
        .map_err(|e| format!("error al inspeccionar paquete con tar: {e}"))?;
    if !list_out.status.success() {
        return Err(format!(
            "tar no pudo listar el paquete: {}",
            String::from_utf8_lossy(&list_out.stderr).trim()
        ));
    }
    validate_archive_listing(&String::from_utf8_lossy(&list_out.stdout))?;

    let v_flag = if gzipped { "-tvzf" } else { "-tvf" };
    let mut v_cmd = Command::new("tar");
    v_cmd
        .args([v_flag, &archive_path.to_string_lossy()])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    apply_no_window(&mut v_cmd);
    let v_out = tokio::time::timeout(EXTRACT_TIMEOUT, v_cmd.output())
        .await
        .map_err(|_| "la inspección detallada del paquete tardó demasiado".to_string())?
        .map_err(|e| format!("error al verificar enlaces del paquete con tar: {e}"))?;
    if !v_out.status.success() {
        return Err(format!(
            "tar no pudo verificar el paquete: {}",
            String::from_utf8_lossy(&v_out.stderr).trim()
        ));
    }
    validate_tar_verbose_listing(&String::from_utf8_lossy(&v_out.stdout))
}

async fn extract_archive(archive_path: &Path, extract_dir: &Path) -> Result<(), String> {
    let lower = archive_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
        validate_tar_entries(archive_path, true).await?;
        let mut cmd = Command::new("tar");
        cmd.args([
            "-xzf",
            &archive_path.to_string_lossy(),
            "-C",
            &extract_dir.to_string_lossy(),
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
        apply_no_window(&mut cmd);
        let output = tokio::time::timeout(EXTRACT_TIMEOUT, cmd.output())
            .await
            .map_err(|_| "la extracción del paquete tardó demasiado".to_string())?
            .map_err(|e| format!("error al ejecutar tar: {e}"))?;
        if !output.status.success() {
            return Err(format!(
                "tar falló al extraer: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            ));
        }
        return Ok(());
    }

    if lower.ends_with(".zip") {
        // Valida primero entradas para bloquear zip-slip y symlinks antes de extraer.
        if validate_tar_entries(archive_path, false).await.is_ok() {
            let mut tar_cmd = Command::new("tar");
            tar_cmd
                .args([
                    "-xf",
                    &archive_path.to_string_lossy(),
                    "-C",
                    &extract_dir.to_string_lossy(),
                ])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .kill_on_drop(true);
            apply_no_window(&mut tar_cmd);

            if let Ok(Ok(output)) = tokio::time::timeout(EXTRACT_TIMEOUT, tar_cmd.output()).await {
                if output.status.success() {
                    return Ok(());
                }
            }
        }

        #[cfg(windows)]
        {
            let arc = archive_path.to_string_lossy().replace('\'', "''");
            let dst = extract_dir.to_string_lossy().replace('\'', "''");
            let ps_script = format!(
                "Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [IO.Compression.ZipFile]::OpenRead('{arc}'); try {{ foreach ($e in $z.Entries) {{ $n = $e.FullName -replace '\\\\','/'; if ($n.StartsWith('/') -or $n.Contains(':') -or ($n -split '/' -contains '..')) {{ throw \"unsafe zip entry: $n\" }} }} }} finally {{ $z.Dispose() }}; Expand-Archive -LiteralPath '{arc}' -DestinationPath '{dst}' -Force"
            );
            let mut ps = Command::new("powershell.exe");
            ps.args(["-NoProfile", "-Command", &ps_script])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .kill_on_drop(true);
            apply_no_window(&mut ps);
            let output = tokio::time::timeout(EXTRACT_TIMEOUT, ps.output())
                .await
                .map_err(|_| "Expand-Archive tardó demasiado".to_string())?
                .map_err(|e| format!("error al ejecutar PowerShell: {e}"))?;
            if !output.status.success() {
                return Err(format!(
                    "no se pudo extraer el .zip: {}",
                    String::from_utf8_lossy(&output.stderr).trim()
                ));
            }
            return Ok(());
        }

        #[cfg(not(windows))]
        {
            let mut list_zip = Command::new("unzip");
            list_zip
                .args(["-Z1", &archive_path.to_string_lossy()])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .kill_on_drop(true);
            let list_out = tokio::time::timeout(EXTRACT_TIMEOUT, list_zip.output())
                .await
                .map_err(|_| "la inspección del .zip tardó demasiado".to_string())?
                .map_err(|_| {
                    "no se pudo extraer el archivo .zip (instala unzip o usa .tar.gz)".to_string()
                })?;
            if !list_out.status.success() {
                return Err("no se pudo listar el contenido del archivo .zip".to_string());
            }
            validate_archive_listing(&String::from_utf8_lossy(&list_out.stdout))?;

            let mut unzip = Command::new("unzip");
            unzip
                .args([
                    "-q",
                    "-o",
                    &archive_path.to_string_lossy(),
                    "-d",
                    &extract_dir.to_string_lossy(),
                ])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .kill_on_drop(true);
            match tokio::time::timeout(EXTRACT_TIMEOUT, unzip.output()).await {
                Ok(Ok(output)) if output.status.success() => return Ok(()),
                Ok(Ok(output)) => {
                    return Err(format!(
                        "no se pudo extraer el archivo .zip con tar ni unzip: {}",
                        String::from_utf8_lossy(&output.stderr).trim()
                    ));
                }
                _ => {
                    return Err(
                        "no se pudo extraer el archivo .zip (instala unzip o usa .tar.gz)"
                            .to_string(),
                    );
                }
            }
        }
    }

    Err(format!("formato de archivo no soportado: {lower}"))
}

fn locate_staged_root(extract_dir: &Path) -> Result<PathBuf, String> {
    if extract_dir.join("bin").is_dir() {
        return Ok(extract_dir.to_path_buf());
    }
    let entries: Vec<PathBuf> = fs::read_dir(extract_dir)
        .map_err(|e| format!("no se pudo leer directorio extraído: {e}"))?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    if entries.len() == 1 && entries[0].join("bin").is_dir() {
        return Ok(entries[0].clone());
    }
    Err("la estructura del paquete de Basalt no contiene una carpeta 'bin/'".to_string())
}

fn install_from_staged(staged_root: &Path, install_root: &Path) -> Result<(), String> {
    copy_dir_recursive(staged_root, install_root, true)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let bin_dir = install_root.join("bin");
        if let Ok(entries) = fs::read_dir(bin_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    if let Ok(meta) = fs::metadata(&p) {
                        let mut perms = meta.permissions();
                        perms.set_mode(perms.mode() | 0o111);
                        let _ = fs::set_permissions(&p, perms);
                    }
                }
            }
        }
    }

    Ok(())
}

fn should_skip_user_entry(name: &str, is_root_level: bool) -> bool {
    let lower = name.to_lowercase();
    if is_root_level && matches!(lower.as_str(), "models" | ".venv" | "venv" | "configs") {
        return true;
    }
    if lower.ends_with(".basalt") || lower.ends_with(".prof") {
        return true;
    }
    lower.starts_with("basalt_config") && lower.ends_with(".json")
}

fn copy_dir_recursive(src: &Path, dst: &Path, protect_user_data: bool) -> Result<(), String> {
    copy_dir_recursive_inner(src, dst, protect_user_data, true, "")
}

fn copy_dir_recursive_inner(
    src: &Path,
    dst: &Path,
    protect_user_data: bool,
    is_root_level: bool,
    rel_dir: &str,
) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("no se pudo crear '{}': {e}", dst.display()))?;
    let entries =
        fs::read_dir(src).map_err(|e| format!("no se pudo leer '{}': {e}", src.display()))?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name == "."
            || name == ".."
            || Path::new(&name)
                .components()
                .any(|c| matches!(c, Component::ParentDir))
        {
            return Err("entrada inválida en paquete de actualización".to_string());
        }
        if protect_user_data && should_skip_user_entry(&name, is_root_level) {
            continue;
        }
        let file_type = entry
            .file_type()
            .map_err(|e| format!("no se pudo leer tipo de '{}': {e}", name))?;
        let src_path = entry.path();
        let dst_path = dst.join(&name);
        let child_rel = if rel_dir.is_empty() {
            name.clone()
        } else {
            format!("{rel_dir}/{name}")
        };
        if file_type.is_symlink() {
            // Preserva solo symlinks relativos internos (p. ej. libcublas.so -> libcublas.so.13).
            #[cfg(unix)]
            if let Ok(target) = fs::read_link(&src_path) {
                let target_str = target.to_string_lossy();
                if is_safe_relative_symlink(&child_rel, &target_str) {
                    if let Ok(meta) = fs::symlink_metadata(&dst_path) {
                        if meta.is_file() || meta.file_type().is_symlink() {
                            let _ = fs::remove_file(&dst_path);
                        }
                    }
                    std::os::unix::fs::symlink(&target, &dst_path).map_err(|e| {
                        format!("no se pudo recrear enlace '{}': {e}", dst_path.display())
                    })?;
                }
            }
            continue;
        }
        if file_type.is_dir() {
            copy_dir_recursive_inner(&src_path, &dst_path, protect_user_data, false, &child_rel)?;
        } else if file_type.is_file() {
            fs::copy(&src_path, &dst_path)
                .map_err(|e| format!("no se pudo actualizar '{}': {e}", dst_path.display()))?;
        }
    }
    Ok(())
}

fn resolve_install_root(exec_path: &Path) -> Result<PathBuf, String> {
    let parent = exec_path
        .parent()
        .ok_or_else(|| "no se pudo resolver la carpeta del ejecutable basalt".to_string())?;
    let parent_name = parent
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_lowercase();
    if parent_name == "bin" {
        if let Some(root) = parent.parent() {
            return Ok(root.to_path_buf());
        }
    }
    Ok(parent.to_path_buf())
}

async fn detect_local_basalt_version(executable: &Path) -> (Option<String>, Option<String>) {
    let args = vec!["--version".to_string()];
    let Ok(output) =
        crate::platform::run_cmd_capture(executable, &args, None, VERSION_TIMEOUT).await
    else {
        return (None, None);
    };
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    let first_line = combined
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(ToOwned::to_owned);
    let version = first_line.as_deref().and_then(extract_version_string);
    (version, first_line)
}

fn is_allowed_github_url(url: &str) -> bool {
    url.starts_with("https://github.com/")
        || url.starts_with("https://objects.githubusercontent.com/")
}

fn select_release_asset(assets: &[GithubAsset], os: &str, arch: &str) -> Option<GithubAsset> {
    let os_token = match os {
        "windows" => "windows",
        "linux" => "linux",
        _ => return None,
    };
    let arch_tokens: &[&str] = match arch {
        "x86_64" | "amd64" => &["x64", "x86_64", "amd64"],
        "aarch64" | "arm64" => &["arm64", "aarch64"],
        _ => return None,
    };
    let ext_tokens: &[&str] = if os == "windows" {
        &[".zip"]
    } else {
        &[".tar.gz", ".tgz"]
    };

    assets
        .iter()
        .find(|asset| {
            let lower = asset.name.to_lowercase();
            lower.contains(os_token)
                && arch_tokens.iter().any(|t| lower.contains(t))
                && ext_tokens.iter().any(|e| lower.ends_with(e))
        })
        .cloned()
}

pub fn normalize_version_str(raw: &str) -> String {
    raw.trim().trim_start_matches(['v', 'V']).to_string()
}

pub fn extract_version_string(text: &str) -> Option<String> {
    for token in text.split(|c: char| c.is_whitespace() || matches!(c, '(' | ')' | ',')) {
        let candidate = token.trim_start_matches(['v', 'V']);
        if parse_semver(candidate).is_some() {
            return Some(candidate.to_string());
        }
    }
    None
}

pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    parse_semver_full(raw).map(|(maj, min, pat, _)| (maj, min, pat))
}

fn parse_semver_full(raw: &str) -> Option<(u64, u64, u64, Option<String>)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let without_build = trimmed.split('+').next()?;
    let (core, pre) = match without_build.split_once('-') {
        Some((c, p)) => (c, Some(p.to_string())),
        None => (without_build, None),
    };
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = parts.next()?.parse::<u64>().ok()?;
    Some((major, minor, patch, pre))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver_full(current), parse_semver_full(latest)) {
        (Some((c1, c2, c3, c_pre)), Some((l1, l2, l3, l_pre))) => {
            if (l1, l2, l3) != (c1, c2, c3) {
                return (l1, l2, l3) > (c1, c2, c3);
            }
            match (c_pre, l_pre) {
                (Some(_), None) => true,
                (Some(cp), Some(lp)) => lp > cp,
                _ => false,
            }
        }
        _ => false,
    }
}

#[allow(clippy::too_many_arguments)]
fn emit_progress(
    app: &AppHandle,
    stage: &str,
    message: &str,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    percent: Option<f64>,
    new_executable: Option<String>,
    new_version: Option<String>,
    restarted: bool,
    error: Option<String>,
) {
    let payload = BasaltUpdateProgress {
        stage: stage.to_string(),
        message: message.to_string(),
        downloaded_bytes,
        total_bytes,
        percent,
        new_executable,
        new_version,
        restarted,
        error,
    };
    let _ = app.emit(EVENT_UPDATE_PROGRESS, &payload);
}

#[cfg(test)]
#[path = "updater_tests.rs"]
mod tests;
