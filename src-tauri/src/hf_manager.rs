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
    build_http_client, compute_percent, create_buffered_writer, sha256_file_hex,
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
    /// Descarga un archivo fuente de un repo HF (`.gguf`, `.safetensors`, `.json`, `.txt`, `.model`)
    /// preservando subrutas dentro de `dest_dir` para poder convertirlo con `tools/convert/convert.py`.
    pub async fn download_source_file(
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
        let lower = file_path.to_lowercase();
        let allowed = [
            ".gguf",
            ".safetensors",
            ".json",
            ".txt",
            ".model",
            ".tiktoken",
        ]
        .iter()
        .any(|ext| lower.ends_with(ext));
        if !allowed {
            return Err(format!(
                "extensión no permitida para conversión: '{file_path}'"
            ));
        }

        let dest_dir = PathBuf::from(dest_dir_raw.trim());
        if dest_dir_raw.trim().is_empty() {
            return Err("debes seleccionar una carpeta de destino".to_string());
        }
        let final_path = dest_dir.join(file_path.replace('/', std::path::MAIN_SEPARATOR_STR));
        if let Some(parent) = final_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| format!("no se pudo crear '{}': {e}", parent.display()))?;
        }
        let file_name = final_path
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or_else(|| "nombre de archivo inválido".to_string())?
            .to_string();
        let part_path = PathBuf::from(format!("{}.part", final_path.display()));
        let download_id = format!("src::{repo_id}::{file_path}");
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

