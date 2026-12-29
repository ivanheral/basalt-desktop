use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config_manager::{find_in_path, home_dir, is_executable_file, write_atomic};
use crate::platform::{format_host_port, normalize_connect_host};

/// Definición de un agente de programación compatible con las APIs de Basalt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedAgent {
    pub id: String,
    pub name: String,
    /// `openai` (`/v1`) o `anthropic` (raíz `http://host:port`).
    pub protocol: String,
    pub description: String,
    pub installed: bool,
    pub executable_path: Option<String>,
}

/// Parámetros necesarios para lanzar un agente apuntando al servidor Basalt activo.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchAgentRequest {
    pub agent_id: String,
    pub host: String,
    pub port: u16,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub max_context: Option<u64>,
    #[serde(default)]
    pub api_key: Option<String>,
    #[serde(default)]
    pub working_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchAgentResult {
    pub agent_id: String,
    pub executable_path: String,
    pub endpoint: String,
    pub command_preview: String,
    pub config_path: Option<String>,
    pub config_preview: Option<String>,
    #[serde(default)]
    pub isolated_config: bool,
    #[serde(default)]
    pub untouched_global_path: Option<String>,
}

struct AgentSpec {
    id: &'static str,
    name: &'static str,
    protocol: &'static str,
    description: &'static str,
    bins: &'static [&'static str],
}

const AGENT_SPECS: &[AgentSpec] = &[
    AgentSpec {
        id: "claude",
        name: "Claude Code",
        protocol: "anthropic",
        description: "Usa el endpoint Anthropic nativo de Basalt (`ANTHROPIC_BASE_URL`).",
        bins: &["claude"],
    },
    AgentSpec {
        id: "opencode",
        name: "OpenCode",
        protocol: "openai",
        description: "Agente CLI compatible con API OpenAI (`/v1`).",
        bins: &["opencode"],
    },
    AgentSpec {
        id: "hermes",
        name: "Hermes Agent",
        protocol: "openai",
        description: "Lanza `hermes -m <modelo> --provider lmstudio` apuntando a Basalt.",
        bins: &["hermes"],
    },
    AgentSpec {
        id: "codex",
        name: "Codex CLI",
        protocol: "openai",
        description: "Lanza Codex con `OPENAI_BASE_URL` y el modelo activo.",
        bins: &["codex"],
    },
    AgentSpec {
        id: "pi",
        name: "Pi Agent",
        protocol: "openai",
        description: "Agente de código Pi con variables OpenAI apuntando a Basalt.",
        bins: &["pi"],
    },
    AgentSpec {
        id: "qwen",
        name: "Qwen Code",
        protocol: "openai",
        description: "CLI Qwen Code usando `OPENAI_BASE_URL` y `OPENAI_MODEL`.",
        bins: &["qwen"],
    },
    AgentSpec {
        id: "aider",
        name: "Aider",
        protocol: "openai",
        description: "Pair programming en terminal (`--model openai/<modelo>`).",
        bins: &["aider"],
    },
    AgentSpec {
        id: "goose",
        name: "Goose",
        protocol: "openai",
        description: "Agente Goose configurado con proveedor OpenAI local.",
        bins: &["goose"],
    },
];

/// Detecta qué agentes compatibles con Basalt están instalados en el sistema.
pub fn detect_installed_agents() -> Vec<DetectedAgent> {
    AGENT_SPECS
        .iter()
        .map(|spec| {
            let found = find_agent_executable(spec.id, spec.bins);
            DetectedAgent {
                id: spec.id.to_string(),
                name: spec.name.to_string(),
                protocol: spec.protocol.to_string(),
                description: spec.description.to_string(),
                installed: found.is_some(),
                executable_path: found.map(|p| p.to_string_lossy().into_owned()),
            }
        })
        .collect()
}

/// Plan resuelto de variables de entorno, argumentos y endpoint para un agente.
#[derive(Debug, Clone)]
pub struct LaunchPlan {
    pub display_name: String,
    pub env: Vec<(String, String)>,
    pub args: Vec<String>,
    pub endpoint: String,
}

/// Archivos de configuración JSON aislados que se generan bajo `runtime/agents/<id>/`.
#[derive(Debug, Clone)]
pub struct PreparedAgentConfig {
    pub primary_path: PathBuf,
    pub files: Vec<(PathBuf, Vec<u8>)>,
    pub extra_env: Vec<(String, String)>,
    pub extra_args: Vec<String>,
}

/// Fallback conservador cuando ni el servidor ni el perfil especifican `max-context`.
const DEFAULT_CONTEXT_FALLBACK: u64 = 32_768;

