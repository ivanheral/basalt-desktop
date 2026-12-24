use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::process::Command;

use crate::config_manager::home_dir;
use crate::healthcheck;
use crate::platform::apply_no_window;
use crate::system_inspector;

const MAX_READ_BYTES: u64 = 128 * 1024;
const MAX_WRITE_BYTES: usize = 10 * 1024 * 1024;
const MAX_OUTPUT_CHARS: usize = 32_000;
const MAX_LIST_ENTRIES: usize = 200;
const MAX_SEARCH_HITS: usize = 80;
const MAX_SEARCH_FILES: usize = 2_000;
const CMD_TIMEOUT_SECS: u64 = 30;
const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    ".venv",
    "__pycache__",
];

/// Petición para ejecutar una herramienta local desde el chat agéntico.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteChatToolRequest {
    pub tool_name: String,
    pub arguments_json: String,
    #[serde(default)]
    pub workspace_dir: Option<String>,
    #[serde(default)]
    pub host: Option<String>,
    #[serde(default)]
    pub port: Option<u16>,
    #[serde(default)]
    pub api_key: Option<String>,
}

/// Resultado devuelto al modelo en el mensaje `role: "tool"`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteChatToolResult {
    pub ok: bool,
    pub output: String,
}

/// Rutas reales del entorno del usuario expuestas al modo Agente del Chat.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentEnvironmentInfo {
    pub os: String,
    pub home_dir: Option<String>,
    pub desktop_dir: Option<String>,
    pub documents_dir: Option<String>,
}

#[cfg(any(target_os = "linux", test))]
fn parse_xdg_user_dir(content: &str, key: &str, home: &Path) -> Option<PathBuf> {
    let prefix = format!("{key}=");
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let Some(raw_val) = trimmed.strip_prefix(&prefix) else {
            continue;
        };
        let unquoted = raw_val
            .trim()
            .trim_start_matches('"')
            .trim_end_matches('"')
            .trim();
        if unquoted.is_empty() {
            return None;
        }
        let path = if let Some(rest) = unquoted.strip_prefix("$HOME/") {
            let trimmed_rest = rest.trim_end_matches('/');
            if trimmed_rest.is_empty() {
                return None;
            }
            home.join(trimmed_rest)
        } else if unquoted == "$HOME" {
            return None;
        } else if unquoted.starts_with('/') {
            PathBuf::from(unquoted)
        } else {
            home.join(unquoted)
        };
        return (path != home).then_some(path);
    }
    None
}

/// Resuelve las carpetas reales del usuario (OneDrive en Windows 11, XDG en Linux y defaults macOS).
pub fn get_agent_environment() -> AgentEnvironmentInfo {
    let home = home_dir();
    #[cfg(target_os = "linux")]
    let xdg_dirs_content = home.as_deref().and_then(|h| {
        let cfg_home = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| h.join(".config"));
        fs::read_to_string(cfg_home.join("user-dirs.dirs")).ok()
    });
    let desktop_dir = home.as_deref().and_then(|h| {
        let mut candidates = vec![h.join("Escritorio"), h.join("Desktop")];
        #[cfg(windows)]
        {
            let mut win_dirs = Vec::new();
            if let Some(onedrive) = std::env::var_os("OneDrive") {
                let od = PathBuf::from(onedrive);
                win_dirs.push(od.join("Escritorio"));
                win_dirs.push(od.join("Desktop"));
            }
            win_dirs.push(h.join("OneDrive").join("Escritorio"));
            win_dirs.push(h.join("OneDrive").join("Desktop"));
            candidates.splice(0..0, win_dirs);
        }
        #[cfg(target_os = "linux")]
        if let Some(ref content) = xdg_dirs_content {
            if let Some(p) = parse_xdg_user_dir(content, "XDG_DESKTOP_DIR", h) {
                candidates.insert(0, p);
            }
        }
        candidates
            .into_iter()
            .find(|p| p.is_dir())
            .map(|p| p.to_string_lossy().into_owned())
    });
    let documents_dir = home.as_deref().and_then(|h| {
        let mut candidates = vec![h.join("Documentos"), h.join("Documents")];
        #[cfg(windows)]
        {
            let mut win_dirs = Vec::new();
            if let Some(onedrive) = std::env::var_os("OneDrive") {
                let od = PathBuf::from(onedrive);
                win_dirs.push(od.join("Documentos"));
                win_dirs.push(od.join("Documents"));
            }
            win_dirs.push(h.join("OneDrive").join("Documentos"));
            win_dirs.push(h.join("OneDrive").join("Documents"));
            candidates.splice(0..0, win_dirs);
        }
        #[cfg(target_os = "linux")]
        if let Some(ref content) = xdg_dirs_content {
            if let Some(p) = parse_xdg_user_dir(content, "XDG_DOCUMENTS_DIR", h) {
                candidates.insert(0, p);
            }
        }
        candidates
            .into_iter()
            .find(|p| p.is_dir())
            .map(|p| p.to_string_lossy().into_owned())
    });
    AgentEnvironmentInfo {
        os: std::env::consts::OS.to_string(),
        home_dir: home.map(|p| p.to_string_lossy().into_owned()),
        desktop_dir,
        documents_dir,
    }
}

