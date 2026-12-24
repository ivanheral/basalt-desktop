use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use reqwest::header::{AUTHORIZATION, RANGE};
use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::sync::{watch, Mutex};

use crate::platform::{
    build_http_client, compute_percent, create_buffered_writer, replace_file_atomic,
    sha256_file_hex_with_progress,
};
use crate::system_inspector::query_disk_space;

const HF_IDLE_TIMEOUT: Duration = Duration::from_secs(60);

pub const EVENT_HF_PROGRESS: &str = "basalt://hf-progress";

/// Resultado de búsqueda de repositorios en Hugging Face.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfRepoSummary {
    pub repo_id: String,
    pub downloads: u64,
    pub likes: u64,
    pub last_modified: Option<String>,
    pub gated: bool,
}

/// Archivo `.basalt` disponible dentro de un repositorio de Hugging Face.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfBasaltFile {
    pub repo_id: String,
    pub path: String,
    pub file_name: String,
    pub size_bytes: Option<u64>,
    pub download_url: String,
    pub already_installed: bool,
    pub partial_bytes: u64,
    #[serde(default)]
    pub sha256: Option<String>,
}

/// Evento de progreso de descarga emitido en tiempo real a la interfaz.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfDownloadProgress {
    pub download_id: String,
    pub repo_id: String,
    pub file_name: String,
    pub dest_path: String,
    /// `starting`, `downloading`, `completed`, `cancelled`, `error`.
    pub status: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<f64>,
    pub speed_bytes_per_sec: f64,
    pub error: Option<String>,
}

struct ActiveDownload {
    cancel_tx: watch::Sender<bool>,
    cancel: Arc<AtomicBool>,
    done: watch::Receiver<bool>,
    dest_path: PathBuf,
    dest_key: String,
}

struct ActiveDownloadGuard {
    active: Arc<Mutex<HashMap<String, ActiveDownload>>>,
    download_id: String,
    cancel: Arc<AtomicBool>,
    done_tx: watch::Sender<bool>,
}

impl Drop for ActiveDownloadGuard {
    fn drop(&mut self) {
        self.cancel.store(true, Ordering::SeqCst);
        let _ = self.done_tx.send(true);
        if let Ok(mut guard) = self.active.try_lock() {
            guard.remove(&self.download_id);
        } else {
            let active = Arc::clone(&self.active);
            let id = self.download_id.clone();
            if let Ok(handle) = tokio::runtime::Handle::try_current() {
                handle.spawn(async move {
                    active.lock().await.remove(&id);
                });
            }
        }
    }
}

/// Gestor de descargas Hugging Face con cliente HTTP compartido, reanudación y cancelación.
#[derive(Clone)]
pub struct HfManager {
    client: Client,
    active: Arc<Mutex<HashMap<String, ActiveDownload>>>,
    known_dirs: Arc<Mutex<HashSet<PathBuf>>>,
}

impl Default for HfManager {
    fn default() -> Self {
        Self::new()
    }
}

impl HfManager {
    pub fn new() -> Self {
        Self {
            client: build_http_client(None),
            active: Arc::new(Mutex::new(HashMap::new())),
            known_dirs: Arc::new(Mutex::new(HashSet::new())),
        }
    }

    pub fn client(&self) -> &Client {
        &self.client
    }

    pub async fn known_download_dirs(&self) -> Vec<PathBuf> {
        self.known_dirs.lock().await.iter().cloned().collect()
    }

    pub async fn cancel(&self, download_id: &str) -> bool {
        let guard = self.active.lock().await;
        if let Some(entry) = guard.get(download_id) {
            entry.cancel.store(true, Ordering::SeqCst);
            let _ = entry.cancel_tx.send(true);
            true
        } else {
            false
        }
    }