/// Resuelve las rutas y el contenido JSON aislado por agente sin tocar la configuración global
/// del usuario ni persistir secretos (API keys/tokens) en disco.
pub fn build_agent_config_files(
    runtime_dir: &Path,
    req: &LaunchAgentRequest,
) -> Result<Option<PreparedAgentConfig>, String> {
    let normalized_host = normalize_connect_host(&req.host);
    let root_url = format!("http://{}", format_host_port(&normalized_host, req.port));
    let openai_url = format!("{root_url}/v1");
    let model = req
        .model
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("basalt-local");
    let ctx = req
        .max_context
        .filter(|c| *c > 0)
        .unwrap_or(DEFAULT_CONTEXT_FALLBACK);
    let max_output = 16_384_u64.min(ctx);

    match req.agent_id.as_str() {
        "claude" => {
            let dir = runtime_dir.join("agents").join("claude");
            let path = dir.join("settings.json");
            let mut env_obj = serde_json::Map::new();
            env_obj.insert("ANTHROPIC_BASE_URL".into(), serde_json::json!(root_url));
            env_obj.insert("ANTHROPIC_MODEL".into(), serde_json::json!(model));
            env_obj.insert(
                "ANTHROPIC_SMALL_FAST_MODEL".into(),
                serde_json::json!(model),
            );
            if let Some(explicit_ctx) = req.max_context.filter(|c| *c > 0) {
                env_obj.insert(
                    "CLAUDE_CODE_MAX_CONTEXT_TOKENS".into(),
                    serde_json::json!(explicit_ctx.to_string()),
                );
            }
            let payload = serde_json::json!({
                "env": env_obj,
                "model": model,
            });
            let bytes = serde_json::to_vec_pretty(&payload)
                .map_err(|e| format!("error serializando settings.json de Claude: {e}"))?;
            let path_str = path.to_string_lossy().into_owned();
            Ok(Some(PreparedAgentConfig {
                primary_path: path.clone(),
                files: vec![(path, bytes)],
                extra_env: Vec::new(),
                extra_args: vec!["--settings".into(), path_str],
            }))
        }
        "opencode" => {
            let dir = runtime_dir.join("agents").join("opencode");
            let path = dir.join("opencode.json");
            let payload = serde_json::json!({
                "$schema": "https://opencode.ai/config.json",
                "provider": {
                    "basalt": {
                        "npm": "@ai-sdk/openai-compatible",
                        "name": "Basalt (local)",
                        "options": {
                            "baseURL": openai_url,
                            "apiKey": "{env:OPENAI_API_KEY}",
                        },
                        "models": {
                            model: {
                                "name": model,
                                "limit": {
                                    "context": ctx,
                                    "output": max_output,
                                },
                            },
                        },
                    },
                },
                "model": format!("basalt/{model}"),
            });
            let bytes = serde_json::to_vec_pretty(&payload)
                .map_err(|e| format!("error serializando opencode.json: {e}"))?;
            let path_str = path.to_string_lossy().into_owned();
            Ok(Some(PreparedAgentConfig {
                primary_path: path.clone(),
                files: vec![(path, bytes)],
                extra_env: vec![("OPENCODE_CONFIG".into(), path_str)],
                extra_args: Vec::new(),
            }))
        }
        "pi" => {
            let dir = runtime_dir.join("agents").join("pi");
            let path = dir.join("models.json");
            let payload = serde_json::json!({
                "providers": {
                    "basalt": {
                        "baseUrl": openai_url,
                        "api": "openai-completions",
                        "apiKey": "OPENAI_API_KEY",
                        "compat": {
                            "supportsDeveloperRole": false,
                            "supportsReasoningEffort": true,
                        },
                        "models": [{
                            "id": model,
                            "name": format!("{model} (Basalt, local)"),
                            "reasoning": true,
                            "input": ["text", "image"],
                            "contextWindow": ctx,
                            "maxTokens": max_output,
                            "cost": {
                                "input": 0,
                                "output": 0,
                                "cacheRead": 0,
                                "cacheWrite": 0,
                            },
                        }],
                    },
                },
            });
            let bytes = serde_json::to_vec_pretty(&payload)
                .map_err(|e| format!("error serializando models.json de Pi: {e}"))?;
            let dir_str = dir.to_string_lossy().into_owned();
            Ok(Some(PreparedAgentConfig {
                primary_path: path.clone(),
                files: vec![(path, bytes)],
                extra_env: Vec::new(),
                extra_args: vec![
                    "--agent-dir".into(),
                    dir_str,
                    "--provider".into(),
                    "basalt".into(),
                    "--model".into(),
                    model.to_string(),
                ],
            }))
        }
        _ => Ok(None),
    }
}

