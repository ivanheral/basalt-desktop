use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;

use crate::platform::apply_no_window;
use crate::process_manager::resolve_python_for_executable;

pub const EVENT_CONVERT: &str = "basalt://convert-event";

/// Información sobre la disponibilidad de `tools/convert/convert.py`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertToolInfo {
    pub available: bool,
    pub script_path: Option<String>,
    pub python_path: Option<String>,
    #[serde(default)]
    pub supported_gguf_arches: Vec<String>,
    #[serde(default)]
    pub supported_checkpoint_arches: Vec<String>,
}

/// Petición para convertir un modelo GGUF o checkpoint safetensors a `.basalt`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertRequest {
    pub basalt_executable: String,
    #[serde(default)]
    pub python_path: Option<String>,
    /// `gguf` o `checkpoint`.
    pub mode: String,
    /// Archivo `.gguf` (modo `gguf`) o directorio checkpoint (modo `checkpoint`).
    pub source_path: String,
    pub output_path: String,
    #[serde(default)]
    pub mmproj_path: Option<String>,
    #[serde(default)]
    pub drafter_dir: Option<String>,
    #[serde(default)]
    pub sections_from: Option<String>,
    #[serde(default)]
    pub model_name: Option<String>,
    #[serde(default)]
    pub no_vision: bool,
    #[serde(default)]
    pub mlp_nvfp4: bool,
    #[serde(default)]
    pub force: bool,
    #[serde(default)]
    pub dry_run: bool,
}

/// Evento incremental emitido por `convert.py`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertEvent {
    /// `started`, `log`, `done`, `cancelled` o `error`.
    pub kind: String,
    pub message: String,
    pub output_path: Option<String>,
    pub exit_code: Option<i32>,
}

#[derive(Clone, Default)]
pub struct ConvertManager {
    active_pid: Arc<Mutex<Option<u32>>>,
    cancelled: Arc<Mutex<bool>>,
}

/// Busca `tools/convert/convert.py` relativo al ejecutable de Basalt.
pub fn find_convert_script(basalt_executable: &str) -> Option<PathBuf> {
    let exe = Path::new(basalt_executable.trim());
    let exe_dir = exe.parent()?;
    let root = if exe_dir
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("bin"))
    {
        exe_dir.parent().unwrap_or(exe_dir)
    } else {
        exe_dir
    };

    let rel = Path::new("tools").join("convert").join("convert.py");
    let mut candidates = vec![root.join(&rel)];
    if let Some(parent) = root.parent() {
        candidates.push(parent.join("src").join(&rel));
        candidates.push(parent.join(&rel));
    }
    candidates.into_iter().find(|p| p.is_file())
}

fn list_supported_arches(script_path: &Path) -> (Vec<String>, Vec<String>) {
    let Some(dir) = script_path.parent() else {
        return (Vec::new(), Vec::new());
    };
    let mut gguf_arches = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir.join("arch")) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("py") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    if stem != "__init__" && !stem.starts_with('_') {
                        gguf_arches.push(stem.to_string());
                    }
                }
            }
        }
    }
    gguf_arches.sort();

    let helper_modules = [
        "checkpoint_draft",
        "checkpoint_experts",
        "checkpoint_file",
        "checkpoint_tensors",
        "checkpoint_gemma4_config",
        "checkpoint_museglimmer_drafter",
        "checkpoint_museglimmer_vision",
    ];
    let mut ckpt_arches = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("py") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    if let Some(rest) = stem.strip_prefix("checkpoint_") {
                        if !helper_modules.contains(&stem) && !rest.is_empty() {
                            ckpt_arches.push(rest.to_string());
                        }
                    }
                }
            }
        }
    }
    ckpt_arches.sort();

    (gguf_arches, ckpt_arches)
}

pub fn inspect_convert_tool(basalt_executable: &str, python_path: Option<&str>) -> ConvertToolInfo {
    let script = find_convert_script(basalt_executable);
    let resolved_py =
        resolve_python_for_executable(Path::new(basalt_executable.trim()), python_path);
    let (supported_gguf_arches, supported_checkpoint_arches) = script
        .as_deref()
        .map(list_supported_arches)
        .unwrap_or_default();
    ConvertToolInfo {
        available: script.is_some(),
        script_path: script.map(|p| p.to_string_lossy().into_owned()),
        python_path: resolved_py,
        supported_gguf_arches,
        supported_checkpoint_arches,
    }
}