    /// Cancela cualquier descarga activa cuyo destino `.basalt` o `.part` coincida exactamente con `target_path`
    /// y espera a que la tarea suelte el archivo (con timeout acotado).
    pub async fn cancel_matching_path(&self, target_path: &Path) -> bool {
        let normalized =
            std::fs::canonicalize(target_path).unwrap_or_else(|_| target_path.to_path_buf());
        let target_str = normalized.to_string_lossy();
        let lower = target_str.to_ascii_lowercase();
        let target_base_str = if lower.ends_with(".part") || lower.ends_with(".tmp") {
            let cut = target_str
                .len()
                .saturating_sub(if lower.ends_with(".part") { 5 } else { 4 });
            &target_str[..cut]
        } else {
            &target_str
        };
        let target_key = crate::config_manager::path_dedup_key(target_base_str);
        let waiters: Vec<watch::Receiver<bool>> = {
            let guard = self.active.lock().await;
            let mut matched = Vec::new();
            for entry in guard.values() {
                let canon_entry = std::fs::canonicalize(&entry.dest_path)
                    .unwrap_or_else(|_| entry.dest_path.clone());
                let entry_key =
                    crate::config_manager::path_dedup_key(&canon_entry.to_string_lossy());
                if !entry_key.is_empty() && entry_key == target_key {
                    entry.cancel.store(true, Ordering::SeqCst);
                    let _ = entry.cancel_tx.send(true);
                    matched.push(entry.done.clone());
                }
            }
            matched
        };
        let matched = !waiters.is_empty();
        for mut done_rx in waiters {
            let _ = tokio::time::timeout(
                Duration::from_secs(5),
                done_rx.wait_for(|&finished| finished),
            )
            .await;
        }
        matched
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn download_file(
        &self,
        app: AppHandle,
        repo_id_raw: String,
        file_path_raw: String,
        dest_dir_raw: String,
        token: Option<String>,
        expected_sha256: Option<String>,
    ) -> Result<HfDownloadProgress, String> {
        let repo_id = normalize_repo_id(&repo_id_raw)?;
        let file_path = validate_repo_file_path(&file_path_raw)?;
        let file_name = Path::new(&file_path)
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or_else(|| "nombre de archivo inválido".to_string())?
            .to_string();
        if !file_name.to_lowercase().ends_with(".basalt") {
            return Err("solo se permite descargar archivos con extensión .basalt".to_string());
        }

        let dest_dir = PathBuf::from(dest_dir_raw.trim());
        if dest_dir_raw.trim().is_empty() {
            return Err("debes seleccionar una carpeta de destino para los modelos".to_string());
        }
        tokio::fs::create_dir_all(&dest_dir)
            .await
            .map_err(|e| format!("no se pudo crear '{}': {e}", dest_dir.display()))?;
        let canon_dir = std::fs::canonicalize(&dest_dir).unwrap_or_else(|_| dest_dir.clone());
        self.known_dirs.lock().await.insert(canon_dir.clone());

        let final_path = canon_dir.join(&file_name);
        let part_path = canon_dir.join(format!("{file_name}.part"));
        let dest_key = crate::config_manager::path_dedup_key(&final_path.to_string_lossy());
        let download_id = format!("{repo_id}::{file_path}");
        let cancel_flag = Arc::new(AtomicBool::new(false));
        let (cancel_tx, cancel_rx) = watch::channel(false);
        let (done_tx, done_rx) = watch::channel(false);

        {
            let mut guard = self.active.lock().await;
            if guard.contains_key(&download_id)
                || guard.values().any(|entry| entry.dest_key == dest_key)
            {
                return Err(format!("ya hay una descarga en curso para '{file_name}'"));
            }
            guard.insert(
                download_id.clone(),
                ActiveDownload {
                    cancel_tx,
                    cancel: Arc::clone(&cancel_flag),
                    done: done_rx,
                    dest_path: final_path.clone(),
                    dest_key,
                },
            );
        }

        let _cleanup_guard = ActiveDownloadGuard {
            active: Arc::clone(&self.active),
            download_id: download_id.clone(),
            cancel: Arc::clone(&cancel_flag),
            done_tx,
        };

        run_streaming_download(
            &self.client,
            &app,
            &download_id,
            &repo_id,
            &file_path,
            &file_name,
            &final_path,
            &part_path,
            token.as_deref(),
            expected_sha256.as_deref(),
            &cancel_flag,
            cancel_rx,
        )
        .await
    }
}

fn emit_hf_error(app: &AppHandle, progress: &mut HfDownloadProgress, msg: String) -> String {
    progress.status = "error".to_string();
    progress.speed_bytes_per_sec = 0.0;
    progress.error = Some(msg.clone());
    let _ = app.emit(EVENT_HF_PROGRESS, &*progress);
    msg
}

#[allow(clippy::too_many_arguments)]
async fn run_streaming_download(
    client: &Client,
    app: &AppHandle,
    download_id: &str,
    repo_id: &str,
    file_path: &str,
    file_name: &str,
    final_path: &Path,
    part_path: &Path,
    token: Option<&str>,
    expected_sha256: Option<&str>,
    cancel_flag: &Arc<AtomicBool>,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<HfDownloadProgress, String> {
    let url = build_hf_download_url(repo_id, file_path);

    let existing_bytes = tokio::fs::metadata(part_path)
        .await
        .ok()
        .filter(|m| m.is_file())
        .map(|m| m.len())
        .unwrap_or(0);

    let mut progress = HfDownloadProgress {
        download_id: download_id.to_string(),
        repo_id: repo_id.to_string(),
        file_name: file_name.to_string(),
        dest_path: final_path.to_string_lossy().into_owned(),
        status: "starting".to_string(),
        downloaded_bytes: existing_bytes,
        total_bytes: None,
        percent: None,
        speed_bytes_per_sec: 0.0,
        error: None,
    };
    let _ = app.emit(EVENT_HF_PROGRESS, &progress);

    let mut req = client.get(&url);
    if let Some(tok) = token.map(str::trim).filter(|s| !s.is_empty()) {
        req = req.header(AUTHORIZATION, format!("Bearer {tok}"));
    }
    if existing_bytes > 0 {
        req = req.header(RANGE, format!("bytes={existing_bytes}-"));
    }

    let response = match crate::platform::race_cancel(
        &mut cancel_rx,
        tokio::time::timeout(HF_IDLE_TIMEOUT, req.send()),
    )
    .await
    {
        None => {
            progress.status = "cancelled".to_string();
            let _ = app.emit(EVENT_HF_PROGRESS, &progress);
            return Ok(progress);
        }
        Some(Ok(Ok(r))) => r,
        Some(Ok(Err(e))) => {
            return Err(emit_hf_error(
                app,
                &mut progress,
                format!("error de red al conectar con Hugging Face: {e}"),
            ));
        }
        Some(Err(_)) => {
            return Err(emit_hf_error(
                app,
                &mut progress,
                "tiempo de espera agotado conectando con Hugging Face".to_string(),
            ));
        }
    };

    let status = response.status();
    if status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN {
        let msg =
            "acceso denegado por Hugging Face (si el repo es privado o gated, añade tu HF Token)";
        progress.status = "error".to_string();
        progress.error = Some(msg.to_string());
        let _ = app.emit(EVENT_HF_PROGRESS, &progress);
        return Err(msg.to_string());
    }
    let mut downloaded: u64;
    let start_offset: u64;
    let total_bytes: Option<u64>;
    let started_at = Instant::now();

    if status == StatusCode::RANGE_NOT_SATISFIABLE && existing_bytes > 0 {
        // En 416 solo usamos Content-Range (no Content-Length, que suele ser el tamaño del cuerpo de error).
        let mut remote_len = response
            .headers()
            .get("content-range")
            .and_then(|v| v.to_str().ok())
            .and_then(|cr| cr.rsplit_once('/'))
            .and_then(|(_, total)| total.trim().parse::<u64>().ok());
        if remote_len.is_none() {
            let mut head_req = client.head(&url);
            if let Some(tok) = token.map(str::trim).filter(|s| !s.is_empty()) {
                head_req = head_req.header(AUTHORIZATION, format!("Bearer {tok}"));
            }
            if let Ok(resp) = head_req.send().await {
                if resp.status().is_success() {
                    remote_len = resp
                        .headers()
                        .get("x-linked-size")
                        .and_then(|v| v.to_str().ok())
                        .and_then(|s| s.parse::<u64>().ok())
                        .or_else(|| resp.content_length());
                }
            }
        }
        if remote_len.is_none() {
            // Respaldo con GET Range: bytes=0-0 (Hugging Face devuelve Content-Range: bytes 0-0/TOTAL).
            let mut probe_req = client.get(&url).header(RANGE, "bytes=0-0");
            if let Some(tok) = token.map(str::trim).filter(|s| !s.is_empty()) {
                probe_req = probe_req.header(AUTHORIZATION, format!("Bearer {tok}"));
            }
            if let Ok(resp) = probe_req.send().await {
                remote_len = resp
                    .headers()
                    .get("content-range")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|cr| cr.rsplit_once('/'))
                    .and_then(|(_, total)| total.trim().parse::<u64>().ok())
                    .or_else(|| {
                        resp.headers()
                            .get("x-linked-size")
                            .and_then(|v| v.to_str().ok())
                            .and_then(|s| s.parse::<u64>().ok())
                    });
            }
        }
        if remote_len == Some(existing_bytes) {
            downloaded = existing_bytes;
            start_offset = existing_bytes;
            total_bytes = remote_len;
        } else if let Some(actual_remote) = remote_len {
            if existing_bytes > actual_remote {
                let _ = tokio::fs::remove_file(part_path).await;
                let msg = format!(
                    "el archivo parcial ({existing_bytes} B) supera el tamaño remoto ({actual_remote} B); reintenta la descarga"
                );
                progress.status = "error".to_string();
                progress.error = Some(msg.clone());
                let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                return Err(msg);
            }
            let msg = format!(
                "el servidor rechazó reanudar (HTTP 416) con tamaño local {existing_bytes} B de {actual_remote} B; se conservó el .part"
            );
            progress.status = "error".to_string();
            progress.error = Some(msg.clone());
            let _ = app.emit(EVENT_HF_PROGRESS, &progress);
            return Err(msg);
        } else {
            // Nunca borramos un .part si no se pudo confirmar el tamaño remoto.
            let msg = "no se pudo confirmar el tamaño remoto tras HTTP 416; se conservó el archivo .part para reintentar";
            progress.status = "error".to_string();
            progress.error = Some(msg.to_string());
            let _ = app.emit(EVENT_HF_PROGRESS, &progress);
            return Err(msg.to_string());
        }
    } else if !status.is_success() {
        let msg = format!("Hugging Face respondió HTTP {status}");
        progress.status = "error".to_string();
        progress.error = Some(msg.clone());
        let _ = app.emit(EVENT_HF_PROGRESS, &progress);
        return Err(msg);
    } else {
        let resumed = status == StatusCode::PARTIAL_CONTENT && existing_bytes > 0;
        start_offset = if resumed { existing_bytes } else { 0 };
        total_bytes = parse_total_size(response.headers(), start_offset);

        // Verifica espacio disponible en disco antes de descargar archivos grandes.
        if let (Some(total), Some(parent)) = (total_bytes, final_path.parent()) {
            let remaining = total.saturating_sub(start_offset);
            if let Some(free) = query_disk_space(parent).free_bytes {
                let margin = 128 * 1024 * 1024;
                if remaining > 0 && free < remaining.saturating_add(margin) {
                    let msg = format!(
                        "espacio insuficiente en disco (faltan ~{} MiB)",
                        remaining.saturating_sub(free.saturating_sub(margin)) / (1024 * 1024)
                    );
                    progress.status = "error".to_string();
                    progress.error = Some(msg.clone());
                    let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                    return Err(msg);
                }
            }
        }

        let mut file = match create_buffered_writer(part_path, resumed).await {
            Ok(f) => f,
            Err(e) => return Err(emit_hf_error(app, &mut progress, e)),
        };

        downloaded = start_offset;
        let mut last_emit = Instant::now();
        let mut stream = response.bytes_stream();

        progress.status = "downloading".to_string();
        progress.downloaded_bytes = downloaded;
        progress.total_bytes = total_bytes;
        progress.percent = compute_percent(downloaded, total_bytes);
        let _ = app.emit(EVENT_HF_PROGRESS, &progress);

        loop {
            if cancel_flag.load(Ordering::SeqCst) {
                let _ = file.flush().await;
                progress.status = "cancelled".to_string();
                progress.downloaded_bytes = downloaded;
                progress.percent = compute_percent(downloaded, total_bytes);
                progress.speed_bytes_per_sec = 0.0;
                let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                return Ok(progress);
            }

            let next_item = match crate::platform::race_cancel(
                &mut cancel_rx,
                tokio::time::timeout(HF_IDLE_TIMEOUT, stream.next()),
            )
            .await
            {
                None => {
                    let _ = file.flush().await;
                    progress.status = "cancelled".to_string();
                    progress.downloaded_bytes = downloaded;
                    progress.percent = compute_percent(downloaded, total_bytes);
                    progress.speed_bytes_per_sec = 0.0;
                    let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                    return Ok(progress);
                }
                Some(item) => item,
            };

            let chunk_res = match next_item {
                Ok(Some(res)) => res,
                Ok(None) => break,
                Err(_) => {
                    let _ = file.flush().await;
                    return Err(emit_hf_error(
                        app,
                        &mut progress,
                        "descarga estancada (sin datos durante 60 s)".to_string(),
                    ));
                }
            };

            let chunk = match chunk_res {
                Ok(c) => c,
                Err(e) => {
                    let _ = file.flush().await;
                    progress.downloaded_bytes = downloaded;
                    return Err(emit_hf_error(
                        app,
                        &mut progress,
                        format!("conexión interrumpida durante la descarga: {e}"),
                    ));
                }
            };

            if let Err(e) = file.write_all(&chunk).await {
                progress.downloaded_bytes = downloaded;
                return Err(emit_hf_error(
                    app,
                    &mut progress,
                    format!("error al escribir en disco: {e}"),
                ));
            }
            downloaded = downloaded.saturating_add(chunk.len() as u64);

            if last_emit.elapsed() >= Duration::from_millis(200) {
                let elapsed = started_at.elapsed().as_secs_f64().max(0.001);
                let session_bytes = downloaded.saturating_sub(start_offset) as f64;
                progress.downloaded_bytes = downloaded;
                progress.total_bytes = total_bytes;
                progress.percent = compute_percent(downloaded, total_bytes);
                progress.speed_bytes_per_sec = session_bytes / elapsed;
                let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                last_emit = Instant::now();
            }
        }

        if let Err(e) = file.flush().await {
            progress.downloaded_bytes = downloaded;
            return Err(emit_hf_error(
                app,
                &mut progress,
                format!("error al volcar datos a disco: {e}"),
            ));
        }
        drop(file);
    }

    if let Some(expected) = expected_sha256
        .map(str::trim)
        .map(|s| s.trim_start_matches("sha256:").to_ascii_lowercase())
        .filter(|s| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit()))
    {
        let total_for_hash = total_bytes.or(Some(downloaded));
        progress.status = "verifying".to_string();
        progress.downloaded_bytes = 0;
        progress.total_bytes = total_for_hash;
        progress.percent = Some(0.0);
        progress.speed_bytes_per_sec = 0.0;
        let _ = app.emit(EVENT_HF_PROGRESS, &progress);

        let part_clone = part_path.to_path_buf();
        let app_clone = app.clone();
        let base_progress = progress.clone();
        let hash_flag = Arc::clone(cancel_flag);
        let actual_res = tokio::task::spawn_blocking(move || {
            let hash_start = Instant::now();
            let mut last_emit = Instant::now();
            sha256_file_hex_with_progress(&part_clone, |hashed, total| {
                if hash_flag.load(Ordering::SeqCst) {
                    return false;
                }
                if last_emit.elapsed() >= Duration::from_millis(250) || Some(hashed) == total {
                    let elapsed = hash_start.elapsed().as_secs_f64().max(0.001);
                    let mut p = base_progress.clone();
                    p.status = "verifying".to_string();
                    p.downloaded_bytes = hashed;
                    p.total_bytes = total.or(base_progress.total_bytes);
                    p.percent = compute_percent(hashed, p.total_bytes);
                    p.speed_bytes_per_sec = hashed as f64 / elapsed;
                    let _ = app_clone.emit(EVENT_HF_PROGRESS, &p);
                    last_emit = Instant::now();
                }
                true
            })
        })
        .await
        .map_err(|e| format!("error al verificar integridad SHA-256: {e}"))?;

        let actual = match actual_res {
            Ok(hex) => hex,
            Err(e) if e == "__cancelled__" => {
                progress.status = "cancelled".to_string();
                progress.downloaded_bytes = downloaded;
                progress.total_bytes = total_for_hash;
                progress.percent = compute_percent(downloaded, total_for_hash);
                progress.speed_bytes_per_sec = 0.0;
                let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                return Ok(progress);
            }
            Err(e) => return Err(e),
        };
        if actual != expected {
            let _ = tokio::fs::remove_file(part_path).await;
            let msg = format!(
                "SHA-256 no coincide (esperado {}, obtenido {}); descarga descartada",
                &expected[..12],
                &actual[..12]
            );
            progress.status = "error".to_string();
            progress.error = Some(msg.clone());
            let _ = app.emit(EVENT_HF_PROGRESS, &progress);
            return Err(msg);
        }
    }

