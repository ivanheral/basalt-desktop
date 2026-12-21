use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use reqwest::header::{AUTHORIZATION, RANGE, USER_AGENT};
use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::fs::OpenOptions;
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio::sync::Mutex;

pub const EVENT_HF_PROGRESS: &str = "basalt://hf-progress";
const APP_USER_AGENT: &str = "basalt-gui/0.1.0";
const DOWNLOAD_BUFFER_BYTES: usize = 256 * 1024;

/// Entrada del catálogo curado de repositorios `.basalt` en Hugging Face.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfCatalogItem {
    pub id: String,
    pub name: String,
    pub repo_id: String,
    pub model_type: String,
    pub max_context: u64,
    pub input: Vec<String>,
    pub description: String,
}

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
        let client = Client::builder()
            .user_agent(APP_USER_AGENT)
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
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

    let mut req = client.get(&url).header(USER_AGENT, APP_USER_AGENT);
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

    let mut file = BufWriter::with_capacity(
        DOWNLOAD_BUFFER_BYTES,
        if resumed {
            OpenOptions::new()
                .append(true)
                .open(part_path)
                .await
                .map_err(|e| format!("no se pudo reanudar '{}': {e}", part_path.display()))?
        } else {
            OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(part_path)
                .await
                .map_err(|e| format!("no se pudo crear '{}': {e}", part_path.display()))?
        },
    );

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

    if final_path.exists() && cfg!(windows) {
        let _ = tokio::fs::remove_file(final_path).await;
    }
    tokio::fs::rename(part_path, final_path)
        .await
        .map_err(|e| format!("no se pudo finalizar '{}': {e}", final_path.display()))?;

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

