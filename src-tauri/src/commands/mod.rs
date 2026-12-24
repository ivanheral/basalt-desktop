use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use crate::agent_tools::{
    self, AgentEnvironmentInfo, ExecuteChatToolRequest, ExecuteChatToolResult,
};
use crate::agents_manager::{self, DetectedAgent, LaunchAgentRequest, LaunchAgentResult};
use crate::chat_manager::{ChatManager, ChatMetrics, ChatStreamRequest};
use crate::config_manager::{
    delete_local_model_file, detect_environment as detect_env_impl, write_atomic, ConfigManager,
};
use crate::healthcheck;
use crate::hf_manager::{self, HfBasaltFile, HfDownloadProgress, HfManager, HfRepoSummary};
use crate::models::{
    AppSettings, DesktopUpdateInfo, DetectedEnvironment, DoctorReport, HealthStatus,
    LoadedModelsSnapshot, LocalModelEntry, LogEntry, ModelFileInfo, ProbeResult, ProfileRecord,
    ServerSnapshot, ServerStatus, StartServerOptions,
};
use crate::process_manager::{self, HealthUpdate, ProcessManager};
use crate::system_inspector::{self, InstallPrereqResult, SystemInspection, WorkspaceInitResult};
use crate::updater::{self, BasaltUpdateInfo, BasaltUpdateProgress, UpdateBasaltRequest};

/// Estado compartido accesible por los comandos IPC y hooks de ciclo de vida.
#[derive(Clone)]
pub struct AppState {
    pub config: Arc<ConfigManager>,
    pub minimize_to_tray: Arc<AtomicBool>,
}

/// Metadatos básicos de la aplicación expuestos al frontend.
#[derive(Debug, Serialize)]
pub struct AppInfo {
    pub name: &'static str,
    pub version: &'static str,
    pub os: &'static str,
    pub arch: &'static str,
}