    if let Err(e) = replace_file_atomic(part_path, final_path) {
        return Err(emit_hf_error(app, &mut progress, e));
    }

    let elapsed = started_at.elapsed().as_secs_f64().max(0.001);
    let session_bytes = downloaded.saturating_sub(start_offset) as f64;
    progress.status = "completed".to_string();
    progress.downloaded_bytes = downloaded;
    progress.total_bytes = total_bytes.or(Some(downloaded));
    progress.percent = Some(100.0);
    progress.speed_bytes_per_sec = session_bytes / elapsed;
    let _ = app.emit(EVENT_HF_PROGRESS, &progress);
    Ok(progress)
}

#[derive(Debug, Deserialize)]
struct RawHfModelSearch {
    id: String,
    #[serde(default)]
    downloads: u64,
    #[serde(default)]
    likes: u64,
    #[serde(rename = "lastModified")]
    last_modified: Option<String>,
    #[serde(default)]
    gated: serde_json::Value,
}

async fn hf_get_json<T: serde::de::DeserializeOwned>(
    client: &Client,
    url: &str,
    query: Option<&[(&str, &str)]>,
    token: Option<&str>,
    context: &str,
) -> Result<T, String> {
    let mut req = client.get(url).timeout(Duration::from_secs(20));
    if let Some(q) = query {
        req = req.query(q);
    }
    if let Some(tok) = token.map(str::trim).filter(|s| !s.is_empty()) {
        req = req.header(AUTHORIZATION, format!("Bearer {tok}"));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("no se pudo {context}: {e}"))?;
    if resp.status() == StatusCode::UNAUTHORIZED || resp.status() == StatusCode::FORBIDDEN {
        return Err(
            "acceso denegado por Hugging Face; si es gated/privado añade tu HF Token".to_string(),
        );
    }
    if resp.status() == StatusCode::NOT_FOUND {
        return Err(format!("recurso no encontrado al {context}"));
    }
    if !resp.status().is_success() {
        return Err(format!("Hugging Face respondió HTTP {}", resp.status()));
    }
    resp.json()
        .await
        .map_err(|e| format!("respuesta inesperada de Hugging Face: {e}"))
}

