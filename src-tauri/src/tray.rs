use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::models::ServerStatus;
use crate::process_manager::ProcessManager;

pub const TRAY_ID: &str = "basalt-gui-tray";
const MENU_SHOW: &str = "tray_show";
const MENU_STOP: &str = "tray_stop_server";
const MENU_QUIT: &str = "tray_quit";

/// Inicializa el icono y menú contextual de la bandeja del sistema.
pub fn setup_tray(app: &AppHandle) -> Result<(), tauri::Error> {
    let show_item = MenuItem::with_id(app, MENU_SHOW, "Mostrar Basalt GUI", true, None::<&str>)?;
    let stop_item = MenuItem::with_id(app, MENU_STOP, "Detener servidor", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "Salir", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&show_item, &stop_item, &sep, &quit_item])?;

    let icon = match app.default_window_icon() {
        Some(icon) => icon.clone(),
        None => Image::from_bytes(include_bytes!("../icons/32x32.png"))?,
    };

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Basalt GUI — Detenido")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            MENU_SHOW => show_main_window(app),
            MENU_STOP => {
                let app_clone = app.clone();
                let pm = app.state::<ProcessManager>().inner().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = pm.stop(&app_clone).await;
                });
            }
            MENU_QUIT => {
                let pm = app.state::<ProcessManager>().inner().clone();
                pm.stop_blocking();
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

/// Muestra y enfoca la ventana principal si estaba oculta o minimizada.
pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Actualiza el tooltip del icono en la bandeja según el estado real de Basalt.
pub fn update_tray_status(app: &AppHandle, status: ServerStatus) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(format!("Basalt GUI — {}", status.label_es())));
    }
}
