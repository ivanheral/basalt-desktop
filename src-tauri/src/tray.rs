use std::sync::{OnceLock, RwLock};

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::models::ServerStatus;
use crate::process_manager::ProcessManager;

pub const TRAY_ID: &str = "basalt-desktop-tray";
const MENU_SHOW: &str = "tray_show";
const MENU_STOP: &str = "tray_stop_server";
const MENU_QUIT: &str = "tray_quit";

struct TrayLabels {
    show: &'static str,
    stop: &'static str,
    quit: &'static str,
    stopped: &'static str,
    starting: &'static str,
    loading: &'static str,
    ready: &'static str,
    error: &'static str,
}

fn current_lang_cell() -> &'static RwLock<String> {
    static LANG: OnceLock<RwLock<String>> = OnceLock::new();
    LANG.get_or_init(|| RwLock::new("es".to_string()))
}

fn normalize_lang(raw: &str) -> &'static str {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.starts_with("en") {
        "en"
    } else if lower.starts_with("fr") {
        "fr"
    } else if lower.starts_with("de") {
        "de"
    } else if lower.starts_with("pt") {
        "pt"
    } else if lower.starts_with("ja") {
        "ja"
    } else if lower.starts_with("zh") {
        "zh"
    } else {
        "es"
    }
}

fn labels_for(lang: &str) -> TrayLabels {
    match normalize_lang(lang) {
        "en" => TrayLabels {
            show: "Show Basalt Desktop",
            stop: "Stop server",
            quit: "Quit",
            stopped: "Stopped",
            starting: "Starting",
            loading: "Loading weights",
            ready: "Ready",
            error: "Error",
        },
        "fr" => TrayLabels {
            show: "Afficher Basalt Desktop",
            stop: "Arrêter le serveur",
            quit: "Quitter",
            stopped: "Arrêté",
            starting: "Démarrage",
            loading: "Chargement des poids",
            ready: "Prêt",
            error: "Erreur",
        },
        "de" => TrayLabels {
            show: "Basalt Desktop anzeigen",
            stop: "Server stoppen",
            quit: "Beenden",
            stopped: "Gestoppt",
            starting: "Wird gestartet",
            loading: "Gewichte werden geladen",
            ready: "Bereit",
            error: "Fehler",
        },
        "pt" => TrayLabels {
            show: "Mostrar Basalt Desktop",
            stop: "Parar servidor",
            quit: "Sair",
            stopped: "Parado",
            starting: "Iniciando",
            loading: "Carregando pesos",
            ready: "Pronto",
            error: "Erro",
        },
        "ja" => TrayLabels {
            show: "Basalt Desktop を表示",
            stop: "サーバーを停止",
            quit: "終了",
            stopped: "停止中",
            starting: "起動中",
            loading: "重みを読み込み中",
            ready: "準備完了",
            error: "エラー",
        },
        "zh" => TrayLabels {
            show: "显示 Basalt Desktop",
            stop: "停止服务器",
            quit: "退出",
            stopped: "已停止",
            starting: "正在启动",
            loading: "正在加载权重",
            ready: "就绪",
            error: "错误",
        },
        _ => TrayLabels {
            show: "Mostrar Basalt Desktop",
            stop: "Detener servidor",
            quit: "Salir",
            stopped: "Detenido",
            starting: "Iniciando",
            loading: "Cargando pesos",
            ready: "Listo",
            error: "Error",
        },
    }
}

fn status_label(labels: &TrayLabels, status: ServerStatus) -> &'static str {
    match status {
        ServerStatus::Stopped => labels.stopped,
        ServerStatus::Starting => labels.starting,
        ServerStatus::Loading => labels.loading,
        ServerStatus::Ready => labels.ready,
        ServerStatus::Error => labels.error,
    }
}

fn build_menu(app: &AppHandle, labels: &TrayLabels) -> Result<Menu<tauri::Wry>, tauri::Error> {
    let show_item = MenuItem::with_id(app, MENU_SHOW, labels.show, true, None::<&str>)?;
    let stop_item = MenuItem::with_id(app, MENU_STOP, labels.stop, true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, labels.quit, true, None::<&str>)?;
    Menu::with_items(app, &[&show_item, &stop_item, &sep, &quit_item])
}

fn current_lang() -> String {
    current_lang_cell()
        .read()
        .map(|g| g.clone())
        .unwrap_or_else(|_| "es".to_string())
}

/// Inicializa el icono y menú contextual de la bandeja del sistema en el idioma configurado.
pub fn setup_tray(app: &AppHandle) -> Result<(), tauri::Error> {
    let labels = labels_for(&current_lang());
    let menu = build_menu(app, &labels)?;

    let icon = match app.default_window_icon() {
        Some(icon) => icon.clone(),
        None => Image::from_bytes(include_bytes!("../icons/32x32.png"))?,
    };

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip(format!("Basalt Desktop — {}", labels.stopped))
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "linux"))
        .on_menu_event(|app, event| match event.id.as_ref() {
            MENU_SHOW => show_main_window(app),
            MENU_STOP => {
                let app_clone = app.clone();
                let pm = app.state::<ProcessManager>().inner().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = pm.stop_all(&app_clone).await;
                });
            }
            MENU_QUIT => {
                let pm = app.state::<ProcessManager>().inner().clone();
                pm.stop_all_blocking();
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

/// Actualiza el idioma activo de la bandeja del sistema (menú y tooltip).
pub fn set_tray_language(app: &AppHandle, lang: &str, status: ServerStatus) {
    let normalized = normalize_lang(lang);
    if let Ok(mut guard) = current_lang_cell().write() {
        *guard = normalized.to_string();
    }
    let labels = labels_for(normalized);
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = build_menu(app, &labels) {
            let _ = tray.set_menu(Some(menu));
        }
        let _ = tray.set_tooltip(Some(format!(
            "Basalt Desktop — {}",
            status_label(&labels, status)
        )));
    }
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
    let labels = labels_for(&current_lang());
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(format!(
            "Basalt Desktop — {}",
            status_label(&labels, status)
        )));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tray_labels_cover_all_supported_languages() {
        assert_eq!(labels_for("en-US").quit, "Quit");
        assert_eq!(labels_for("fr-FR").quit, "Quitter");
        assert_eq!(labels_for("de").quit, "Beenden");
        assert_eq!(labels_for("pt-BR").quit, "Sair");
        assert_eq!(labels_for("ja-JP").quit, "終了");
        assert_eq!(labels_for("zh-CN").quit, "退出");
        assert_eq!(labels_for("es-ES").quit, "Salir");
        assert_eq!(labels_for("unknown").quit, "Salir");
    }
}