#[tauri::command]
pub fn get_app_info() -> AppInfo {
    AppInfo {
        name: "Basalt Desktop",
        version: env!("CARGO_PKG_VERSION"),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let settings = state.config.load_settings()?;
    state
        .minimize_to_tray
        .store(settings.minimize_to_tray, Ordering::Relaxed);
    Ok(settings)
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> Result<(), String> {
    state.config.save_settings(&settings)?;
    state
        .minimize_to_tray
        .store(settings.minimize_to_tray, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub fn set_minimize_to_tray(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    state.minimize_to_tray.store(enabled, Ordering::Relaxed);
    let mut settings = state.config.load_settings()?;
    settings.minimize_to_tray = enabled;
    state.config.save_settings(&settings)
}

#[tauri::command]
pub fn detect_environment(state: State<'_, AppState>) -> Result<DetectedEnvironment, String> {
    let current = state.config.load_settings().unwrap_or_default();
    Ok(detect_env_impl(&current))
}

#[tauri::command]
pub fn list_models(
    state: State<'_, AppState>,
    dir: Option<String>,
    dirs: Option<Vec<String>>,
) -> Result<Vec<ModelFileInfo>, String> {
    let mut all_dirs = Vec::new();
    if let Some(d) = dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        all_dirs.push(PathBuf::from(d));
    }
    if let Some(extra) = dirs {
        for d in extra {
            let trimmed = d.trim();
            if !trimmed.is_empty() {
                all_dirs.push(PathBuf::from(trimmed));
            }
        }
    }
    state.config.list_models_in_dirs(&all_dirs)
}

#[tauri::command]
pub fn list_local_model_entries(
    state: State<'_, AppState>,
    dirs: Vec<String>,
) -> Result<Vec<LocalModelEntry>, String> {
    let mut all_dirs: Vec<PathBuf> = dirs
        .into_iter()
        .map(|d| d.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .collect();
    if let Ok(settings) = state.config.load_settings() {
        let configured = settings.models_dir.trim();
        if !configured.is_empty() {
            all_dirs.push(PathBuf::from(configured));
        }
    }
    state.config.list_local_model_entries_in_dirs(&all_dirs)
}

#[tauri::command]
pub async fn delete_local_model(
    state: State<'_, AppState>,
    hf: State<'_, HfManager>,
    path: String,
    #[allow(unused_variables)] allowed_dirs: Option<Vec<String>>,
) -> Result<(), String> {
    let target = PathBuf::from(path.trim());
    // La frontera de contención se calcula exclusivamente en el backend (no se confía en `allowed_dirs` de IPC).
    let settings = state.config.load_settings().unwrap_or_default();
    let mut dirs: Vec<PathBuf> = detect_env_impl(&settings)
        .models_dirs
        .into_iter()
        .map(PathBuf::from)
        .collect();
    let configured = settings.models_dir.trim();
    if !configured.is_empty() {
        dirs.push(PathBuf::from(configured));
    }
    let install_root = settings.install_root.trim();
    if !install_root.is_empty() {
        dirs.push(PathBuf::from(install_root).join("models"));
    }
    dirs.extend(hf.known_download_dirs().await);

    let canon_target = crate::config_manager::validate_local_model_target(&target, &dirs)?;
    hf.cancel_matching_path(&canon_target).await;
    tokio::task::spawn_blocking(move || delete_local_model_file(&canon_target, &dirs))
        .await
        .map_err(|e| format!("error al eliminar el archivo: {e}"))?
}

#[tauri::command]
pub fn get_runtime_config_path(state: State<'_, AppState>) -> String {
    state
        .config
        .runtime_config_path()
        .to_string_lossy()
        .into_owned()
}

#[tauri::command]
pub fn read_config_file(state: State<'_, AppState>, path: String) -> Result<Value, String> {
    state.config.read_config_file(&PathBuf::from(path.trim()))
}

#[tauri::command]
pub fn write_config_file(
    state: State<'_, AppState>,
    path: String,
    config: Value,
) -> Result<(), String> {
    state
        .config
        .write_config_file(&PathBuf::from(path.trim()), &config)
}

#[tauri::command]
pub fn list_profiles(state: State<'_, AppState>) -> Result<Vec<ProfileRecord>, String> {
    state.config.list_profiles()
}

#[tauri::command]
pub fn save_profile(
    state: State<'_, AppState>,
    profile: ProfileRecord,
) -> Result<ProfileRecord, String> {
    state.config.save_profile(profile)
}

#[tauri::command]
pub fn duplicate_profile(
    state: State<'_, AppState>,
    source_id: String,
    new_name: Option<String>,
) -> Result<ProfileRecord, String> {
    state.config.duplicate_profile(&source_id, new_name)
}

#[tauri::command]
pub fn rename_profile(
    state: State<'_, AppState>,
    id: String,
    new_name: String,
) -> Result<ProfileRecord, String> {
    state.config.rename_profile(&id, &new_name)
}

#[tauri::command]
pub fn delete_profile(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.config.delete_profile(&id)
}

#[tauri::command]
pub fn import_profile(state: State<'_, AppState>, path: String) -> Result<ProfileRecord, String> {
    state
        .config
        .import_profile_from_file(&PathBuf::from(path.trim()))
}

#[tauri::command]
pub fn export_profile(
    state: State<'_, AppState>,
    profile: ProfileRecord,
    path: String,
) -> Result<(), String> {
    state
        .config
        .export_profile_to_file(&profile, &PathBuf::from(path.trim()))
}

#[tauri::command]
pub async fn start_server(
    app: AppHandle,
    state: State<'_, AppState>,
    pm: State<'_, ProcessManager>,
    options: StartServerOptions,
) -> Result<ServerSnapshot, String> {
    pm.start(&app, &state.config, options).await
}

#[tauri::command]
pub async fn stop_server(
    app: AppHandle,
    pm: State<'_, ProcessManager>,
) -> Result<ServerSnapshot, String> {
    pm.stop(&app).await
}

#[tauri::command]
pub async fn list_loaded_models(
    pm: State<'_, ProcessManager>,
    host: String,
    port: u16,
    api_key: Option<String>,
    include_processes: Option<bool>,
) -> Result<LoadedModelsSnapshot, String> {
    let managed_pid = pm.snapshot().await.pid;
    let should_list_processes = include_processes.unwrap_or(true);
    let timeout = Some(Duration::from_millis(1200));
    let (status_res, metrics_res) = futures_util::join!(
        healthcheck::fetch_v1_status(&host, port, api_key.as_deref(), timeout),
        healthcheck::fetch_metrics_telemetry(&host, port, api_key.as_deref(), timeout),
    );
    let (server_reachable, models, status_tel) = match status_res {
        Ok((list, tel)) => (true, list, tel),
        Err(_) => (false, Vec::new(), None),
    };
    let metrics_tel = metrics_res.ok().flatten();
    let need_fallback = metrics_tel
        .as_ref()
        .is_none_or(|m| healthcheck::gpus_need_fallback(&m.gpus));
    let (fallback_gpus, processes) = futures_util::join!(
        async {
            if need_fallback {
                system_inspector::query_live_gpu_telemetry().await
            } else {
                Vec::new()
            }
        },
        async {
            if should_list_processes {
                tokio::task::spawn_blocking(move || {
                    process_manager::list_basalt_processes(managed_pid)
                })
                .await
                .unwrap_or_default()
            } else {
                Vec::new()
            }
        }
    );
    let telemetry = healthcheck::merge_telemetry(status_tel, metrics_tel, fallback_gpus);
    Ok(LoadedModelsSnapshot {
        server_reachable: server_reachable
            || telemetry.as_ref().is_some_and(|t| t.live_state.is_some()),
        models,
        telemetry,
        processes,
    })
}

#[tauri::command]
pub async fn unload_model(
    host: String,
    port: u16,
    model_id: String,
    api_key: Option<String>,
) -> Result<String, String> {
    healthcheck::unload_model(&host, port, &model_id, api_key.as_deref(), None).await
}

#[tauri::command]
pub async fn stop_basalt_process(
    app: AppHandle,
    pm: State<'_, ProcessManager>,
    pid: u32,
) -> Result<bool, String> {
    pm.stop_process_by_pid(&app, pid).await
}

#[tauri::command]
pub async fn stop_all_models(
    app: AppHandle,
    pm: State<'_, ProcessManager>,
) -> Result<usize, String> {
    pm.stop_all(&app).await
}

#[tauri::command]
pub async fn restart_server(
    app: AppHandle,
    state: State<'_, AppState>,
    pm: State<'_, ProcessManager>,
    options: StartServerOptions,
) -> Result<ServerSnapshot, String> {
    pm.restart(&app, &state.config, options).await
}

#[tauri::command]
pub async fn get_server_status(pm: State<'_, ProcessManager>) -> Result<ServerSnapshot, String> {
    Ok(pm.snapshot().await)
}

#[tauri::command]
pub async fn get_recent_logs(
    pm: State<'_, ProcessManager>,
    limit: Option<usize>,
) -> Result<Vec<LogEntry>, String> {
    Ok(pm.recent_logs(limit).await)
}

#[tauri::command]
pub async fn clear_logs(pm: State<'_, ProcessManager>) -> Result<(), String> {
    pm.clear_logs().await;
    Ok(())
}

#[tauri::command]
pub async fn export_logs(
    pm: State<'_, ProcessManager>,
    path: String,
    content_override: Option<String>,
) -> Result<(), String> {
    let target = PathBuf::from(path.trim());
    let text = match content_override {
        Some(content) => content,
        None => pm
            .recent_logs(None)
            .await
            .into_iter()
            .map(|e| {
                format!(
                    "[{}] [{}] {}",
                    e.timestamp_ms,
                    format!("{:?}", e.level).to_uppercase(),
                    e.message
                )
            })
            .collect::<Vec<_>>()
            .join("\n"),
    };
    tokio::task::spawn_blocking(move || write_atomic(&target, text.as_bytes()))
        .await
        .map_err(|e| format!("error al exportar logs: {e}"))?
}

#[tauri::command]
pub async fn check_health(
    app: AppHandle,
    pm: State<'_, ProcessManager>,
    host: String,
    port: u16,
) -> Result<HealthStatus, String> {
    let health = healthcheck::check_health(&host, port, Some(Duration::from_millis(1500))).await;

    // Solo sincroniza el snapshot gestionado si coincide con el host/puerto activo.
    if pm.is_running().await {
        let current = pm.snapshot().await;
        let same_host = crate::platform::normalize_connect_host(&current.host)
            == crate::platform::normalize_connect_host(&host);
        if same_host && current.port == port {
            let lazy_ready = health.reachable
                && health.http_status == Some(200)
                && health.loaded == Some(false)
                && health.loading == Some(false);
            let mapped_status = if health.reachable {
                health.status
            } else if current.status == ServerStatus::Starting {
                ServerStatus::Starting
            } else if current.status == ServerStatus::Ready {
                // Evita parpadear Ready -> Loading por un único timeout transitorio.
                ServerStatus::Ready
            } else {
                ServerStatus::Loading
            };
            let percent = health
                .percent
                .or_else(|| health.progress.map(|p| p * 100.0));
            pm.update_from_health(
                &app,
                HealthUpdate {
                    status: mapped_status,
                    load_percent: percent,
                    message: health.message.clone(),
                    model: health.model.clone(),
                    max_context: health.max_context,
                    lazy_ready,
                },
            )
            .await;
        }
    }

    Ok(health)
}

#[tauri::command]
pub async fn run_doctor(
    executable: String,
    config_path: Option<String>,
    models_dir: Option<String>,
    python_path: Option<String>,
    extra_args: Option<Vec<String>>,
) -> Result<DoctorReport, String> {
    process_manager::run_doctor(
        &executable,
        config_path.as_deref(),
        models_dir.as_deref(),
        python_path.as_deref(),
        extra_args.as_deref().unwrap_or(&[]),
    )
    .await
}

#[tauri::command]
pub async fn run_probe(
    probe_executable: Option<String>,
    basalt_executable: Option<String>,
    model_path: Option<String>,
) -> Result<ProbeResult, String> {
    process_manager::run_probe(
        probe_executable.as_deref(),
        basalt_executable.as_deref(),
        model_path.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn list_basalt_flags(executable: String) -> Result<Vec<String>, String> {
    process_manager::list_basalt_flags(&executable).await
}

#[tauri::command]
pub async fn check_config(
    executable: String,
    config_path: String,
    python_path: Option<String>,
) -> Result<Value, String> {
    process_manager::check_config_with_basalt(&executable, &config_path, python_path.as_deref())
        .await
}

#[tauri::command]
pub async fn search_hf_repos(
    hf: State<'_, HfManager>,
    query: String,
    token: Option<String>,
    basalt_only: Option<bool>,
) -> Result<Vec<HfRepoSummary>, String> {
    hf_manager::search_repos(
        hf.client(),
        &query,
        token.as_deref(),
        basalt_only.unwrap_or(false),
    )
    .await
}

#[tauri::command]
pub async fn list_hf_basalt_files(
    hf: State<'_, HfManager>,
    repo_id: String,
    dest_dir: Option<String>,
    token: Option<String>,
) -> Result<Vec<HfBasaltFile>, String> {
    hf_manager::list_basalt_files(hf.client(), &repo_id, dest_dir.as_deref(), token.as_deref())
        .await
}

#[tauri::command]
pub async fn download_hf_model(
    app: AppHandle,
    hf: State<'_, HfManager>,
    repo_id: String,
    file_path: String,
    dest_dir: String,
    token: Option<String>,
    expected_sha256: Option<String>,
) -> Result<HfDownloadProgress, String> {
    hf.download_file(app, repo_id, file_path, dest_dir, token, expected_sha256)
        .await
}

#[tauri::command]
pub async fn cancel_hf_download(
    hf: State<'_, HfManager>,
    download_id: String,
) -> Result<bool, String> {
    Ok(hf.cancel(&download_id).await)
}

#[tauri::command]
pub fn detect_agents() -> Vec<DetectedAgent> {
    agents_manager::detect_installed_agents()
}

#[tauri::command]
pub fn get_agent_config_preview(
    state: State<'_, AppState>,
    request: LaunchAgentRequest,
) -> Result<LaunchAgentResult, String> {
    let runtime_dir = state.config.base_dir().join("runtime");
    agents_manager::preview_agent_launch(&runtime_dir, &request)
}

#[tauri::command]
pub fn launch_agent(
    state: State<'_, AppState>,
    request: LaunchAgentRequest,
) -> Result<LaunchAgentResult, String> {
    let runtime_dir = state.config.base_dir().join("runtime");
    agents_manager::launch_agent_in_terminal(&runtime_dir, &request)
}

#[tauri::command]
pub async fn inspect_system(
    target_path: Option<String>,
    basalt_executable: Option<String>,
    python_path: Option<String>,
) -> Result<SystemInspection, String> {
    Ok(system_inspector::inspect_system(
        target_path.as_deref(),
        basalt_executable.as_deref(),
        python_path.as_deref(),
    )
    .await)
}

#[tauri::command]
pub fn prepare_install_workspace(install_root: String) -> Result<WorkspaceInitResult, String> {
    system_inspector::prepare_install_workspace(&install_root)
}

#[tauri::command]
pub async fn install_prerequisite(
    app: AppHandle,
    id: String,
    python_path: Option<String>,
) -> Result<InstallPrereqResult, String> {
    system_inspector::install_prerequisite(&app, &id, python_path.as_deref()).await
}

#[tauri::command]
pub fn cancel_prerequisite_install() -> bool {
    system_inspector::cancel_prerequisite_install()
}

#[tauri::command]
pub async fn chat_stream(
    app: AppHandle,
    chat: State<'_, ChatManager>,
    request: ChatStreamRequest,
) -> Result<ChatMetrics, String> {
    chat.stream_chat(app, request).await
}

#[tauri::command]
pub async fn cancel_chat_stream(
    chat: State<'_, ChatManager>,
    request_id: String,
) -> Result<bool, String> {
    Ok(chat.cancel(&request_id).await)
}

#[tauri::command]
pub async fn execute_chat_tool(request: ExecuteChatToolRequest) -> ExecuteChatToolResult {
    agent_tools::execute_chat_tool(request).await
}

#[tauri::command]
pub fn get_agent_environment() -> AgentEnvironmentInfo {
    agent_tools::get_agent_environment()
}

#[tauri::command]
pub async fn check_basalt_update(executable: String) -> Result<BasaltUpdateInfo, String> {
    updater::check_basalt_update(&executable).await
}

#[tauri::command]
pub async fn check_desktop_update() -> Result<DesktopUpdateInfo, String> {
    updater::check_desktop_update().await
}

#[tauri::command]
pub async fn update_basalt_engine(
    app: AppHandle,
    state: State<'_, AppState>,
    pm: State<'_, ProcessManager>,
    request: UpdateBasaltRequest,
) -> Result<BasaltUpdateProgress, String> {
    updater::update_basalt_engine(&app, &state.config, &pm, request).await
}

#[tauri::command]
pub async fn sync_python_env(project_dir: String) -> Result<(), String> {
    let dir = PathBuf::from(project_dir.trim());
    if project_dir.trim().is_empty() || !dir.is_dir() {
        return Err(format!("la carpeta '{}' no existe", dir.display()));
    }
    if !dir.join("uv.lock").is_file()
        || !(dir.join("pyproject.toml").is_file() || dir.join("CMakeLists.txt").is_file())
    {
        return Err(
            "la carpeta indicada no parece un proyecto Basalt válido con uv.lock".to_string(),
        );
    }
    updater::run_uv_sync(&dir).await
}

#[tauri::command]
pub async fn set_app_language(
    app: AppHandle,
    state: State<'_, AppState>,
    pm: State<'_, ProcessManager>,
    language: String,
) -> Result<(), String> {
    let mut settings = state.config.load_settings()?;
    settings.language = language.trim().to_string();
    state.config.save_settings(&settings)?;
    let status = pm.snapshot().await.status;
    crate::tray::set_tray_language(&app, &settings.language, status);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_contains_package_version() {
        let info = get_app_info();
        assert_eq!(info.name, "Basalt Desktop");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
    }
}
