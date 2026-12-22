use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config_manager::{find_in_path, home_dir, write_atomic};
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
            env.push(("OPENAI_MODEL".into(), model));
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

    let plan = build_launch_plan(req)?;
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
        if agent_id == "hermes" {
            dirs.push(h.join(".hermes").join("bin"));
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
    }

    for dir in dirs {
        for bin in bins {
            for ext in exts {
                let candidate = dir.join(format!("{bin}{ext}"));
                if candidate.is_file() {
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
            if k.contains("KEY") || k.contains("TOKEN") {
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

#[cfg(any(windows, test))]
fn is_secret_env_var(key: &str) -> bool {
    key.contains("KEY") || key.contains("TOKEN")
}

#[cfg(any(windows, test))]
fn ps_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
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
    .map_err(|e| format!("no se pudo abrir la terminal para {display_name}: {e}"))?;
    Ok(())
}

#[cfg(unix)]
fn sh_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

#[cfg(any(target_os = "macos", test))]
fn applescript_quote(value: &str) -> String {
    let escaped = value.replace('\\', "\\\\").replace('"', "\\\"");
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
    use std::os::unix::fs::PermissionsExt;

    let script_path = runtime_dir.join(format!(
        "launch-{agent_id}-{}.sh",
        &Uuid::new_v4().simple().to_string()[..8]
    ));
    let mut script = String::from("#!/usr/bin/env sh\n");
    for (k, v) in env {
        script.push_str(&format!("export {k}={}\n", sh_quote(v)));
    }
    script.push_str(&format!(
        "cd {} || exit 1\n",
        sh_quote(&working_dir.to_string_lossy())
    ));
    script.push_str(&format!(
        "rm -f -- {}\n",
        sh_quote(&script_path.to_string_lossy())
    ));
    let mut cmd_line = sh_quote(exe);
    for a in args {
        cmd_line.push(' ');
        cmd_line.push_str(&sh_quote(a));
    }
    script.push_str(&format!("{cmd_line}\nexec \"${{SHELL:-sh}}\"\n"));
    write_atomic(&script_path, script.as_bytes())?;
    let perms = std::fs::Permissions::from_mode(0o700);
    let _ = std::fs::set_permissions(&script_path, perms);

    let script_str = script_path.to_string_lossy().into_owned();

    #[cfg(target_os = "macos")]
    {
        let shell_cmd = format!("sh {}", sh_quote(&script_str));
        let osa = format!(
            "tell application \"Terminal\" to do script {}",
            applescript_quote(&shell_cmd)
        );
        Command::new("osascript")
            .args(["-e", &osa])
            .spawn()
            .map_err(|e| format!("no se pudo abrir Terminal.app para {display_name}: {e}"))?;
        Ok(())
    }

    #[cfg(not(target_os = "macos"))]
    {
        for (term, flag) in [
            ("x-terminal-emulator", "-e"),
            ("gnome-terminal", "--"),
            ("konsole", "-e"),
            ("xfce4-terminal", "-e"),
            ("kitty", ""),
            ("alacritty", "-e"),
            ("xterm", "-e"),
        ] {
            if find_in_path(term).is_some() {
                let mut cmd = Command::new(term);
                if !flag.is_empty() {
                    cmd.arg(flag);
                }
                cmd.arg(&script_str);
                cmd.spawn()
                    .map_err(|e| format!("no se pudo abrir {term} para {display_name}: {e}"))?;
                return Ok(());
            }
        }
        Err(format!(
            "no se encontró un emulador de terminal para lanzar {display_name}"
        ))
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
}