/// Construye los argumentos exactos y verificados para `tools/convert/convert.py`.
pub fn build_convert_args(script_path: &Path, req: &ConvertRequest) -> Result<Vec<String>, String> {
    let source = req.source_path.trim();
    let out = req.output_path.trim();
    if source.is_empty() {
        return Err("la ruta de origen está vacía".to_string());
    }
    if out.is_empty() {
        return Err("la ruta de salida .basalt está vacía".to_string());
    }
    if !out.to_lowercase().ends_with(".basalt") {
        return Err("la salida debe terminar en .basalt".to_string());
    }

    let mut args = vec![script_path.to_string_lossy().into_owned()];
    match req.mode.as_str() {
        "gguf" => {
            args.push("--gguf".into());
            args.push(source.into());
            if let Some(mmproj) = req
                .mmproj_path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                args.push("--mmproj".into());
                args.push(mmproj.into());
            } else if req.no_vision {
                args.push("--no-vision".into());
            }
            if req.dry_run {
                args.push("--dry-run".into());
            }
        }
        "checkpoint" => {
            args.push("--checkpoint".into());
            args.push(source.into());
            if let Some(drafter) = req
                .drafter_dir
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                args.push("--drafter".into());
                args.push(drafter.into());
            }
            if req.mlp_nvfp4 {
                args.push("--mlp-nvfp4".into());
            }
        }
        other => {
            return Err(format!("modo de conversión no soportado: '{other}'"));
        }
    }

    if let Some(base) = req
        .sections_from
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        args.push("--sections-from".into());
        args.push(base.into());
    }
    if let Some(name) = req
        .model_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        args.push("--name".into());
        args.push(name.into());
    }
    if req.force {
        args.push("--force".into());
    }
    args.push("--out".into());
    args.push(out.into());
    Ok(args)
}

impl ConvertManager {
    pub async fn cancel(&self) -> bool {
        let pid_opt = *self.active_pid.lock().await;
        if let Some(pid) = pid_opt {
            *self.cancelled.lock().await = true;
            #[cfg(windows)]
            {
                let mut cmd = Command::new("taskkill");
                cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
                apply_no_window(&mut cmd);
                let _ = cmd.status().await;
            }
            #[cfg(unix)]
            unsafe {
                libc::kill(pid as i32, libc::SIGTERM);
            }
            true
        } else {
            false
        }
    }