/// Ejecuta una herramienta del modo agéntico respetando el workspace seleccionado (o `home_dir()` por defecto).
pub async fn execute_chat_tool(req: ExecuteChatToolRequest) -> ExecuteChatToolResult {
    let args: Value = if req.arguments_json.trim().is_empty() {
        Value::Object(serde_json::Map::new())
    } else {
        match serde_json::from_str(&req.arguments_json) {
            Ok(v) => v,
            Err(err) => {
                return ExecuteChatToolResult {
                    ok: false,
                    output: format!("Error: argumentos JSON inválidos: {err}"),
                };
            }
        }
    };

    let res = match req.tool_name.as_str() {
        "get_system_status" => {
            tool_get_system_status(
                req.host.as_deref().unwrap_or("127.0.0.1"),
                req.port.unwrap_or(8080),
                req.api_key.as_deref(),
            )
            .await
        }
        "list_files" | "read_file" | "search_text" | "write_file" => {
            let tool = req.tool_name.clone();
            let ws_opt = req.workspace_dir.clone();
            let args_clone = args.clone();
            tokio::task::spawn_blocking(move || {
                with_workspace(&ws_opt, |ws| match tool.as_str() {
                    "list_files" => tool_list_files(ws, &args_clone),
                    "read_file" => tool_read_file(ws, &args_clone),
                    "search_text" => tool_search_text(ws, &args_clone),
                    "write_file" => tool_write_file(ws, &args_clone),
                    _ => unreachable!(),
                })
            })
            .await
            .unwrap_or_else(|e| Err(format!("error interno ejecutando herramienta: {e}")))
        }
        "run_command" => {
            let ws_path = req
                .workspace_dir
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(PathBuf::from)
                .or_else(home_dir);
            match ws_path {
                Some(ws) => tool_run_command(&ws, &args).await,
                None => {
                    Err("no se pudo resolver la carpeta de trabajo para ejecutar comandos".into())
                }
            }
        }
        other => Err(format!("herramienta desconocida: '{other}'")),
    };

    match res {
        Ok(output) => ExecuteChatToolResult {
            ok: true,
            output: truncate_chars(&output, MAX_OUTPUT_CHARS),
        },
        Err(err) => ExecuteChatToolResult {
            ok: false,
            output: format!("Error: {err}"),
        },
    }
}

fn with_workspace(
    workspace_dir: &Option<String>,
    f: impl FnOnce(&Path) -> Result<String, String>,
) -> Result<String, String> {
    let ws = workspace_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .or_else(home_dir)
        .ok_or_else(|| "no se pudo resolver la carpeta de trabajo del usuario".to_string())?;
    if !ws.is_dir() {
        return Err(format!(
            "la carpeta de trabajo no existe: '{}'",
            ws.display()
        ));
    }
    let canon = fs::canonicalize(&ws)
        .map_err(|e| format!("no se pudo resolver la carpeta de trabajo: {e}"))?;
    f(&canon)
}

