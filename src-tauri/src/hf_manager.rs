use std::collections::HashMap;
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
use tokio::sync::Mutex;

use crate::platform::{
    build_http_client, compute_percent, create_buffered_writer, sha256_file_hex_with_progress,
};
use crate::system_inspector::query_disk_space;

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

/// Gestor de descargas Hugging Face con cliente HTTP compartido, reanudación y cancelación.
#[derive(Clone)]
pub struct HfManager {
    client: Client,
    active: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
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
        }
    }

    pub fn client(&self) -> &Client {
        &self.client
    }

    pub async fn cancel(&self, download_id: &str) -> bool {
        let guard = self.active.lock().await;
        if let Some(flag) = guard.get(download_id) {
            flag.store(true, Ordering::SeqCst);
            true
        } else {
            false
        }
    }

    /// Cancela cualquier descarga activa cuyo destino `.basalt` o `.part` coincida con `target_path`.
    pub async fn cancel_matching_path(&self, target_path: &Path) -> bool {
        let Some(raw_target_name) = target_path.file_name().and_then(|s| s.to_str()) else {
            return false;
        };
        let target_norm = crate::config_manager::path_dedup_key(raw_target_name);
        let target_base = target_norm.strip_suffix(".part").unwrap_or(&target_norm);
        let guard = self.active.lock().await;
        let mut matched = false;
        for (id, flag) in guard.iter() {
            if let Some((_, file_path)) = id.split_once("::") {
                let Some(raw_name) = Path::new(file_path).file_name().and_then(|s| s.to_str())
                else {
                    continue;
                };
                let name = crate::config_manager::path_dedup_key(raw_name);
                if !name.is_empty() && name == target_base {
                    flag.store(true, Ordering::SeqCst);
                    matched = true;
                }
            }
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

        let final_path = dest_dir.join(&file_name);
        let part_path = dest_dir.join(format!("{file_name}.part"));
        let download_id = format!("{repo_id}::{file_path}");
        let cancel_flag = Arc::new(AtomicBool::new(false));

        {
            let mut guard = self.active.lock().await;
            if guard.contains_key(&download_id) {
                return Err(format!("ya hay una descarga en curso para '{file_name}'"));
            }
            guard.insert(download_id.clone(), Arc::clone(&cancel_flag));
        }

        let result = run_streaming_download(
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
        )
        .await;

        self.active.lock().await.remove(&download_id);
        result
    }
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
) -> Result<HfDownloadProgress, String> {
    let url = build_hf_download_url(repo_id, file_path);

    let existing_bytes = tokio::fs::metadata(part_path)
        .await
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

    let response = req
        .send()
        .await
        .map_err(|e| format!("error de red al conectar con Hugging Face: {e}"))?;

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

        let mut file = create_buffered_writer(part_path, resumed).await?;

        downloaded = start_offset;
        let mut last_emit = Instant::now();
        let mut stream = response.bytes_stream();

        progress.status = "downloading".to_string();
        progress.downloaded_bytes = downloaded;
        progress.total_bytes = total_bytes;
        progress.percent = compute_percent(downloaded, total_bytes);
        let _ = app.emit(EVENT_HF_PROGRESS, &progress);

        while let Some(chunk_res) = stream.next().await {
            if cancel_flag.load(Ordering::SeqCst) {
                let _ = file.flush().await;
                progress.status = "cancelled".to_string();
                progress.downloaded_bytes = downloaded;
                progress.percent = compute_percent(downloaded, total_bytes);
                progress.speed_bytes_per_sec = 0.0;
                let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                return Ok(progress);
            }

            let chunk = match chunk_res {
                Ok(c) => c,
                Err(e) => {
                    let _ = file.flush().await;
                    let msg = format!("conexión interrumpida durante la descarga: {e}");
                    progress.status = "error".to_string();
                    progress.downloaded_bytes = downloaded;
                    progress.error = Some(msg.clone());
                    let _ = app.emit(EVENT_HF_PROGRESS, &progress);
                    return Err(msg);
                }
            };

            file.write_all(&chunk)
                .await
                .map_err(|e| format!("error al escribir en disco: {e}"))?;
            downloaded += chunk.len() as u64;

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

        file.flush()
            .await
            .map_err(|e| format!("error al volcar datos a disco: {e}"))?;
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

    replace_file_atomic(part_path, final_path)?;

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

fn replace_file_atomic(src: &Path, dst: &Path) -> Result<(), String> {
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
                "no se pudo finalizar '{}' (comprueba si el modelo está en uso)",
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

/// Normaliza un `owner/repo` o URL `https://huggingface.co/owner/repo` validando caracteres seguros.
pub fn normalize_repo_id(input: &str) -> Result<String, String> {
    let mut trimmed = input.trim().trim_end_matches('/');
    if let Some(rest) = trimmed
        .strip_prefix("https://huggingface.co/")
        .or_else(|| trimmed.strip_prefix("http://huggingface.co/"))
    {
        trimmed = rest;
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
        .map(|len| len + start_offset)
}

#[cfg(test)]
#[path = "hf_manager_tests.rs"]
mod tests;