    pub async fn run_conversion(
        &self,
        app: AppHandle,
        req: ConvertRequest,
    ) -> Result<String, String> {
        if self.active_pid.lock().await.is_some() {
            return Err("ya hay una conversión en curso".to_string());
        }

        let script = find_convert_script(&req.basalt_executable).ok_or_else(|| {
            "no se encontró tools/convert/convert.py junto al ejecutable de Basalt".to_string()
        })?;
        let py = resolve_python_for_executable(
            Path::new(req.basalt_executable.trim()),
            req.python_path.as_deref(),
        )
        .unwrap_or_else(|| if cfg!(windows) { "python" } else { "python3" }.to_string());

        let args = build_convert_args(&script, &req)?;
        if let Some(parent) = Path::new(req.output_path.trim()).parent() {
            let _ = tokio::fs::create_dir_all(parent).await;
        }

        *self.cancelled.lock().await = false;
        let _ = app.emit(
            EVENT_CONVERT,
            ConvertEvent {
                kind: "started".into(),
                message: format!("{py} {}", args.join(" ")),
                output_path: Some(req.output_path.clone()),
                exit_code: None,
            },
        );

        let mut cmd = Command::new(&py);
        cmd.args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        apply_no_window(&mut cmd);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("no se pudo ejecutar convert.py con '{py}': {e}"))?;
        *self.active_pid.lock().await = child.id();

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let app_out = app.clone();
        let out_task = tokio::spawn(async move {
            if let Some(reader) = stdout {
                let mut lines = BufReader::new(reader).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_out.emit(
                        EVENT_CONVERT,
                        ConvertEvent {
                            kind: "log".into(),
                            message: line,
                            output_path: None,
                            exit_code: None,
                        },
                    );
                }
            }
        });
        let app_err = app.clone();
        let err_task = tokio::spawn(async move {
            if let Some(reader) = stderr {
                let mut lines = BufReader::new(reader).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_err.emit(
                        EVENT_CONVERT,
                        ConvertEvent {
                            kind: "log".into(),
                            message: line,
                            output_path: None,
                            exit_code: None,
                        },
                    );
                }
            }
        });

        let wait_res = child.wait().await;
        let _ = out_task.await;
        let _ = err_task.await;
        *self.active_pid.lock().await = None;
        let status = wait_res.map_err(|e| format!("error esperando a convert.py: {e}"))?;

        let was_cancelled = *self.cancelled.lock().await;
        let code = status.code();
        if was_cancelled {
            let _ = app.emit(
                EVENT_CONVERT,
                ConvertEvent {
                    kind: "cancelled".into(),
                    message: "Conversión cancelada.".into(),
                    output_path: Some(req.output_path.clone()),
                    exit_code: code,
                },
            );
            return Err("conversión cancelada".to_string());
        }

        if status.success() {
            let _ = app.emit(
                EVENT_CONVERT,
                ConvertEvent {
                    kind: "done".into(),
                    message: format!("Conversión completada: {}", req.output_path),
                    output_path: Some(req.output_path.clone()),
                    exit_code: code,
                },
            );
            Ok(req.output_path)
        } else {
            let msg = format!("convert.py falló (código {})", code.unwrap_or(-1));
            let _ = app.emit(
                EVENT_CONVERT,
                ConvertEvent {
                    kind: "error".into(),
                    message: msg.clone(),
                    output_path: Some(req.output_path.clone()),
                    exit_code: code,
                },
            );
            Err(msg)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_convert_args_supports_gguf_and_checkpoint_modes() {
        let script = Path::new("/basalt/tools/convert/convert.py");
        let gguf_args = build_convert_args(
            script,
            &ConvertRequest {
                basalt_executable: "/basalt/bin/basalt".into(),
                python_path: None,
                mode: "gguf".into(),
                source_path: "/dl/model-00001-of-00002.gguf".into(),
                output_path: "/models/my-model.basalt".into(),
                mmproj_path: None,
                drafter_dir: None,
                sections_from: None,
                model_name: Some("my-model".into()),
                no_vision: true,
                mlp_nvfp4: false,
                force: true,
                dry_run: false,
            },
        )
        .expect("gguf args");
        assert!(gguf_args.contains(&"--gguf".to_string()));
        assert!(gguf_args.contains(&"--no-vision".to_string()));
        assert!(gguf_args.contains(&"--force".to_string()));
        assert!(gguf_args.contains(&"--out".to_string()));

        let ckpt_args = build_convert_args(
            script,
            &ConvertRequest {
                basalt_executable: "/basalt/bin/basalt".into(),
                python_path: None,
                mode: "checkpoint".into(),
                source_path: "/dl/ckpt".into(),
                output_path: "/models/ckpt.basalt".into(),
                mmproj_path: None,
                drafter_dir: Some("/dl/drafter".into()),
                sections_from: None,
                model_name: None,
                no_vision: false,
                mlp_nvfp4: true,
                force: false,
                dry_run: false,
            },
        )
        .expect("ckpt args");
        assert!(ckpt_args.contains(&"--checkpoint".to_string()));
        assert!(ckpt_args.contains(&"--drafter".to_string()));
        assert!(ckpt_args.contains(&"--mlp-nvfp4".to_string()));
    }

    #[test]
    fn list_supported_arches_reads_arch_and_checkpoint_modules() {
        let dir = std::env::temp_dir().join(format!("basalt-conv-test-{}", uuid::Uuid::new_v4()));
        let arch_dir = dir.join("arch");
        std::fs::create_dir_all(&arch_dir).unwrap();
        std::fs::write(arch_dir.join("__init__.py"), "").unwrap();
        std::fs::write(arch_dir.join("qwen4exp.py"), "").unwrap();
        std::fs::write(arch_dir.join("deepseek41.py"), "").unwrap();
        std::fs::write(dir.join("checkpoint_gemma4.py"), "").unwrap();
        std::fs::write(dir.join("checkpoint_gemma4_config.py"), "").unwrap();
        std::fs::write(dir.join("checkpoint_file.py"), "").unwrap();

        let (gguf, ckpt) = list_supported_arches(&dir.join("convert.py"));
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(gguf, vec!["deepseek41", "qwen4exp"]);
        assert_eq!(ckpt, vec!["gemma4"]);
    }

    #[test]
    fn build_convert_args_rejects_non_basalt_output() {
        let script = Path::new("/basalt/tools/convert/convert.py");
        let err = build_convert_args(
            script,
            &ConvertRequest {
                basalt_executable: "/basalt/bin/basalt".into(),
                python_path: None,
                mode: "gguf".into(),
                source_path: "/dl/model.gguf".into(),
                output_path: "/models/model.gguf".into(),
                mmproj_path: None,
                drafter_dir: None,
                sections_from: None,
                model_name: None,
                no_vision: true,
                mlp_nvfp4: false,
                force: false,
                dry_run: false,
            },
        )
        .unwrap_err();
        assert!(err.contains(".basalt"));
    }
}