/// Resuelve una ruta relativa (o absoluta dentro del workspace) bloqueando traversal (`..`) y escapes por symlink.
pub fn resolve_workspace_path(
    root: &Path,
    raw_rel: &str,
    must_exist: bool,
) -> Result<PathBuf, String> {
    let trimmed = raw_rel.trim();
    if trimmed.is_empty() || trimmed == "." {
        return Ok(root.to_path_buf());
    }
    let rel = Path::new(trimmed);
    if rel
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("la ruta no puede salir de la carpeta de trabajo ('..')".to_string());
    }
    let joined = if rel.is_absolute() {
        rel.to_path_buf()
    } else {
        root.join(rel)
    };
    if must_exist {
        let canon =
            fs::canonicalize(&joined).map_err(|e| format!("no se encontró '{trimmed}': {e}"))?;
        if !canon.starts_with(root) {
            return Err("la ruta apunta fuera de la carpeta de trabajo".to_string());
        }
        return Ok(canon);
    }
    let mut check = joined.clone();
    let mut tail_parts: Vec<std::ffi::OsString> = Vec::new();
    while !check.exists() {
        let Some(name) = check.file_name() else {
            break;
        };
        let Some(parent) = check.parent() else {
            break;
        };
        if parent == check {
            break;
        }
        tail_parts.push(name.to_os_string());
        check = parent.to_path_buf();
    }
    if check.exists() {
        let canon_ancestor = fs::canonicalize(&check)
            .map_err(|e| format!("no se pudo validar el destino '{trimmed}': {e}"))?;
        if !canon_ancestor.starts_with(root) {
            return Err("el destino apunta fuera de la carpeta de trabajo".to_string());
        }
        let mut resolved = canon_ancestor;
        for part in tail_parts.into_iter().rev() {
            resolved.push(part);
        }
        return Ok(resolved);
    }
    Err("el destino apunta fuera de la carpeta de trabajo".to_string())
}

fn tool_list_files(root: &Path, args: &Value) -> Result<String, String> {
    let sub = args.get("path").and_then(Value::as_str).unwrap_or(".");
    let max_depth = args
        .get("max_depth")
        .and_then(Value::as_u64)
        .unwrap_or(3)
        .min(6) as usize;
    let target = resolve_workspace_path(root, sub, true)?;
    if !target.is_dir() {
        return Err(format!("'{sub}' no es una carpeta"));
    }
    let mut out = Vec::new();
    walk_list(root, &target, 0, max_depth, &mut out);
    if out.is_empty() {
        return Ok("(carpeta vacía)".to_string());
    }
    let truncated = out.len() >= MAX_LIST_ENTRIES;
    let mut text = out.join("\n");
    if truncated {
        text.push_str(&format!("\n... (truncado a {MAX_LIST_ENTRIES} entradas)"));
    }
    Ok(text)
}

fn walk_list(root: &Path, dir: &Path, depth: usize, max_depth: usize, out: &mut Vec<String>) {
    if out.len() >= MAX_LIST_ENTRIES {
        return;
    }
    let Ok(canon_root) = fs::canonicalize(root) else {
        return;
    };
    let Ok(read) = fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = read.flatten().collect();
    entries.sort_by_key(|e| e.file_name().to_string_lossy().to_lowercase());
    for entry in entries {
        if out.len() >= MAX_LIST_ENTRIES {
            break;
        }
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        if ft.is_dir() {
            if IGNORED_DIRS.contains(&name.as_str()) {
                continue;
            }
            if !fs::canonicalize(&path).is_ok_and(|c| c.starts_with(&canon_root)) {
                continue;
            }
            out.push(format!("{rel}/"));
            if depth + 1 < max_depth {
                walk_list(root, &path, depth + 1, max_depth, out);
            }
        } else {
            out.push(format!("{rel} ({} B)", meta.len()));
        }
    }
}

fn tool_read_file(root: &Path, args: &Value) -> Result<String, String> {
    let rel = args
        .get("path")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "falta el parámetro 'path'".to_string())?;
    let target = resolve_workspace_path(root, rel, true)?;
    let meta = fs::metadata(&target).map_err(|e| format!("no se pudo leer '{rel}': {e}"))?;
    if !meta.is_file() {
        return Err(format!("'{rel}' no es un archivo"));
    }
    if meta.len() > MAX_READ_BYTES * 8 {
        return Err(format!("'{rel}' es demasiado grande ({} B)", meta.len()));
    }
    let bytes = fs::read(&target).map_err(|e| format!("error leyendo '{rel}': {e}"))?;
    let slice = if bytes.len() as u64 > MAX_READ_BYTES {
        &bytes[..MAX_READ_BYTES as usize]
    } else {
        &bytes[..]
    };
    let text = String::from_utf8_lossy(slice);
    let start_line = args
        .get("start_line")
        .and_then(Value::as_u64)
        .unwrap_or(1)
        .max(1) as usize;
    let end_line = args
        .get("end_line")
        .and_then(Value::as_u64)
        .map(|n| n as usize);
    let lines: Vec<&str> = text.lines().collect();
    let total = lines.len();
    let s_idx = (start_line - 1).min(total);
    let e_idx = end_line.unwrap_or(total).min(total);
    if s_idx >= e_idx && total > 0 {
        return Ok(format!("(rango vacío; el archivo tiene {total} líneas)"));
    }
    let numbered = lines[s_idx..e_idx]
        .iter()
        .enumerate()
        .map(|(i, l)| format!("{}: {}", s_idx + i + 1, l))
        .collect::<Vec<_>>()
        .join("\n");
    Ok(format!(
        "Archivo: {rel} (líneas {}-{e_idx} de {total})\n{numbered}",
        s_idx + 1
    ))
}