/// Busca repositorios `.basalt` en Hugging Face (opcionalmente sin el filtro `basalt`).
pub async fn search_repos(
    client: &Client,
    query: &str,
    token: Option<&str>,
    basalt_only: bool,
) -> Result<Vec<HfRepoSummary>, String> {
    let trimmed = query.trim();
    let effective_query = if trimmed.is_empty() {
        "basalt".to_string()
    } else if basalt_only && !trimmed.to_lowercase().contains("basalt") {
        format!("{trimmed} basalt")
    } else {
        trimmed.to_string()
    };

    let raw: Vec<RawHfModelSearch> = hf_get_json(
        client,
        "https://huggingface.co/api/models",
        Some(&[
            ("search", effective_query.as_str()),
            ("sort", "downloads"),
            ("direction", "-1"),
            ("limit", "25"),
        ]),
        token,
        "consultar Hugging Face",
    )
    .await?;

    Ok(raw
        .into_iter()
        .map(|m| HfRepoSummary {
            repo_id: m.id,
            downloads: m.downloads,
            likes: m.likes,
            last_modified: m.last_modified,
            gated: match m.gated {
                serde_json::Value::Bool(b) => b,
                serde_json::Value::String(s) => !s.is_empty() && s != "false",
                _ => false,
            },
        })
        .collect())
}