/// Construye el plan de lanzamiento (env vars, argumentos y endpoint) para un agente.
pub fn build_launch_plan(req: &LaunchAgentRequest) -> Result<LaunchPlan, String> {
    let spec = AGENT_SPECS
        .iter()
        .find(|s| s.id == req.agent_id)
        .ok_or_else(|| format!("agente desconocido: '{}'", req.agent_id))?;

    let normalized_host = normalize_connect_host(&req.host);
    let root_url = format!("http://{}", format_host_port(&normalized_host, req.port));
    let openai_url = format!("{root_url}/v1");
    let api_key = req
        .api_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("basalt-local")
        .to_string();
    let model = req
        .model
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("basalt-local")
        .to_string();

    let mut env = Vec::new();
    let mut args = Vec::new();
    let endpoint = match spec.id {
        "claude" => {
            env.push(("ANTHROPIC_BASE_URL".into(), root_url.clone()));
            env.push(("ANTHROPIC_AUTH_TOKEN".into(), api_key));
            env.push(("ANTHROPIC_MODEL".into(), model.clone()));
            env.push(("ANTHROPIC_SMALL_FAST_MODEL".into(), model));
            if let Some(ctx) = req.max_context.filter(|c| *c > 0) {
                env.push(("CLAUDE_CODE_MAX_CONTEXT_TOKENS".into(), ctx.to_string()));
            }
            root_url
        }
        "hermes" => {
            env.push(("OPENAI_BASE_URL".into(), openai_url.clone()));
            env.push(("OPENAI_API_KEY".into(), api_key));
            args.push("-m".into());
            args.push(model);
            args.push("--provider".into());
            args.push("lmstudio".into());
            openai_url
        }
        "codex" => {
            env.push(("OPENAI_BASE_URL".into(), openai_url.clone()));
            env.push(("OPENAI_API_KEY".into(), api_key));
            args.push("-m".into());
            args.push(model);
            openai_url
        }
        "qwen" => {
            env.push(("OPENAI_BASE_URL".into(), openai_url.clone()));
            env.push(("OPENAI_API_KEY".into(), api_key));
            env.push(("OPENAI_MODEL".into(), model.clone()));
            args.push("--openai-base-url".into());
            args.push(openai_url.clone());
            args.push("-m".into());
            args.push(model);
            args.push("--auth-type".into());
            args.push("openai".into());
            openai_url
        }
        "aider" => {
            env.push(("OPENAI_API_BASE".into(), openai_url.clone()));
            env.push(("OPENAI_API_KEY".into(), api_key));
            args.push("--model".into());
            args.push(format!("openai/{model}"));
            openai_url
        }
        "goose" => {
            env.push(("GOOSE_PROVIDER".into(), "openai".into()));
            env.push(("OPENAI_HOST".into(), root_url));
            env.push(("OPENAI_BASE_PATH".into(), "v1/chat/completions".into()));
            env.push(("OPENAI_API_KEY".into(), api_key));
            env.push(("GOOSE_MODEL".into(), model));
            args.push("session".into());
            openai_url
        }
        _ => {
            // opencode, pi y otros clientes OpenAI-compatible estándar.
            env.push(("OPENAI_BASE_URL".into(), openai_url.clone()));
            env.push(("OPENAI_API_KEY".into(), api_key));
            openai_url
        }
    };

    Ok(LaunchPlan {
        display_name: spec.name.to_string(),
        env,
        args,
        endpoint,
    })
}

/// Devuelve una vista previa exacta (sin escribir en disco ni abrir terminal) de cómo se lanzará el agente.
pub fn preview_agent_launch(
    runtime_dir: &Path,
    req: &LaunchAgentRequest,
) -> Result<LaunchAgentResult, String> {
    let spec = AGENT_SPECS
        .iter()
        .find(|s| s.id == req.agent_id)
        .ok_or_else(|| format!("agente desconocido: '{}'", req.agent_id))?;

    let executable_path = find_agent_executable(spec.id, spec.bins)
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|| spec.bins[0].to_string());

    let mut plan = build_launch_plan(req)?;
    let (config_path, config_preview, isolated_config) =
        if let Some(prepared) = build_agent_config_files(runtime_dir, req)? {
            let preview_text = prepared
                .files
                .first()
                .and_then(|(_, b)| String::from_utf8(b.clone()).ok());
            plan.env.extend(prepared.extra_env);
            plan.args.extend(prepared.extra_args);
            (
                Some(prepared.primary_path.to_string_lossy().into_owned()),
                preview_text,
                true,
            )
        } else {
            (None, None, false)
        };

    let command_preview = format_preview(&executable_path, &plan.env, &plan.args);
    let untouched_global_path = global_config_hint(spec.id);

    Ok(LaunchAgentResult {
        agent_id: spec.id.to_string(),
        executable_path,
        endpoint: plan.endpoint,
        command_preview,
        config_path,
        config_preview,
        isolated_config,
        untouched_global_path,
    })
}

fn global_config_hint(agent_id: &str) -> Option<String> {
    match agent_id {
        "claude" => Some("~/.claude/settings.json".to_string()),
        "opencode" => Some("~/.config/opencode/opencode.json".to_string()),
        "pi" => Some("~/.pi/agent/models.json".to_string()),
        "hermes" => Some("~/.hermes/config.yaml".to_string()),
        "codex" => Some("~/.codex/config.toml".to_string()),
        "qwen" => Some("~/.qwen/settings.json".to_string()),
        "aider" => Some("~/.aider.conf.yml".to_string()),
        "goose" => Some("~/.config/goose/config.yaml".to_string()),
        _ => None,
    }
}

/// Abre una ventana de terminal nueva ejecutando el agente seleccionado apuntando a Basalt.
pub fn launch_agent_in_terminal(
    runtime_dir: &Path,
    req: &LaunchAgentRequest,
) -> Result<LaunchAgentResult, String> {
    let spec = AGENT_SPECS
        .iter()
        .find(|s| s.id == req.agent_id)
        .ok_or_else(|| format!("agente desconocido: '{}'", req.agent_id))?;

    let executable = find_agent_executable(spec.id, spec.bins)
        .ok_or_else(|| format!("no se encontró '{}' instalado en este equipo", spec.name))?;
    let exe_str = executable.to_string_lossy().into_owned();

    let mut plan = build_launch_plan(req)?;
    let (config_path, config_preview, isolated_config) =
        if let Some(prepared) = build_agent_config_files(runtime_dir, req)? {
            let mut preview_text = None;
            for (path, bytes) in &prepared.files {
                write_atomic(path, bytes)?;
                if preview_text.is_none() {
                    preview_text = String::from_utf8(bytes.clone()).ok();
                }
            }
            plan.env.extend(prepared.extra_env);
            plan.args.extend(prepared.extra_args);
            (
                Some(prepared.primary_path.to_string_lossy().into_owned()),
                preview_text,
                true,
            )
        } else {
            (None, None, false)
        };

    let working_dir = req
        .working_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .or_else(home_dir)
        .unwrap_or_else(|| PathBuf::from("."));

    let command_preview = format_preview(&exe_str, &plan.env, &plan.args);
    cleanup_stale_launch_scripts(runtime_dir);

    spawn_terminal_script(
        runtime_dir,
        spec.id,
        &plan.display_name,
        &exe_str,
        &working_dir,
        &plan.env,
        &plan.args,
    )?;

    Ok(LaunchAgentResult {
        agent_id: spec.id.to_string(),
        executable_path: exe_str,
        endpoint: plan.endpoint,
        command_preview,
        config_path,
        config_preview,
        isolated_config,
        untouched_global_path: global_config_hint(spec.id),
    })
}