fn tool_search_text(root: &Path, args: &Value) -> Result<String, String> {
    let query = args
        .get("query")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "falta el parámetro 'query'".to_string())?;
    let sub = args.get("path").and_then(Value::as_str).unwrap_or(".");
    let target = resolve_workspace_path(root, sub, true)?;
    let needle = query.to_lowercase();
    let mut hits = Vec::new();
    let mut visited = 0usize;
    walk_search(root, &target, &needle, 0, 5, &mut visited, &mut hits);
    if hits.is_empty() {
        return Ok(format!("Sin coincidencias para '{query}'."));
    }
    let mut out = hits.join("\n");
    if hits.len() >= MAX_SEARCH_HITS {
        out.push_str(&format!(
            "\n... (truncado a {MAX_SEARCH_HITS} coincidencias)"
        ));
    }
    Ok(out)
}

fn walk_search(
    root: &Path,
    dir: &Path,
    needle: &str,
    depth: usize,
    max_depth: usize,
    visited: &mut usize,
    hits: &mut Vec<String>,
) {
    if hits.len() >= MAX_SEARCH_HITS || *visited >= MAX_SEARCH_FILES {
        return;
    }
    let Ok(canon_root) = fs::canonicalize(root) else {
        return;
    };
    let Ok(read) = fs::read_dir(dir) else {
        return;
    };
    for entry in read.flatten() {
        if hits.len() >= MAX_SEARCH_HITS || *visited >= MAX_SEARCH_FILES {
            break;
        }
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if ft.is_dir() {
            if !name.starts_with('.')
                && !IGNORED_DIRS.contains(&name.as_str())
                && depth < max_depth
                && fs::canonicalize(&path).is_ok_and(|c| c.starts_with(&canon_root))
            {
                walk_search(root, &path, needle, depth + 1, max_depth, visited, hits);
            }
            continue;
        }
        *visited = visited.saturating_add(1);
        if meta.len() > 256 * 1024 {
            continue;
        }
        let Ok(bytes) = fs::read(&path) else {
            continue;
        };
        if bytes.iter().take(1024).any(|b| *b == 0) {
            continue;
        }
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        for (idx, line) in String::from_utf8_lossy(&bytes).lines().enumerate() {
            if line.to_lowercase().contains(needle) {
                hits.push(format!(
                    "{rel}:{}: {}",
                    idx + 1,
                    truncate_chars(line.trim(), 180)
                ));
                if hits.len() >= MAX_SEARCH_HITS {
                    break;
                }
            }
        }
    }
}

fn tool_write_file(root: &Path, args: &Value) -> Result<String, String> {
    let rel = args
        .get("path")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "falta el parámetro 'path'".to_string())?;
    let content = args
        .get("content")
        .and_then(Value::as_str)
        .ok_or_else(|| "falta el parámetro 'content'".to_string())?;
    if content.len() > MAX_WRITE_BYTES {
        return Err(format!(
            "el contenido supera el límite permitido ({MAX_WRITE_BYTES} bytes)"
        ));
    }
    let target = resolve_workspace_path(root, rel, false)?;
    crate::config_manager::write_atomic(&target, content.as_bytes())
        .map_err(|e| format!("no se pudo escribir '{rel}': {e}"))?;
    Ok(format!(
        "Archivo escrito correctamente: {rel} ({} bytes)",
        content.len()
    ))
}