#[derive(Debug, Deserialize)]
struct RawHfTreeEntry {
    #[serde(rename = "type")]
    entry_type: String,
    path: String,
    size: Option<u64>,
    lfs: Option<RawHfLfs>,
}

#[derive(Debug, Deserialize)]
struct RawHfLfs {
    size: Option<u64>,
    oid: Option<String>,
}

/// Lista todos los archivos `.basalt` disponibles en un repositorio Hugging Face.
pub async fn list_basalt_files(
    client: &Client,
    repo_id_raw: &str,
    dest_dir: Option<&str>,
    token: Option<&str>,
) -> Result<Vec<HfBasaltFile>, String> {
    let repo_id = normalize_repo_id(repo_id_raw)?;
    let url = format!("https://huggingface.co/api/models/{repo_id}/tree/main?recursive=true");
    let entries: Vec<RawHfTreeEntry> = hf_get_json(
        client,
        &url,
        None,
        token,
        &format!("leer el repositorio '{repo_id}'"),
    )
    .await?;

    let dest_path = dest_dir
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(Path::new);

    let mut basalt_files = Vec::new();

    for entry in entries {
        if entry.entry_type != "file" {
            continue;
        }
        if !entry.path.to_lowercase().ends_with(".basalt") {
            continue;
        }
        let Some(file_name) = Path::new(&entry.path).file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let sha256 = entry
            .lfs
            .as_ref()
            .and_then(|l| l.oid.as_deref())
            .map(|o| o.trim().trim_start_matches("sha256:").to_ascii_lowercase())
            .filter(|s| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit()));
        let size_bytes = entry.lfs.and_then(|l| l.size).or(entry.size);
        let (already_installed, partial_bytes) = if let Some(d) = dest_path {
            let installed = tokio::fs::metadata(d.join(file_name))
                .await
                .is_ok_and(|m| m.is_file());
            let partial = tokio::fs::metadata(d.join(format!("{file_name}.part")))
                .await
                .map(|m| m.len())
                .unwrap_or(0);
            (installed, partial)
        } else {
            (false, 0)
        };

        basalt_files.push(HfBasaltFile {
            repo_id: repo_id.clone(),
            download_url: build_hf_download_url(&repo_id, &entry.path),
            file_name: file_name.to_string(),
            path: entry.path,
            size_bytes,
            already_installed,
            partial_bytes,
            sha256,
        });
    }

    basalt_files.sort_by_key(|f| f.file_name.to_lowercase());
    Ok(basalt_files)
}