fn find_agent_executable(agent_id: &str, bins: &[&str]) -> Option<PathBuf> {
    let exts: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd", ".ps1", ""]
    } else {
        &[""]
    };

    for bin in bins {
        for ext in exts {
            let candidate_name = format!("{bin}{ext}");
            if let Some(found) = find_in_path(&candidate_name) {
                return Some(found);
            }
        }
    }

    // Rutas habituales fuera del PATH cuando se lanza la GUI desde el escritorio.
    let mut dirs = Vec::new();
    if let Some(h) = home_dir() {
        dirs.push(h.join(".local").join("bin"));
        dirs.push(h.join(".pi").join("agent").join("bin"));
        dirs.push(h.join(".cargo").join("bin"));
        dirs.push(h.join(".npm-global").join("bin"));
        dirs.push(h.join(".bun").join("bin"));
        dirs.push(h.join(".opencode").join("bin"));
        dirs.push(h.join(".local").join("share").join("pnpm"));
        dirs.push(h.join(".volta").join("bin"));
        dirs.push(
            h.join(".local")
                .join("share")
                .join("fnm")
                .join("aliases")
                .join("default")
                .join("bin"),
        );
        dirs.push(h.join(".asdf").join("shims"));
        dirs.push(h.join(".local").join("share").join("mise").join("shims"));
        dirs.push(h.join("go").join("bin"));
        dirs.push(h.join(".deno").join("bin"));
        if agent_id == "hermes" {
            dirs.push(h.join(".hermes").join("bin"));
        }
        #[cfg(unix)]
        {
            struct NvmVersion {
                parsed: Option<(u64, u64, u64)>,
                name: String,
                bin_dir: PathBuf,
            }
            let nvm_node = h.join(".nvm").join("versions").join("node");
            if let Ok(entries) = std::fs::read_dir(nvm_node) {
                let mut versions: Vec<NvmVersion> = entries
                    .flatten()
                    .filter_map(|e| {
                        let name = e.file_name().to_string_lossy().into_owned();
                        let bin_dir = e.path().join("bin");
                        if !bin_dir.is_dir() {
                            return None;
                        }
                        let mut parts = name.trim_start_matches(['v', 'V']).split('.');
                        let parsed = (|| {
                            let maj = parts.next()?.parse::<u64>().ok()?;
                            let min = parts
                                .next()
                                .and_then(|s| s.parse::<u64>().ok())
                                .unwrap_or(0);
                            let pat = parts
                                .next()
                                .and_then(|s| s.parse::<u64>().ok())
                                .unwrap_or(0);
                            Some((maj, min, pat))
                        })();
                        Some(NvmVersion {
                            parsed,
                            name,
                            bin_dir,
                        })
                    })
                    .collect();
                versions.sort_by(|a, b| b.parsed.cmp(&a.parsed).then_with(|| b.name.cmp(&a.name)));
                dirs.extend(versions.into_iter().map(|v| v.bin_dir));
            }
        }
    }
    #[cfg(windows)]
    {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            dirs.push(PathBuf::from(appdata).join("npm"));
        }
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let l = PathBuf::from(local);
            dirs.push(l.join("hermes").join("bin"));
            dirs.push(l.join("Programs").join("claude"));
        }
    }
    #[cfg(unix)]
    {
        dirs.push(PathBuf::from("/usr/local/bin"));
        dirs.push(PathBuf::from("/opt/homebrew/bin"));
        dirs.push(PathBuf::from("/opt/local/bin"));
        dirs.push(PathBuf::from("/home/linuxbrew/.linuxbrew/bin"));
        dirs.push(PathBuf::from("/snap/bin"));
    }

    for dir in dirs {
        for bin in bins {
            for ext in exts {
                let candidate = dir.join(format!("{bin}{ext}"));
                if is_executable_file(&candidate) {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

fn format_preview(exe: &str, env: &[(String, String)], args: &[String]) -> String {
    let env_part = env
        .iter()
        .map(|(k, v)| {
            if is_secret_env_var(k) {
                format!("{k}=***")
            } else {
                format!("{k}={v}")
            }
        })
        .collect::<Vec<_>>()
        .join(" ");
    let args_part = args.join(" ");
    if args_part.is_empty() {
        format!("{env_part} {exe}")
    } else {
        format!("{env_part} {exe} {args_part}")
    }
}

#[cfg(any(windows, test))]
fn build_windows_launch_script(
    script_path: &Path,
    display_name: &str,
    exe: &str,
    working_dir: &Path,
    env: &[(String, String)],
    args: &[String],
) -> Vec<u8> {
    // BOM UTF-8 para que Windows PowerShell 5.1 interprete rutas y títulos no ASCII correctamente.
    // Los secretos (KEY/TOKEN) se heredan vía Command::env y no se escriben en disco.
    let mut script = String::from("\u{FEFF}");
    script.push_str(&format!(
        "$Host.UI.RawUI.WindowTitle = {}\r\n",
        ps_quote(&format!("{display_name} — Basalt"))
    ));
    for (k, v) in env {
        if is_secret_env_var(k) {
            continue;
        }
        script.push_str(&format!("$env:{k} = {}\r\n", ps_quote(v)));
    }
    script.push_str(&format!(
        "Set-Location -LiteralPath {}\r\n",
        ps_quote(&working_dir.to_string_lossy())
    ));
    script.push_str(&format!(
        "Remove-Item -LiteralPath {} -Force -ErrorAction SilentlyContinue\r\n",
        ps_quote(&script_path.to_string_lossy())
    ));
    script.push_str(&format!(
        "Write-Host {} -ForegroundColor Cyan\r\n",
        ps_quote(&format!("Iniciando {display_name} conectado a Basalt..."))
    ));
    if args.is_empty() {
        script.push_str(&format!("& {}\r\n", ps_quote(exe)));
    } else {
        let arg_list = args
            .iter()
            .map(|a| ps_quote(a))
            .collect::<Vec<_>>()
            .join(" ");
        script.push_str(&format!("& {} {arg_list}\r\n", ps_quote(exe)));
    }
    script.into_bytes()
}

fn is_secret_env_var(key: &str) -> bool {
    crate::platform::is_secret_name(key)
}

fn cleanup_stale_launch_scripts(runtime_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(runtime_dir) else {
        return;
    };
    let cutoff = Duration::from_secs(3600);
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if !name.starts_with("launch-") || !(name.ends_with(".ps1") || name.ends_with(".sh")) {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            if let Ok(modified) = meta.modified() {
                if modified.elapsed().is_ok_and(|age| age > cutoff) {
                    let _ = std::fs::remove_file(&path);
                }
            }
        }
    }
}

#[cfg(any(windows, test))]
fn ps_quote(value: &str) -> String {
    let escaped = value
        .replace('\'', "''")
        .replace('\u{2018}', "\u{2018}\u{2018}")
        .replace('\u{2019}', "\u{2019}\u{2019}")
        .replace('\u{201A}', "\u{201A}\u{201A}")
        .replace('\u{201B}', "\u{201B}\u{201B}");
    format!("'{escaped}'")
}

#[cfg(windows)]
fn spawn_terminal_script(
    runtime_dir: &Path,
    agent_id: &str,
    display_name: &str,
    exe: &str,
    working_dir: &Path,
    env: &[(String, String)],
    args: &[String],
) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    let script_path = runtime_dir.join(format!(
        "launch-{agent_id}-{}.ps1",
        &Uuid::new_v4().simple().to_string()[..8]
    ));
    let bytes =
        build_windows_launch_script(&script_path, display_name, exe, working_dir, env, args);
    write_atomic(&script_path, &bytes)?;

    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
    let shell_bin = if find_in_path("pwsh.exe").is_some() {
        "pwsh.exe"
    } else {
        "powershell.exe"
    };
    let mut cmd = Command::new(shell_bin);
    for (k, v) in env {
        if is_secret_env_var(k) {
            cmd.env(k, v);
        }
    }
    cmd.args([
        "-NoExit",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        &script_path.to_string_lossy(),
    ])
    .creation_flags(CREATE_NEW_CONSOLE)
    .spawn()
    .map_err(|e| {
        let _ = std::fs::remove_file(&script_path);
        format!("no se pudo abrir la terminal para {display_name}: {e}")
    })?;
    Ok(())
}

#[cfg(any(unix, test))]
fn sh_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

#[cfg(any(unix, test))]
fn build_unix_launch_script(
    script_path: &Path,
    exe: &str,
    working_dir: &Path,
    env: &[(String, String)],
    args: &[String],
    include_secrets: bool,
) -> Vec<u8> {
    let mut script = String::from("#!/usr/bin/env sh\n");
    let quoted_script = sh_quote(&script_path.to_string_lossy());
    // Borrado garantizado incluso si `cd` falla o Terminal/TCC bloquea la carpeta.
    script.push_str(&format!(
        "trap 'rm -f -- {quoted_script}' EXIT HUP INT TERM\n"
    ));
    let mut path_prefixes: Vec<String> = Vec::new();
    if let Some(parent) = Path::new(exe).parent() {
        let p = parent.to_string_lossy();
        if !p.is_empty() {
            path_prefixes.push(sh_quote(&p));
        }
    }
    path_prefixes.push("\"$HOME/.local/bin\"".to_string());
    path_prefixes.push("'/opt/homebrew/bin'".to_string());
    path_prefixes.push("'/usr/local/bin'".to_string());
    script.push_str(&format!(
        "export PATH={}:\"${{PATH:-/usr/bin:/bin}}\"\n",
        path_prefixes.join(":")
    ));
    for (k, v) in env {
        if !include_secrets && is_secret_env_var(k) {
            continue;
        }
        script.push_str(&format!("export {k}={}\n", sh_quote(v)));
    }
    script.push_str(&format!("rm -f -- {quoted_script}\n"));
    script.push_str(&format!(
        "cd {} || exit 1\n",
        sh_quote(&working_dir.to_string_lossy())
    ));
    let mut cmd_line = sh_quote(exe);
    for a in args {
        cmd_line.push(' ');
        cmd_line.push_str(&sh_quote(a));
    }
    script.push_str(&format!("{cmd_line}\nexec \"${{SHELL:-sh}}\"\n"));
    script.into_bytes()
}

#[cfg(unix)]
fn write_private_file(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("no se pudo crear '{}': {e}", parent.display()))?;
    }
    let mut file = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(0o700)
        .open(path)
        .map_err(|e| format!("no se pudo crear script temporal '{}': {e}", path.display()))?;
    file.write_all(bytes).map_err(|e| {
        format!(
            "no se pudo escribir script temporal '{}': {e}",
            path.display()
        )
    })?;
    file.sync_all()
        .map_err(|e| format!("no se pudo sincronizar '{}': {e}", path.display()))
}