async fn read_stream_capped<R>(mut stream: R, cap: usize) -> (Vec<u8>, bool)
where
    R: tokio::io::AsyncRead + Unpin,
{
    use tokio::io::AsyncReadExt;
    let mut out = Vec::with_capacity(cap.min(64 * 1024));
    let mut scratch = [0u8; 8192];
    let mut truncated = false;
    loop {
        match stream.read(&mut scratch).await {
            Ok(0) | Err(_) => break,
            Ok(n) => {
                if out.len() < cap {
                    let take = (cap - out.len()).min(n);
                    out.extend_from_slice(&scratch[..take]);
                    if take < n {
                        truncated = true;
                    }
                } else {
                    truncated = true;
                }
            }
        }
    }
    (out, truncated)
}

async fn tool_run_command(root: &Path, args: &Value) -> Result<String, String> {
    const MAX_CMD_OUTPUT_BYTES: usize = 512 * 1024;
    let command_text = args
        .get("command")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "falta el parámetro 'command'".to_string())?;
    if !root.is_dir() {
        return Err(format!(
            "la carpeta de trabajo no existe: '{}'",
            root.display()
        ));
    }
    let mut cmd = if cfg!(windows) {
        let mut c = Command::new("powershell.exe");
        c.args(["-NoProfile", "-Command", command_text]);
        c
    } else {
        let mut c = Command::new("sh");
        c.args(["-c", command_text]);
        #[cfg(target_os = "macos")]
        {
            let cur_path = std::env::var("PATH").unwrap_or_else(|_| "/usr/bin:/bin".to_string());
            c.env(
                "PATH",
                format!("/opt/homebrew/bin:/usr/local/bin:{cur_path}"),
            );
        }
        #[cfg(unix)]
        {
            c.process_group(0);
        }
        c
    };
    cmd.current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    apply_no_window(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("no se pudo ejecutar el comando: {e}"))?;
    let pid = child.id();
    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();

    let wait_fut = async {
        let out_task = tokio::spawn(async move {
            match stdout_pipe {
                Some(s) => read_stream_capped(s, MAX_CMD_OUTPUT_BYTES).await,
                None => (Vec::new(), false),
            }
        });
        let err_task = tokio::spawn(async move {
            match stderr_pipe {
                Some(s) => read_stream_capped(s, MAX_CMD_OUTPUT_BYTES).await,
                None => (Vec::new(), false),
            }
        });
        let status = child
            .wait()
            .await
            .map_err(|e| format!("no se pudo ejecutar el comando: {e}"))?;
        let (stdout_bytes, out_trunc) = out_task.await.unwrap_or_default();
        let (stderr_bytes, err_trunc) = err_task.await.unwrap_or_default();
        Ok::<_, String>((status, stdout_bytes, out_trunc, stderr_bytes, err_trunc))
    };

    let (status, stdout_bytes, out_trunc, stderr_bytes, err_trunc) =
        match tokio::time::timeout(Duration::from_secs(CMD_TIMEOUT_SECS), wait_fut).await {
            Ok(res) => res?,
            Err(_) => {
                if let Some(p) = pid {
                    let _ = tokio::task::spawn_blocking(move || {
                        crate::process_manager::kill_process_tree_by_pid_blocking(p);
                    })
                    .await;
                }
                return Err(format!("tiempo de espera agotado ({CMD_TIMEOUT_SECS}s)"));
            }
        };

    let stdout = String::from_utf8_lossy(&stdout_bytes);
    let stderr = String::from_utf8_lossy(&stderr_bytes);
    let code = status.code().unwrap_or(-1);
    let mut body = format!("Código de salida: {code}");
    if !stdout.trim().is_empty() {
        body.push_str("\n--- stdout ---\n");
        body.push_str(stdout.trim());
        if out_trunc {
            body.push_str("\n... (stdout truncado a 512 KiB)");
        }
    }
    if !stderr.trim().is_empty() {
        body.push_str("\n--- stderr ---\n");
        body.push_str(stderr.trim());
        if err_trunc {
            body.push_str("\n... (stderr truncado a 512 KiB)");
        }
    }
    Ok(body)
}

async fn tool_get_system_status(
    host: &str,
    port: u16,
    api_key: Option<&str>,
) -> Result<String, String> {
    let status =
        healthcheck::fetch_v1_status(host, port, api_key, Some(Duration::from_millis(1500)))
            .await
            .ok();
    let metrics = healthcheck::fetch_metrics_telemetry(
        host,
        port,
        api_key,
        Some(Duration::from_millis(1500)),
    )
    .await
    .ok()
    .flatten();
    let need_fb = metrics
        .as_ref()
        .is_none_or(|m| healthcheck::gpus_need_fallback(&m.gpus));
    let fallback_gpus = if need_fb {
        system_inspector::query_live_gpu_telemetry().await
    } else {
        Vec::new()
    };
    let (models, status_tel) = status.unwrap_or_default();
    let telemetry = healthcheck::merge_telemetry(status_tel, metrics, fallback_gpus);
    let payload = serde_json::json!({
        "models": models,
        "telemetry": telemetry,
    });
    serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())
}