/// Normaliza un `owner/repo` o URL `https://huggingface.co/owner/repo` validando caracteres seguros.
pub fn normalize_repo_id(input: &str) -> Result<String, String> {
    let mut trimmed = input.trim().trim_end_matches('/');
    for prefix in [
        "https://huggingface.co/",
        "http://huggingface.co/",
        "https://www.huggingface.co/",
        "http://www.huggingface.co/",
    ] {
        if let Some(rest) = trimmed.strip_prefix(prefix) {
            trimmed = rest;
            break;
        }
    }
    if let Some((before_q, _)) = trimmed.split_once('?') {
        trimmed = before_q;
    }
    if let Some((before_h, _)) = trimmed.split_once('#') {
        trimmed = before_h;
    }
    let parts: Vec<&str> = trimmed.split('/').collect();
    if parts.len() < 2 {
        return Err("usa el formato 'usuario/repositorio' o una URL de Hugging Face".to_string());
    }
    let owner = parts[0].trim();
    let repo = parts[1].trim();
    if owner.is_empty()
        || repo.is_empty()
        || owner == "."
        || owner == ".."
        || repo == "."
        || repo == ".."
    {
        return Err("identificador de repositorio inválido".to_string());
    }
    let valid_char = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.');
    if !owner.chars().all(valid_char) || !repo.chars().all(valid_char) {
        return Err("el identificador de repositorio contiene caracteres no válidos".to_string());
    }
    Ok(format!("{owner}/{repo}"))
}