#[cfg(any(target_os = "macos", test))]
fn applescript_quote(value: &str) -> String {
    let escaped = value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\r', "\\r")
        .replace('\n', "\\n");
    format!("\"{escaped}\"")
}

#[cfg(unix)]
fn spawn_terminal_script(
    runtime_dir: &Path,
    agent_id: &str,
    display_name: &str,
    exe: &str,
    working_dir: &Path,
    env: &[(String, String)],
    args: &[String],
) -> Result<(), String> {
    let script_path = runtime_dir.join(format!(
        "launch-{agent_id}-{}.sh",
        &Uuid::new_v4().simple().to_string()[..8]
    ));
    // En macOS (`osascript`) y Linux (terminales D-Bus como gnome-terminal, xfce4-terminal o konsole)
    // el hijo no hereda `Command::env`, así que las variables se exportan dentro del script creado
    // con modo 0700 que se elimina antes de ejecutar `cd`.
    let include_secrets = true;
    let bytes =
        build_unix_launch_script(&script_path, exe, working_dir, env, args, include_secrets);
    write_private_file(&script_path, &bytes)?;

    let script_str = script_path.to_string_lossy().into_owned();

    #[cfg(target_os = "macos")]
    {
        let shell_cmd = format!("sh {}", sh_quote(&script_str));
        let osa = format!(
            "tell application \"Terminal\"\nactivate\ndo script {}\nend tell",
            applescript_quote(&shell_cmd)
        );
        let output = Command::new("osascript")
            .args(["-e", &osa])
            .output()
            .map_err(|e| {
                let _ = std::fs::remove_file(&script_path);
                format!("no se pudo abrir Terminal.app para {display_name}: {e}")
            })?;
        if !output.status.success() {
            let _ = std::fs::remove_file(&script_path);
            let stderr = String::from_utf8_lossy(&output.stderr);
            let trimmed = stderr.trim();
            if trimmed.contains("-1743") {
                return Err(format!(
                    "Terminal.app requiere permiso de Automatización en Ajustes del Sistema > Privacidad y seguridad > Automatización para abrir {display_name}"
                ));
            }
            return Err(if trimmed.is_empty() {
                format!("Terminal.app rechazó abrir {display_name}")
            } else {
                format!("Terminal.app rechazó abrir {display_name}: {trimmed}")
            });
        }
        Ok(())
    }

    #[cfg(not(target_os = "macos"))]
    {
        const TERMINALS: &[(&str, &[&str])] = &[
            ("gnome-terminal", &["--"]),
            ("ptyxis", &["--"]),
            ("kgx", &["--"]),
            ("xfce4-terminal", &["--disable-server", "-x"]),
            ("konsole", &["-e"]),
            ("kitty", &[]),
            ("alacritty", &["-e"]),
            ("foot", &[]),
            ("wezterm", &["start", "--"]),
            ("ghostty", &["-e"]),
            ("xterm", &["-e"]),
            ("x-terminal-emulator", &["-e"]),
        ];
        let mut last_err: Option<String> = None;
        for (term, flags) in TERMINALS {
            if find_in_path(term).is_some() {
                let mut cmd = Command::new(term);
                cmd.args(*flags).arg(&script_str);
                match cmd.spawn() {
                    Ok(mut child) => {
                        std::thread::spawn(move || {
                            let _ = child.wait();
                        });
                        return Ok(());
                    }
                    Err(e) => {
                        last_err =
                            Some(format!("no se pudo abrir {term} para {display_name}: {e}"));
                    }
                }
            }
        }
        let _ = std::fs::remove_file(&script_path);
        Err(last_err.unwrap_or_else(|| {
            format!("no se encontró un emulador de terminal para lanzar {display_name}")
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_launch_plan_configures_claude_and_hermes_correctly() {
        let claude = build_launch_plan(&LaunchAgentRequest {
            agent_id: "claude".into(),
            host: "0.0.0.0".into(),
            port: 8080,
            model: Some("swift-qwen4".into()),
            max_context: Some(131072),
            api_key: None,
            working_dir: None,
        })
        .expect("plan claude");
        assert_eq!(claude.endpoint, "http://127.0.0.1:8080");
        assert!(claude
            .env
            .iter()
            .any(|(k, v)| k == "ANTHROPIC_BASE_URL" && v == "http://127.0.0.1:8080"));
        assert!(claude
            .env
            .iter()
            .any(|(k, v)| k == "CLAUDE_CODE_MAX_CONTEXT_TOKENS" && v == "131072"));

        let hermes = build_launch_plan(&LaunchAgentRequest {
            agent_id: "hermes".into(),
            host: "127.0.0.1".into(),
            port: 8080,
            model: Some("muse-glimmer-1.5-30b-nvfp4".into()),
            max_context: None,
            api_key: Some("secret".into()),
            working_dir: None,
        })
        .expect("plan hermes");
        assert_eq!(hermes.endpoint, "http://127.0.0.1:8080/v1");
        assert_eq!(
            hermes.args,
            vec!["-m", "muse-glimmer-1.5-30b-nvfp4", "--provider", "lmstudio"]
        );
    }

    #[test]
    fn format_preview_masks_api_keys_and_tokens() {
        let preview = format_preview(
            "claude.exe",
            &[
                ("ANTHROPIC_BASE_URL".into(), "http://127.0.0.1:8080".into()),
                ("ANTHROPIC_AUTH_TOKEN".into(), "super-secret".into()),
            ],
            &[],
        );
        assert!(preview.contains("ANTHROPIC_AUTH_TOKEN=***"));
        assert!(!preview.contains("super-secret"));
    }

    #[test]
    fn applescript_quote_escapes_backslashes_and_quotes() {
        assert_eq!(
            applescript_quote(r#"sh '/tmp/a "b"\c.sh'"#),
            r#""sh '/tmp/a \"b\"\\c.sh'""#
        );
    }

    #[test]
    fn unix_launch_script_omits_secrets_on_linux_and_quotes_safely() {
        let env = vec![
            ("OPENAI_BASE_URL".into(), "http://127.0.0.1:8080/v1".into()),
            ("OPENAI_API_KEY".into(), "secret'val".into()),
        ];
        let linux_bytes = build_unix_launch_script(
            Path::new("/tmp/launch-a.sh"),
            "/opt/my app/bin",
            Path::new("/home/john doe"),
            &env,
            &["-m".into(), "model'1".into()],
            false,
        );
        let linux_text = String::from_utf8(linux_bytes).expect("utf8");
        assert!(linux_text.contains("export OPENAI_BASE_URL='http://127.0.0.1:8080/v1'"));
        assert!(!linux_text.contains("OPENAI_API_KEY"));
        assert!(!linux_text.contains("secret"));
        assert!(linux_text.contains("cd '/home/john doe' || exit 1"));
        assert!(linux_text.contains("'/opt/my app/bin' '-m' 'model'\\''1'"));

        let mac_bytes = build_unix_launch_script(
            Path::new("/tmp/launch-a.sh"),
            "/opt/homebrew/bin/claude",
            Path::new("/Users/john"),
            &env,
            &[],
            true,
        );
        let mac_text = String::from_utf8(mac_bytes).expect("utf8");
        assert!(mac_text.contains("export OPENAI_API_KEY='secret'\\''val'"));
    }

    #[test]
    fn windows_launch_script_includes_utf8_bom_and_self_cleanup() {
        let path = Path::new(r"C:\tmp\launch-claude-12345678.ps1");
        let bytes = build_windows_launch_script(
            path,
            "Claude Code",
            r"C:\Users\Iván\claude.exe",
            Path::new(r"C:\Proyectos\Basalt"),
            &[("ANTHROPIC_AUTH_TOKEN".into(), "tok".into())],
            &[],
        );
        assert!(bytes.starts_with(&[0xEF, 0xBB, 0xBF]));
        let text = String::from_utf8_lossy(&bytes[3..]);
        assert!(text.contains("Remove-Item -LiteralPath 'C:\\tmp\\launch-claude-12345678.ps1'"));
        assert!(text.contains(r"C:\Users\Iván\claude.exe"));
        assert!(!text.contains("ANTHROPIC_AUTH_TOKEN"));
        assert!(!text.contains("tok"));
    }

    #[test]
    fn agent_config_files_use_conservative_fallback_when_context_is_missing() {
        let runtime = Path::new(r"C:\runtime");

        let claude = build_agent_config_files(
            runtime,
            &LaunchAgentRequest {
                agent_id: "claude".into(),
                host: "127.0.0.1".into(),
                port: 8080,
                model: Some("local-model".into()),
                max_context: None,
                api_key: None,
                working_dir: None,
            },
        )
        .expect("claude ok")
        .expect("claude config");
        let claude_json: serde_json::Value =
            serde_json::from_slice(&claude.files[0].1).expect("json");
        assert!(claude_json["env"]
            .get("CLAUDE_CODE_MAX_CONTEXT_TOKENS")
            .is_none());

        let opencode = build_agent_config_files(
            runtime,
            &LaunchAgentRequest {
                agent_id: "opencode".into(),
                host: "127.0.0.1".into(),
                port: 8080,
                model: Some("local-model".into()),
                max_context: None,
                api_key: None,
                working_dir: None,
            },
        )
        .expect("opencode ok")
        .expect("opencode config");
        let opencode_json: serde_json::Value =
            serde_json::from_slice(&opencode.files[0].1).expect("json");
        assert_eq!(
            opencode_json["provider"]["basalt"]["models"]["local-model"]["limit"]["context"],
            32_768
        );
        assert_eq!(
            opencode_json["provider"]["basalt"]["models"]["local-model"]["limit"]["output"],
            16_384
        );

        let pi = build_agent_config_files(
            runtime,
            &LaunchAgentRequest {
                agent_id: "pi".into(),
                host: "127.0.0.1".into(),
                port: 8080,
                model: Some("local-model".into()),
                max_context: None,
                api_key: None,
                working_dir: None,
            },
        )
        .expect("pi ok")
        .expect("pi config");
        let pi_json: serde_json::Value = serde_json::from_slice(&pi.files[0].1).expect("json");
        assert_eq!(
            pi_json["providers"]["basalt"]["models"][0]["contextWindow"],
            32_768
        );
        assert_eq!(
            pi_json["providers"]["basalt"]["models"][0]["maxTokens"],
            16_384
        );
    }

    #[test]
    fn agent_config_files_use_expected_schemas_without_secrets() {
        let runtime = Path::new(r"C:\runtime");
        let secret = "super-secret-basalt-key";

        let claude = build_agent_config_files(
            runtime,
            &LaunchAgentRequest {
                agent_id: "claude".into(),
                host: "0.0.0.0".into(),
                port: 8080,
                model: Some("muse-glimmer".into()),
                max_context: Some(131_072),
                api_key: Some(secret.into()),
                working_dir: None,
            },
        )
        .expect("claude ok")
        .expect("claude config");
        let claude_text = String::from_utf8(claude.files[0].1.clone()).expect("utf8");
        let claude_json: serde_json::Value = serde_json::from_str(&claude_text).expect("json");
        assert!(!claude_text.contains(secret));
        assert_eq!(
            claude_json["env"]["ANTHROPIC_BASE_URL"],
            "http://127.0.0.1:8080"
        );
        assert_eq!(claude_json["env"]["ANTHROPIC_MODEL"], "muse-glimmer");
        assert_eq!(
            claude_json["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"],
            "131072"
        );
        assert_eq!(claude_json["model"], "muse-glimmer");
        assert_eq!(claude.extra_args[0], "--settings");

        let opencode = build_agent_config_files(
            runtime,
            &LaunchAgentRequest {
                agent_id: "opencode".into(),
                host: "127.0.0.1".into(),
                port: 8080,
                model: Some("swift-qwen4".into()),
                max_context: Some(65_536),
                api_key: Some(secret.into()),
                working_dir: None,
            },
        )
        .expect("opencode ok")
        .expect("opencode config");
        let opencode_text = String::from_utf8(opencode.files[0].1.clone()).expect("utf8");
        let opencode_json: serde_json::Value = serde_json::from_str(&opencode_text).expect("json");
        assert!(!opencode_text.contains(secret));
        assert_eq!(opencode_json["model"], "basalt/swift-qwen4");
        assert_eq!(
            opencode_json["provider"]["basalt"]["options"]["baseURL"],
            "http://127.0.0.1:8080/v1"
        );
        assert_eq!(
            opencode_json["provider"]["basalt"]["options"]["apiKey"],
            "{env:OPENAI_API_KEY}"
        );
        assert_eq!(
            opencode_json["provider"]["basalt"]["models"]["swift-qwen4"]["limit"]["context"],
            65_536
        );
        assert_eq!(opencode.extra_env[0].0, "OPENCODE_CONFIG");

        let pi = build_agent_config_files(
            runtime,
            &LaunchAgentRequest {
                agent_id: "pi".into(),
                host: "127.0.0.1".into(),
                port: 9090,
                model: Some("muse-glimmer".into()),
                max_context: Some(8_192),
                api_key: Some(secret.into()),
                working_dir: None,
            },
        )
        .expect("pi ok")
        .expect("pi config");
        let pi_text = String::from_utf8(pi.files[0].1.clone()).expect("utf8");
        let pi_json: serde_json::Value = serde_json::from_str(&pi_text).expect("json");
        assert!(!pi_text.contains(secret));
        assert_eq!(
            pi_json["providers"]["basalt"]["baseUrl"],
            "http://127.0.0.1:9090/v1"
        );
        assert_eq!(pi_json["providers"]["basalt"]["apiKey"], "OPENAI_API_KEY");
        assert_eq!(
            pi_json["providers"]["basalt"]["models"][0]["contextWindow"],
            8_192
        );
        assert_eq!(
            pi_json["providers"]["basalt"]["models"][0]["maxTokens"],
            8_192
        );
        assert_eq!(pi.extra_args[0], "--agent-dir");
        assert_eq!(pi.extra_args[2], "--provider");
        assert_eq!(pi.extra_args[3], "basalt");
        assert_eq!(pi.extra_args[4], "--model");
        assert_eq!(pi.extra_args[5], "muse-glimmer");

        let qwen = build_launch_plan(&LaunchAgentRequest {
            agent_id: "qwen".into(),
            host: "127.0.0.1".into(),
            port: 8080,
            model: Some("swift-qwen4".into()),
            max_context: None,
            api_key: Some(secret.into()),
            working_dir: None,
        })
        .expect("qwen plan");
        assert_eq!(
            qwen.args,
            vec![
                "--openai-base-url",
                "http://127.0.0.1:8080/v1",
                "-m",
                "swift-qwen4",
                "--auth-type",
                "openai"
            ]
        );
    }
}
