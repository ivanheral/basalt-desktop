# Changelog

Todos los cambios notables de **Basalt Desktop** se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y este proyecto usa [Semantic Versioning](https://semver.org/lang/es/).

## [0.2.0] - 2026-12-22

### Añadido

- **Asistente de configuración inicial multi-paso y multiplataforma (`src/features/setup/`):** se abre automáticamente en el primer inicio en Windows, Linux y macOS (y puede reabrirse desde *Entorno y Doctor → Asistente inicial*). Incluye 6 pasos: Bienvenida, Rutas e instalación (creación segura de `models/` y `configs/` + espacio libre en disco), Detector de GPU/hardware (NVIDIA Blackwell, VRAM, RAM), Comprobación de Python y CUDA 13 / `cuBLAS 13` con comandos copiables por SO y acceso a `basalt doctor`, Preferencias/perfil recomendado y Resumen final con acceso rápido a *Modelos HF*.
- **Sección Chat con telemetría en vivo (`src/features/chat/` + `src-tauri/src/chat_manager.rs`):** streaming SSE nativo en Rust (sin CORS, con soporte de `--api-key`, `reasoning_content` colapsable y cancelación inmediata) y métricas de **decode (`tok/s`)**, **prefill (`tok/s`)**, **TTFT (`ms`)**, tokens de prompt/respuesta/caché y duración total (prefiere `timings` exactos del servidor cuando están disponibles).
- **Soporte multi-idioma (7 idiomas) en instaladores, app y bandeja del sistema:** añadidos **Español (`es-ES`), English (`en-US`), Français (`fr-FR`), Deutsch (`de-DE`), Português (`pt-BR`), 日本語 (`ja-JP`) y 简体中文 (`zh-CN`)** en `tauri.conf.json` (WiX `.msi` y NSIS `.exe`), diccionarios tipados en `src/i18n/`, detección automática del idioma del sistema en el primer arranque, selector en cabecera, asistente inicial y *Entorno y Doctor*, y comando IPC `set_app_language` (43 comandos IPC en total) que traduce en vivo el menú y tooltip de la bandeja del sistema (`tray.rs`).
- **Actualizador del motor Basalt (`src-tauri/src/updater.rs`):** nuevos comandos IPC `check_basalt_update` y `update_basalt_engine`. Compara `basalt --version` con la última release oficial de `jesdga95/basalt`, muestra un botón de aviso en la cabecera (**Actualizar vX.Y.Z**) y en *Entorno y Doctor*, descarga y extrae el paquete de la plataforma (`.zip` / `.tar.gz`), realiza backup y rollback automático de `bin/`, protege `models/`, `.venv/`, `configs/` y `basalt_config*.json`, y detiene/reinicia el servidor limpiamente si estaba en ejecución.
- **Inspector de sistema Rust (`src-tauri/src/system_inspector.rs`):** nuevos comandos IPC `inspect_system` y `prepare_install_workspace` con detección real sin elevación ni shell de `nvidia-smi`, Apple Silicon en macOS, Python (verificando que no sea stub de WindowsApps), `nvcc`, `cublas64_13.dll` / `libcublas.so.13`, RAM y espacio en disco.
- **Nuevos campos en `AppSettings`:** `installRoot` y `setupCompleted` (compatibles hacia atrás mediante `#[serde(default)]`).

### Cambiado

- Refactorización de utilidades compartidas: nuevo módulo Rust `platform.rs` (`APP_USER_AGENT`, `build_http_client`, `apply_no_window`, `normalize_connect_host`, `format_host_port`, `compute_percent`, `create_buffered_writer`), extracción de tests inline a `*_tests.rs` (`hf_manager_tests.rs`, `chat_manager_tests.rs`, `system_inspector_tests.rs`, `updater_tests.rs`), helper `PathField` reutilizado en `DiagnosticsView`, `SetupWizardSteps`, `AgentsView` y `HuggingFaceView`, `SamplingTab` declarativo, `resolveActiveServer` y `buildStartOptions`, slices separados `wizardSlice.ts` y `updaterSlice.ts`, carga diferida `React.lazy` por pestaña y por idioma (`src/i18n/locales/*.ts`), y eliminación del comando IPC sin uso `build_cli_preview` (42 comandos IPC en total).
- Instalador Windows NSIS en `tauri.conf.json` actualizado a `installMode: "both"` y `displayLanguageSelector: true` para elegir modo de instalación (usuario actual / sistema), directorio e idioma.

### Corregido

- Decodificación `Transfer-Encoding: chunked` de `/health` en `healthcheck.rs` reescrita sobre bytes (`&[u8]`) para evitar *panics* si un chunk parte un carácter UTF-8 multibyte.
- Scripts de lanzamiento de agentes en `agents_manager.rs` ahora usan nombres únicos, incluyen BOM UTF-8 en Windows (PowerShell 5.1) y se eliminan tras cargar variables de entorno en memoria para no dejar tokens/API keys en disco.
- `runConfigCheck` en `serverSlice.ts` valida ahora sobre `runtimeConfigPath` sin sobrescribir archivos externos abiertos por el usuario.

- Rebranding completo de **Basalt GUI** a **Basalt Desktop** en interfaz, título de ventana, bandeja del sistema (`basalt-desktop-tray`), logotipo (`public/basalt-desktop.svg`), `package.json`, `Cargo.toml` (`basalt-desktop` / `basalt_desktop_lib`), `tauri.conf.json` (`identifier`: `io.github.ivanheral.basalt-desktop`), `User-Agent` HTTP dinámico, `LICENSE`, plantillas de Issues, releases y documentación.
- La autodetección de raíces en `config_manager.rs` excluye ahora tanto `basalt-gui` como `basalt-desktop`.
- **Nota de migración:** al cambiar el `identifier` de Tauri, el directorio de datos local (`app_data_dir`) pasa a usar `io.github.ivanheral.basalt-desktop`. Si tenías ajustes o perfiles previos bajo `io.github.basalt-gui.desktop`, copia su contenido al nuevo directorio.

## [0.1.0] - 2026-12-21

### Añadido

- **Fase 1 — Inicialización y arquitectura:** proyecto Tauri v2 + React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui, estructura modular de frontend/backend y archivos base open-source (`README.md`, `LICENSE` MIT, `CONTRIBUTING.md`, `CHANGELOG.md`, `.gitignore`, `.editorconfig` y plantillas de Issues).
- **Fase 2 — Backend Rust (Core):**
  - `config_manager.rs`: ajustes locales, autodetección de `basalt`, `models/`, `.venv` y `basalt-probe`, lectura/escritura atómica de `basalt_config.json` v2 (con soporte de comentarios `//` y bloqueo de `api-key` en JSON), perfiles por defecto (`Coding 128K`, `Bajo VRAM`, `Multi-GPU`), CRUD e importación/exportación `.json`.
  - `process_manager.rs`: lanzamiento sin shell de `basalt serve`, tokenización segura de flags, streaming de logs sin ANSI con buffer circular, limpieza garantizada del árbol de procesos (Windows Job Object / Unix process group), `basalt doctor --json` (con fallback a texto), `basalt-probe`, `--list-flags` y `config check`.
  - `healthcheck.rs`: cliente HTTP/1.1 ligero para `GET /health` sin dependencia de OpenSSL.
  - `tray.rs`: bandeja del sistema con menú rápido, tooltip reactivo y opción de minimizar a la bandeja.
- **Fase 3 — Frontend completo:** esquema Zod v2 extensible (`.passthrough()`), store Zustand modular por slices con sincronización bidireccional GUI ↔ JSON ↔ CLI, configurador con 5 pestañas + editor JSON con resaltado de sintaxis + vista previa CLI, gestor de perfiles con **★ Favoritos** y binario opcional por perfil, pantalla de entorno/diagnóstico y consola de monitorización en vivo (con detección de servidor externo).
- **Instalador nativo de modelos Hugging Face (`Modelos HF`):** cliente Rust `reqwest` + `rustls-tls` con catálogo curado oficial de Basalt, búsqueda en la API de HF, descarga resumible `.part` por HTTP `Range` con `BufWriter` y token HF opcional en memoria.
- **Lanzador de agentes CLI (`Agentes`):** detección y lanzamiento multiplataforma en terminal segura (scripts `.ps1`/`.sh` y `osascript` escapados) para Claude Code, OpenCode, Hermes Agent, Codex CLI, Pi Agent, Qwen Code, Aider y Goose apuntando a Basalt sin modificar configuraciones globales.
- **Fase 4 — CI/CD e instaladores:** metadatos y bundles en `tauri.conf.json` (`.msi`, `.exe` NSIS, `.AppImage`, `.deb`, `.dmg`), workflows `.github/workflows/ci.yml` y `.github/workflows/release.yml` con `tauri-apps/tauri-action` y `SHA256SUMS.txt`.