/// Valida que la ruta dentro del repositorio HF no intente salir del árbol (`..`).
pub fn validate_repo_file_path(path: &str) -> Result<String, String> {
    let normalized = path.trim().replace('\\', "/");
    let cleaned = normalized.trim_start_matches('/');
    if cleaned.is_empty() {
        return Err("ruta de archivo vacía".to_string());
    }
    if cleaned.split('/').any(|seg| {
        seg.is_empty() || seg == "." || seg == ".." || (cfg!(windows) && seg.contains(':'))
    }) {
        return Err("ruta de archivo remota inválida".to_string());
    }
    Ok(cleaned.to_string())
}

pub fn build_hf_download_url(repo_id: &str, file_path: &str) -> String {
    let encoded_path = file_path
        .split('/')
        .map(|seg| {
            seg.bytes()
                .flat_map(|b| match b {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => {
                        vec![b as char]
                    }
                    other => format!("%{other:02X}").chars().collect::<Vec<_>>(),
                })
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join("/");
    format!("https://huggingface.co/{repo_id}/resolve/main/{encoded_path}?download=true")
}

fn parse_total_size(headers: &reqwest::header::HeaderMap, start_offset: u64) -> Option<u64> {
    if let Some(cr) = headers.get("content-range").and_then(|v| v.to_str().ok()) {
        if let Some((_, total_str)) = cr.rsplit_once('/') {
            if let Ok(total) = total_str.trim().parse::<u64>() {
                return Some(total);
            }
        }
    }
    headers
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok())
        .map(|len| len.saturating_add(start_offset))
}

#[cfg(test)]
#[path = "hf_manager_tests.rs"]
mod tests;
