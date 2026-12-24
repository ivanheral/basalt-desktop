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

const LABELS: &[(&str, [&str; 8])] = &[
    (
        "en",
        [
            "Show Basalt Desktop",
            "Stop server",
            "Quit",
            "Stopped",
            "Starting",
            "Loading weights",
            "Ready",
            "Error",
        ],
    ),
    (
        "fr",
        [
            "Afficher Basalt Desktop",
            "Arrêter le serveur",
            "Quitter",
            "Arrêté",
            "Démarrage",
            "Chargement des poids",
            "Prêt",
            "Erreur",
        ],
    ),
    (
        "de",
        [
            "Basalt Desktop anzeigen",
            "Server stoppen",
            "Beenden",
            "Gestoppt",
            "Wird gestartet",
            "Gewichte werden geladen",
            "Bereit",
            "Fehler",
        ],
    ),
    (
        "pt",
        [
            "Mostrar Basalt Desktop",
            "Parar servidor",
            "Sair",
            "Parado",
            "Iniciando",
            "Carregando pesos",
            "Pronto",
            "Erro",
        ],
    ),
    (
        "ja",
        [
            "Basalt Desktop を表示",
            "サーバーを停止",
            "終了",
            "停止中",
            "起動中",
            "重みを読み込み中",
            "準備完了",
            "エラー",
        ],
    ),
    (
        "zh",
        [
            "显示 Basalt Desktop",
            "停止服务器",
            "退出",
            "已停止",
            "正在启动",
            "正在加载权重",
            "就绪",
            "错误",
        ],
    ),
    (
        "es",
        [
            "Mostrar Basalt Desktop",
            "Detener servidor",
            "Salir",
            "Detenido",
            "Iniciando",
            "Cargando pesos",
            "Listo",
            "Error",
        ],
    ),
];

fn current_lang_cell() -> &'static RwLock<String> {
    static LANG: OnceLock<RwLock<String>> = OnceLock::new();
    LANG.get_or_init(|| RwLock::new("es".to_string()))
}

fn normalize_lang(raw: &str) -> &'static str {
    let lower = raw.trim().to_ascii_lowercase();
    LABELS
        .iter()
        .map(|(code, _)| *code)
        .find(|code| lower.starts_with(code))
        .unwrap_or("es")
}

fn labels_for(lang: &str) -> TrayLabels {
    let code = normalize_lang(lang);
    let [show, stop, quit, stopped, starting, loading, ready, error] = LABELS
        .iter()
        .find(|(c, _)| *c == code)
        .or_else(|| LABELS.last())
        .expect("LABELS non-empty")
        .1;
    TrayLabels {
        show,
        stop,
        quit,
        stopped,
        starting,
        loading,
        ready,
        error,
    }
}

fn status_tooltip(labels: &TrayLabels, status: ServerStatus) -> String {
    let state = match status {
        ServerStatus::Stopped => labels.stopped,
        ServerStatus::Starting => labels.starting,
        ServerStatus::Loading => labels.loading,
        ServerStatus::Ready => labels.ready,
        ServerStatus::Error => labels.error,
    };
    format!("Basalt Desktop — {state}")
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
        let _ = tray.set_tooltip(Some(status_tooltip(&labels, status)));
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
        let _ = tray.set_tooltip(Some(status_tooltip(&labels, status)));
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