fn truncate_chars(input: &str, max_chars: usize) -> String {
    if input.chars().count() <= max_chars {
        return input.to_string();
    }
    let truncated: String = input.chars().take(max_chars).collect();
    format!("{truncated}\n... (salida truncada)")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_workspace_path_blocks_traversal_and_absolute_paths() {
        let tmp = std::env::temp_dir().join("basalt_agent_tools_test");
        let _ = fs::create_dir_all(&tmp);
        let canon = fs::canonicalize(&tmp).expect("canon");

        assert!(resolve_workspace_path(&canon, "../secret.txt", false).is_err());
        assert!(resolve_workspace_path(&canon, "a/../../b", false).is_err());
        assert!(resolve_workspace_path(&canon, "notes.txt", false).is_ok());
        assert!(resolve_workspace_path(
            &canon,
            &canon.join("inside.html").to_string_lossy(),
            false
        )
        .is_ok());
        let outside = std::env::temp_dir().join("outside_basalt_check.txt");
        assert!(resolve_workspace_path(&canon, &outside.to_string_lossy(), false).is_err());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn list_and_read_file_work_inside_workspace() {
        let tmp =
            std::env::temp_dir().join(format!("basalt_tools_{}", uuid::Uuid::new_v4().simple()));
        fs::create_dir_all(&tmp).expect("mkdir");
        fs::write(tmp.join("hello.txt"), "linea 1\nlinea 2\n").expect("write");
        let canon = fs::canonicalize(&tmp).expect("canon");

        let listed = tool_list_files(&canon, &serde_json::json!({})).expect("list");
        assert!(listed.contains("hello.txt"));

        let read = tool_read_file(
            &canon,
            &serde_json::json!({ "path": "hello.txt", "start_line": 2 }),
        )
        .expect("read");
        assert!(read.contains("2: linea 2"));

        let found =
            tool_search_text(&canon, &serde_json::json!({ "query": "linea 1" })).expect("search");
        assert!(found.contains("hello.txt:1:"));

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn write_file_creates_file_via_absolute_path_inside_subdir() {
        let tmp =
            std::env::temp_dir().join(format!("basalt_write_{}", uuid::Uuid::new_v4().simple()));
        let sub = tmp.join("pruebas");
        fs::create_dir_all(&sub).expect("mkdir");
        let canon = fs::canonicalize(&tmp).expect("canon");
        let target = sub.join("index.html");

        let res = tool_write_file(
            &canon,
            &serde_json::json!({
                "path": target.to_string_lossy(),
                "content": "<h1>Hola</h1>",
            }),
        )
        .expect("write");
        assert!(res.contains("Archivo escrito correctamente"));
        assert_eq!(fs::read_to_string(&target).expect("read"), "<h1>Hola</h1>");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn parse_xdg_user_dir_expands_home_and_ignores_comments() {
        let sample = "\
# XDG config
XDG_DESKTOP_DIR=\"$HOME/Bureau\"
XDG_DOCUMENTS_DIR=\"/data/Documentos\"
";
        let home = Path::new("/home/alice");
        assert_eq!(
            parse_xdg_user_dir(sample, "XDG_DESKTOP_DIR", home),
            Some(home.join("Bureau"))
        );
        assert_eq!(
            parse_xdg_user_dir(sample, "XDG_DOCUMENTS_DIR", home),
            Some(PathBuf::from("/data/Documentos"))
        );
        assert_eq!(parse_xdg_user_dir(sample, "XDG_MISSING", home), None);
        let disabled = "XDG_DESKTOP_DIR=\"$HOME/\"\nXDG_DOCUMENTS_DIR=\"$HOME\"\n";
        assert_eq!(parse_xdg_user_dir(disabled, "XDG_DESKTOP_DIR", home), None);
        assert_eq!(
            parse_xdg_user_dir(disabled, "XDG_DOCUMENTS_DIR", home),
            None
        );
    }
}