/// Archivo convertible detectado en un repositorio Hugging Face (`.gguf`, `.safetensors`, config).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfRepoFiles {
    pub repo_id: String,
    pub repo_kind: String, // "basalt" | "gguf" | "checkpoint" | "mixed" | "unknown"
    pub basalt_files: Vec<HfBasaltFile>,
    pub convertible_files: Vec<HfBasaltFile>,
    #[serde(default)]
    pub gguf_architecture: Option<String>,
    #[serde(default)]
    pub base_model: Option<String>,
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
    cancel_flag: &AtomicBool,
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
    if status == StatusCode::RANGE_NOT_SATISFIABLE {
        // El archivo parcial ya tiene el tamaño completo o mayor; lo verificamos con HEAD/reinicio.
        let _ = tokio::fs::remove_file(part_path).await;
        let msg = "el archivo parcial no coincide con el tamaño remoto; reintenta la descarga";
        progress.status = "error".to_string();
        progress.error = Some(msg.to_string());
        let _ = app.emit(EVENT_HF_PROGRESS, &progress);
        return Err(msg.to_string());
    }
    if !status.is_success() {
        let msg = format!("Hugging Face respondió HTTP {status}");
        progress.status = "error".to_string();
        progress.error = Some(msg.clone());
        let _ = app.emit(EVENT_HF_PROGRESS, &progress);
        return Err(msg);
    }

    let resumed = status == StatusCode::PARTIAL_CONTENT && existing_bytes > 0;
    let start_offset = if resumed { existing_bytes } else { 0 };
    let total_bytes = parse_total_size(response.headers(), start_offset);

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

    let mut downloaded = start_offset;
    let started_at = Instant::now();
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

    if let Some(expected) = expected_sha256
        .map(str::trim)
        .map(|s| s.trim_start_matches("sha256:").to_ascii_lowercase())
        .filter(|s| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit()))
    {
        let part_clone = part_path.to_path_buf();
        let actual = tokio::task::spawn_blocking(move || sha256_file_hex(&part_clone))
            .await
            .map_err(|e| format!("error al verificar integridad SHA-256: {e}"))??;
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

/// Busca repositorios en Hugging Face (cualquier modelo por defecto, o solo `basalt`).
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
struct RawHfGgufMeta {
    architecture: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawHfModelInfo {
    #[serde(default)]
    gguf: Option<RawHfGgufMeta>,
    #[serde(default)]
    tags: Vec<String>,
}

fn extract_base_model_from_tags(tags: &[String]) -> Option<String> {
    for tag in tags {
        if let Some(rest) = tag.strip_prefix("base_model:") {
            if !rest.contains(':') {
                if let Ok(norm) = normalize_repo_id(rest) {
                    return Some(norm);
                }
            }
        }
    }
    None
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

/// Lista archivos `.basalt` y también fuentes convertibles (`.gguf`, `.safetensors`, config) de un repo HF.
pub async fn list_repo_files(
    client: &Client,
    repo_id_raw: &str,
    dest_dir: Option<&str>,
    token: Option<&str>,
) -> Result<HfRepoFiles, String> {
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
    let mut convertible_files = Vec::new();
    let mut has_gguf = false;
    let mut has_safetensors = false;

    for entry in entries {
        if entry.entry_type != "file" {
            continue;
        }
        let lower = entry.path.to_lowercase();
        let is_basalt = lower.ends_with(".basalt");
        let is_gguf = lower.ends_with(".gguf");
        let is_st = lower.ends_with(".safetensors");
        let is_meta = lower.ends_with(".json")
            || lower.ends_with(".model")
            || lower.ends_with(".tiktoken")
            || lower.ends_with("tokenizer.txt")
            || Path::new(&entry.path)
                .file_name()
                .and_then(|s| s.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case("license"));
        if !is_basalt && !is_gguf && !is_st && !is_meta {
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
        let (already_installed, partial_bytes) = if is_basalt {
            if let Some(d) = dest_path {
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
            }
        } else {
            (false, 0)
        };

        let item = HfBasaltFile {
            repo_id: repo_id.clone(),
            download_url: build_hf_download_url(&repo_id, &entry.path),
            file_name: file_name.to_string(),
            path: entry.path,
            size_bytes,
            already_installed,
            partial_bytes,
            sha256,
        };
        if is_basalt {
            basalt_files.push(item);
        } else {
            if is_gguf {
                has_gguf = true;
            }
            if is_st {
                has_safetensors = true;
            }
            convertible_files.push(item);
        }
    }

    basalt_files.sort_by_key(|f| f.file_name.to_lowercase());
    convertible_files.sort_by_key(|f| f.path.to_lowercase());

    let repo_kind = if !basalt_files.is_empty() && (has_gguf || has_safetensors) {
        "mixed"
    } else if !basalt_files.is_empty() {
        "basalt"
    } else if has_gguf {
        "gguf"
    } else if has_safetensors {
        "checkpoint"
    } else {
        "unknown"
    }
    .to_string();

    if !has_gguf && !has_safetensors {
        convertible_files.clear();
    }

    let (gguf_architecture, base_model) = if has_gguf {
        let info_url = format!("https://huggingface.co/api/models/{repo_id}");
        match hf_get_json::<RawHfModelInfo>(
            client,
            &info_url,
            None,
            token,
            &format!("leer metadatos de '{repo_id}'"),
        )
        .await
        {
            Ok(info) => (
                info.gguf
                    .and_then(|g| g.architecture)
                    .map(|s| s.trim().to_ascii_lowercase())
                    .filter(|s| !s.is_empty()),
                extract_base_model_from_tags(&info.tags),
            ),
            Err(_) => (None, None),
        }
    } else {
        (None, None)
    };

    Ok(HfRepoFiles {
        repo_id,
        repo_kind,
        basalt_files,
        convertible_files,
        gguf_architecture,
        base_model,
    })
}

/// Lista todos los archivos `.basalt` disponibles en un repositorio Hugging Face.
pub async fn list_basalt_files(
    client: &Client,
    repo_id_raw: &str,
    dest_dir: Option<&str>,
    token: Option<&str>,
) -> Result<Vec<HfBasaltFile>, String> {
    Ok(list_repo_files(client, repo_id_raw, dest_dir, token)
        .await?
        .basalt_files)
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