/// Catálogo curado de repositorios `.basalt` conocidos de la documentación oficial de Basalt.
pub fn curated_catalog() -> Vec<HfCatalogItem> {
    vec![
        HfCatalogItem {
            id: "Qwen4-35B-A3B".into(),
            name: "Qwen4 35B A3B".into(),
            repo_id: "jesdga/Qwen4-35B-A3B-Basalt".into(),
            model_type: "moe".into(),
            max_context: 1_048_576,
            input: vec!["text".into(), "image".into(), "video".into()],
            description: "MoE de 35B (3B activos) con visión, vídeo y contexto hasta 1M.".into(),
        },
        HfCatalogItem {
            id: "Qwen3.8-Flash-Next".into(),
            name: "Qwen3.8 Flash-Next".into(),
            repo_id: "jesdga/Qwen3.8-Flash-Next-Basalt".into(),
            model_type: "moe".into(),
            max_context: 262_144,
            input: vec!["text".into(), "image".into(), "video".into()],
            description: "Motor principal qwen4exp con soporte multimodal y offload MoE a RAM."
                .into(),
        },
        HfCatalogItem {
            id: "Qwen3.8-27B".into(),
            name: "Qwen3.8 27B".into(),
            repo_id: "jesdga/Qwen3.8-27B-Basalt".into(),
            model_type: "dense".into(),
            max_context: 262_144,
            input: vec!["text".into(), "image".into(), "video".into()],
            description: "Modelo denso de 27B con soporte de visión y RoPE extendido.".into(),
        },
        HfCatalogItem {
            id: "Qwen3.6-35B-A3B".into(),
            name: "Qwen3.6 35B A3B".into(),
            repo_id: "jesdga/Qwen3.6-35B-A3B-Basalt".into(),
            model_type: "moe".into(),
            max_context: 262_144,
            input: vec!["text".into(), "image".into(), "video".into()],
            description: "MoE compacto de 35B optimizado para una sola GPU Blackwell.".into(),
        },
        HfCatalogItem {
            id: "Gemma-4".into(),
            name: "Gemma 4 (12B / 26B / 31B)".into(),
            repo_id: "jesdga/Gemma-4-Basalt".into(),
            model_type: "moe / dense".into(),
            max_context: 262_144,
            input: vec!["text".into(), "image".into()],
            description: "Familia Gemma 4 en formato .basalt (variantes 12B, 26B-A4B y 31B)."
                .into(),
        },
        HfCatalogItem {
            id: "DeepSeek-V4.1-Flash".into(),
            name: "DeepSeek V4.1 Flash".into(),
            repo_id: "jesdga/DeepSeek-V4.1-Flash-1017-Basalt".into(),
            model_type: "moe".into(),
            max_context: 1_048_576,
            input: vec!["text".into(), "image".into()],
            description: "MoE de gran escala con soporte multi-GPU y tabla n-gram.".into(),
        },
        HfCatalogItem {
            id: "Mistral-5-Nano".into(),
            name: "Mistral 5 Nano".into(),
            repo_id: "jesdga/Mistral-5-Nano-Basalt".into(),
            model_type: "moe".into(),
            max_context: 1_048_576,
            input: vec!["text".into(), "image".into()],
            description: "MoE con atención dispersa y KV FP8/int8.".into(),
        },
        HfCatalogItem {
            id: "Hy4-flash".into(),
            name: "Hy4-flash".into(),
            repo_id: "jesdga/Hy4-flash-Basalt".into(),
            model_type: "moe".into(),
            max_context: 1_048_576,
            input: vec!["text".into(), "image".into()],
            description: "MoE rápido con soporte multi-GPU y tabla n-gram.".into(),
        },
        HfCatalogItem {
            id: "Inkling-2-Mini".into(),
            name: "Inkling 2 Mini".into(),
            repo_id: "jesdga/Inkling-2-Mini-Basalt".into(),
            model_type: "moe".into(),
            max_context: 1_048_576,
            input: vec!["text".into(), "image".into()],
            description: "MoE ligero con drafting DSpark y KV nvfp4/int8/fp8.".into(),
        },
        HfCatalogItem {
            id: "ERNIE-5.5-Flash".into(),
            name: "ERNIE 5.5 Flash".into(),
            repo_id: "florian862-art/ERNIE-5.5-Flash-Preview-Basalt".into(),
            model_type: "moe".into(),
            max_context: 1_048_576,
            input: vec!["text".into()],
            description: "Pack comunitario de ERNIE 5.5 Flash en formato .basalt.".into(),
        },
    ]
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
    let mut req = client
        .get(url)
        .timeout(Duration::from_secs(20))
        .header(USER_AGENT, APP_USER_AGENT);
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

/// Busca repositorios en Hugging Face relacionados con `basalt`.
pub async fn search_repos(
    client: &Client,
    query: &str,
    token: Option<&str>,
) -> Result<Vec<HfRepoSummary>, String> {
    let trimmed = query.trim();
    let effective_query = if trimmed.is_empty() {
        "basalt".to_string()
    } else if trimmed.to_lowercase().contains("basalt") {
        trimmed.to_string()
    } else {
        format!("{trimmed} basalt")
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

    let mut files = Vec::new();
    for entry in entries {
        if entry.entry_type != "file" || !entry.path.to_lowercase().ends_with(".basalt") {
            continue;
        }
        let Some(file_name) = Path::new(&entry.path).file_name().and_then(|s| s.to_str()) else {
            continue;
        };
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

        files.push(HfBasaltFile {
            repo_id: repo_id.clone(),
            download_url: build_hf_download_url(&repo_id, &entry.path),
            file_name: file_name.to_string(),
            path: entry.path,
            size_bytes,
            already_installed,
            partial_bytes,
        });
    }
    files.sort_by_key(|f| f.file_name.to_lowercase());
    Ok(files)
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
    if cleaned
        .split('/')
        .any(|seg| seg.is_empty() || seg == "." || seg == "..")
    {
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

fn compute_percent(downloaded: u64, total: Option<u64>) -> Option<f64> {
    total.and_then(|t| (t > 0).then(|| ((downloaded as f64 / t as f64) * 100.0).min(100.0)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_repo_id_accepts_slug_and_full_url() {
        assert_eq!(
            normalize_repo_id("jesdga/Qwen4-35B-A3B-Basalt").unwrap(),
            "jesdga/Qwen4-35B-A3B-Basalt"
        );
        assert_eq!(
            normalize_repo_id("https://huggingface.co/jesdga/Gemma-4-Basalt/tree/main").unwrap(),
            "jesdga/Gemma-4-Basalt"
        );
        assert!(normalize_repo_id("invalido").is_err());
        assert!(normalize_repo_id("../mal/repo").is_err());
    }

    #[test]
    fn validate_repo_file_path_blocks_traversal() {
        assert_eq!(
            validate_repo_file_path("packs/Qwen4-NVFP4.basalt").unwrap(),
            "packs/Qwen4-NVFP4.basalt"
        );
        assert!(validate_repo_file_path("../secret.basalt").is_err());
        assert!(validate_repo_file_path("a/../b.basalt").is_err());
    }

    #[test]
    fn build_hf_download_url_encodes_spaces_and_keeps_slashes() {
        let url = build_hf_download_url("jesdga/Test-Basalt", "sub dir/My Model.basalt");
        assert_eq!(
            url,
            "https://huggingface.co/jesdga/Test-Basalt/resolve/main/sub%20dir/My%20Model.basalt?download=true"
        );
    }

    #[test]
    fn curated_catalog_contains_official_basalt_repos() {
        let catalog = curated_catalog();
        assert!(catalog.len() >= 8);
        assert!(catalog
            .iter()
            .any(|c| c.repo_id == "jesdga/Qwen4-35B-A3B-Basalt"));
    }
}
