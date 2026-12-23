pub mod agents_manager;
pub mod chat_manager;
pub mod commands;
pub mod config_manager;
pub mod converter;
pub mod healthcheck;
pub mod hf_manager;
pub mod models;
pub mod platform;
pub mod process_manager;
pub mod system_inspector;
pub mod tray;
pub mod updater;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{Manager, RunEvent, WindowEvent};

use crate::chat_manager::ChatManager;
use crate::commands::AppState;
use crate::config_manager::ConfigManager;
use crate::converter::ConvertManager;
use crate::hf_manager::HfManager;
use crate::process_manager::ProcessManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let process_manager = ProcessManager::new();
    let hf_manager = HfManager::new();
    let chat_manager = ChatManager::new();
    let convert_manager = ConvertManager::default();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(process_manager)
        .manage(hf_manager)
        .manage(chat_manager)
        .manage(convert_manager)
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("no se pudo resolver app_data_dir: {e}"))?;
            let config = ConfigManager::new(data_dir)?;
            let _ = config.ensure_default_profiles();
            let settings = config.load_settings().unwrap_or_default();
            let minimize_flag = Arc::new(AtomicBool::new(settings.minimize_to_tray));

            app.manage(AppState {
                config: Arc::new(config),
                minimize_to_tray: minimize_flag,
            });

            if !settings.language.trim().is_empty() {
                tray::set_tray_language(
                    app.handle(),
                    &settings.language,
                    crate::models::ServerStatus::Stopped,
                );
            }
            if let Err(err) = tray::setup_tray(app.handle()) {
                eprintln!("advertencia: no se pudo inicializar la bandeja del sistema: {err}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let minimize = window
                    .app_handle()
                    .try_state::<AppState>()
                    .is_some_and(|s| s.minimize_to_tray.load(Ordering::Relaxed));
                if minimize {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    let pm = window
                        .app_handle()
                        .state::<ProcessManager>()
                        .inner()
                        .clone();
                    pm.stop_all_blocking();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            commands::get_settings,
            commands::save_settings,
            commands::set_minimize_to_tray,
            commands::detect_environment,
            commands::list_models,
            commands::get_runtime_config_path,
            commands::read_config_file,
            commands::write_config_file,
            commands::list_profiles,
            commands::save_profile,
            commands::duplicate_profile,
            commands::rename_profile,
            commands::delete_profile,
            commands::import_profile,
            commands::export_profile,
            commands::start_server,
            commands::stop_server,
            commands::list_loaded_models,
            commands::unload_model,
            commands::stop_basalt_process,
            commands::stop_all_models,
            commands::restart_server,
            commands::get_server_status,
            commands::get_recent_logs,
            commands::clear_logs,
            commands::export_logs,
            commands::check_health,
            commands::run_doctor,
            commands::run_probe,
            commands::list_basalt_flags,
            commands::check_config,
            commands::search_hf_repos,
            commands::list_hf_basalt_files,
            commands::list_hf_repo_files,
            commands::download_hf_model,
            commands::download_hf_source_file,
            commands::cancel_hf_download,
            commands::detect_convert_tool,
            commands::convert_to_basalt,
            commands::cancel_conversion,
            commands::detect_agents,
            commands::launch_agent,
            commands::inspect_system,
            commands::prepare_install_workspace,
            commands::chat_stream,
            commands::cancel_chat_stream,
            commands::check_basalt_update,
            commands::check_desktop_update,
            commands::update_basalt_engine,
            commands::set_app_language,
        ])
        .build(tauri::generate_context!())
        .expect("error al construir la aplicación Basalt Desktop");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(pm) = app_handle.try_state::<ProcessManager>() {
                pm.stop_all_blocking();
            }
        }
    });
}
