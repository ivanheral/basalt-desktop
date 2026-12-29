# Changelog

Todos los cambios notables de **Basalt Desktop** se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y este proyecto usa [Semantic Versioning](https://semver.org/lang/es/).

## [0.7.6] - 2026-12-29

### Corregido

- **Actualizador del motor Basalt en instalaciones con `.git`:** eliminada la restricción introducida en `v0.6.0` que impedía detectar nuevas releases (`update_available = false`) y ejecutar la actualización automática cuando la carpeta de instalación contenía un directorio `.git`. Se mantiene el respaldo y rollback automático de `bin/` y se protege `.git` en `should_skip_user_entry` para que ningún paquete sobrescriba sus metadatos.

## [0.6.1] - 2026-12-24

### Añadido

- **Recuperación OOM para drafting especulativo (`--spec 0`):** el banner de falta de VRAM en **Monitor** detecta si el drafter está activo (CLI `--spec`, `models[0].spec`, `engine.spec` o `verify-window=N` en logs) y añade el botón **«Desactivar drafter (`--spec 0`) y reintentar»**, que fija `models[0].spec = 0`, limpia `engine.spec` y retira `--spec` de CLI antes de reiniciar.

### Cambiado

- **Sección renombrada a `Monitor`:** actualizado `nav.monitor` en los 7 idiomas (`es`/`en`/`de`/`pt`: `Monitor`, `fr`: `Moniteur`, `ja`: `モニター`, `zh`: `监控`), tests y `README.md`.
- **Chat siempre vacío al iniciar:** las sesiones y mensajes pasan a vivir solo en memoria (al abrir o recargar la app siempre empieza vacío, igual que el gráfico `tok/s`). Solo se persisten los parámetros del chat (`basalt-desktop-chat-params-v1`) y se migran/limpian las claves heredadas (`basalt-desktop-chat-v2`/`v1`).

### Corregido

- **Caja de texto del Chat:** alineación vertical exacta con los botones `h-8 w-8` (`block min-h-[32px] min-w-0 py-1.5 leading-5`), auto-ajuste progresivo de altura entre `32px` y `160px` (`overflow-y` dinámico sin scrollbar innecesario), borde de foco `focus-within` en el contenedor y área de mensajes `min-h-[260px] max-h-[calc(100vh-14rem)]` para mantener el input visible en ventanas cortas.

## [0.6.0] - 2026-12-24

### Añadido

- **Chat agéntico y renderizado SVG:** nuevo modo **Agente** con *tool calling* local (`get_system_status`, `list_files`, `read_file`, `search_text`, `write_file`, `run_command`), confirmación explícita del usuario antes de escribir archivos o ejecutar comandos, visualización directa de rutas/resultados y renderizado inline de bloques ` ```svg ` descargables.
- **Drag & drop nativo de imágenes en Chat:** desactivado `dragDropEnabled` en Tauri v2 (`tauri.conf.json`) para habilitar HTML5 drag & drop desde explorador/navegador en Windows, macOS y Linux, con respaldo por extensión de imagen y protección global para evitar navegación accidental a `file:///`.
- **Tooltips en el Configurador:** nuevo componente accesible `InfoTooltip` sin dependencias y diccionario `paramTooltips.ts` documentando los **93 parámetros** de las 5 pestañas (`Modelos`, `Hardware`, `Servidor`, `Muestreo` y `Avanzado`).
- **Guardar y Guardar como… en Configurador:** creación inline de perfiles nuevos desde el propio configurador (aparecen al instante en el menú lateral).
- **Gestión de modelos locales y progreso SHA-256 en vivo:** listado y borrado confirmado de modelos `.basalt` completos e incompletos (`.part`/`.tmp`), hash SHA-256 optimizado en dev (`opt-level = 3`, búfer de 4 MiB) con progreso en tiempo real (`%`, MB/s) y protección frente a falsos `HTTP 416` (`Content-Range` / `X-Linked-Size` / `GET Range: bytes=0-0`).
- **Diagnósticos accionables al arrancar:** detección de modelos sin proyector de visión (`--vision`), arquitecturas no soportadas por el binario, incompatibilidades de `uv.lock` (con nuevo comando seguro `sync_python_env` para ejecutar `uv sync` y reintentar), rutas `.basalt` ausentes y puerto ocupado.
- **Emparejamiento inteligente de `.venv` por `uv.lock`:** `resolve_python_for_executable` normaliza CRLF/LF y selecciona automáticamente el entorno Python compatible entre el árbol propio, hermanos y rutas conocidas; `updater.rs` ejecuta `uv sync` si cambia `uv.lock` y protege checkouts `.git`.
- **Compatibilidad reforzada en macOS y Linux:** rutas adicionales de binarios de agentes (`bun`, `opencode`, `nvm`, Homebrew), scripts Unix `0o700` sin secretos en disco en Linux, soporte XDG `user-dirs.dirs`, `ps` con espacios y `SIGTERM` a grupo `-pgid`, `vm_stat` en macOS, `Info.plist` (`NSAppleEventsUsageDescription`), `unzip` de respaldo y atajos `⌘K` / `⌘,`.

### Cambiado

- **Nuevo diseño minimalista con la paleta oficial de Basalt:** icono oficial hexagonal (`basalt-mark.svg`) y paleta exclusiva de piedra volcánica y núcleo brasa (`#0E1114`, `#222A31`, `#2C353E`, `#3A4550`, `#6B7782`, `#7C8893`, `#8E9AA5`, `#FFC566`, `#F2662B`, `#C9461C`) en `index.css`, componentes base, `ThroughputChart`, `AppShell`, `ChatView`, `MonitorView` y todas las vistas secundarias.
- **Interfaz mucho más ligera y sencilla:**
  - **Configurador** solo en modo formulario (eliminados los modos Dividir / JSON y `JsonHighlightEditor.tsx`).
  - **Perfiles** integrados directamente en la barra lateral (eliminadas la sección dedicada `ProfilesView` y la función de **★ Favoritos**).
  - **Chat** simplificado a solo **Agente** y **Parámetros** en la barra superior; persistencia `localStorage` con truncado de salidas largas y recuperación automática ante errores de cuota.
  - **Modelos** (antes *Modelos HF*) centrado exclusivamente en descarga y gestión local.
  - **Monitor y Entorno**: gráfico `tok/s` únicamente de **área**, solo en memoria (se reinicia al cerrar la app y permanece visible vacío al limpiarlo), **Telemetría en vivo** compacta y **Consola de logs en vivo** minimalista solo con el log.
  - Limpieza en 1 clic sin confirmación en todas las acciones de limpiar/quitar en memoria.
- **Eliminado `zod`:** sustituido por validación TypeScript pura sin dependencias en `basaltConfig.ts`, reduciendo el bundle principal de `~502 kB` a `~464 kB` (eliminando el aviso de chunks `> 500 kB`).

### Eliminado

- Convertidor `tools/convert/convert.py` (`converter.rs` y `ConvertPanel.tsx`).
- Sección dedicada de Perfiles (`ProfilesView.tsx`) y barra de Favoritos.
- Editor JSON / modo dividido (`JsonHighlightEditor.tsx`).
- Sección «Modelos y procesos activos» y barra de filtros/herramientas en la consola de logs.

## [0.5.2] - 2026-12-23

### Cambiado

- **Optimización de memoria y CPU en segundo plano:**
  - Configurado `additionalBrowserArgs` en WebView2 (Windows) manteniendo `msWebOOUI,msPdfOOUI,msSmartScreenProtection`, desactivando `Translate`, `MediaRouter`, `OptimizationHints`, `background-networking`, `component-update`, `default-apps`, `extensions` y `sync`, y limitando el heap de V8 (`--js-flags=--max-old-space-size=192`).
  - Reducido el buffer de logs de `5.000` a `2.000` entradas en Rust (`process_manager.rs`) y `1.500` en UI (`storeTypes.ts`), agrupando ráfagas `basalt://log` cada `150 ms` (`appendLogs`) y limitando el DOM visible de *Monitor y Entorno* a las últimas `500` líneas.
  - Pausado el polling de `/health` y `/v1/status` cuando la ventana está oculta/minimizada (`document.hidden`), e intervalos ajustados (`2 s → 2,5 s` activo / `6 s → 8 s` parado).
  - `useChatStore` deja de persistir imágenes base64 en `localStorage` y reduce los topes a `40` mensajes / `15` conversaciones.

## [0.5.1] - 2026-12-23

### Añadido

- **Detección dinámica de arquitecturas de `convert.py`:** `inspect_convert_tool` lee `tools/convert/arch/*.py` y `tools/convert/checkpoint_*.py` del binario instalado para mostrar qué formatos soporta realmente.
- **Aviso previo para GGUF no soportados (ej. `gemma4`):** `list_hf_repo_files` obtiene `gguf.architecture` y el repo base (`base_model:<owner>/<repo>`) desde la API de Hugging Face, advirtiendo antes de descargar y ofreciendo un botón de 1 clic para inspeccionar el checkpoint oficial `safetensors`.
- **Flag `--mlp-nvfp4` en modo `checkpoint`** y sugerencia reactiva ante errores `missing blk.0.ffn_gate_exps.weight` en los logs de `convert.py`.
- **`ConvertPanel` traducido a los 7 idiomas** (`es`, `en`, `fr`, `de`, `pt`, `ja`, `zh`) y capturas actualizadas.

## [0.5.0] - 2026-12-23

### Añadido

- **Búsqueda universal en Hugging Face y convertidor a `.basalt` (`tools/convert/convert.py`):**
  - El buscador de *Modelos HF* busca ahora **cualquier** modelo (con filtro opcional `.basalt` desactivado por defecto) e inspecciona archivos `.basalt`, `.gguf` y checkpoints `safetensors` (`list_hf_repo_files`).
  - Nuevo módulo Rust `converter.rs` y panel `ConvertPanel.tsx` (`detect_convert_tool`, `convert_to_basalt`, `cancel_conversion`, `download_hf_source_file` — **51 comandos IPC** en total) que descargan fuentes (selector de cuantización `.gguf` + `mmproj` y shards, o checkpoint completo) y ejecutan `tools/convert/convert.py` del propio Basalt con salida en vivo y cancelación.
- **Pre-validación `.basalt` antes de lanzar (`validate_config_models_exist`):** evita arrancar `basalt serve` con rutas faltantes o placeholders (`models/model.basalt`) y muestra aviso visual en `ModelsTab`.
- **Solución reactiva de 1 clic para OOM / `--max-context`:** detecta errores `--max-context N needs X MiB, Y MiB available` en los logs de *Monitor y Entorno* con acciones para bajar el contexto al siguiente escalón (`262K → 128K → 64K → ...`) o desactivar `vision` y reintentar.
- **`pythonPath` por perfil + caché de `--list-flags` por binario (`flagsByExecutable`):** cada perfil recuerda su ejecutable y su `.venv` sin perder flags cacheadas al alternar entre builds.
- **Chat Vision, multi-sesión, exportación y memoización:** adjuntar imágenes (`image_url` data URL para modelos `vision: dynamic`), varias conversaciones persistentes (`basalt-desktop-chat-v2` con migración desde `v1`), exportación Markdown/JSON y `memo()` en tarjetas de respuesta.
- **Agentes mejorados:** botón **Ver JSON** inline (desde `configPreview` sin secretos), **Abrir carpeta** (`plugin:opener|reveal_item_in_dir`) y `workingDir` recordado por agente.
- **`ThroughputChart` comparativo y exportable:** cada muestra guarda el modelo activo (`model`), con filtro desplegable por modelo cuando hay varios y exportación **CSV/JSON**.
- **Paleta rápida `Ctrl+K` (`CommandPalette.tsx`):** navegación instantánea a secciones, perfiles favoritos, **Ajustes**, **`basalt doctor`** y controles del servidor.
- **Preferencias de apariencia:** tema **Oscuro / Claro** y densidad **Normal / Compacta** en **Ajustes**.
- **Modularización:** `SetupWizardSteps.tsx` dividido en submódulos bajo `src/features/setup/steps/`.

### Cambiado

- **CI/CD migrado a Node 24 y autopublicación:** actualizados `actions/checkout@v6`, `actions/setup-node@v6` y `softprops/action-gh-release@v3` en `ci.yml` y `release.yml`; añadido paso final `gh release edit "$TAG" --draft=false --latest` para publicar automáticamente cuando todos los instaladores y `SHA256SUMS.txt` terminen en verde.

## [0.4.1] - 2026-12-23

### Añadido

- **Barra lateral colapsable (`AppShell.tsx`):** la navegación principal (6 secciones) y la lista de **★ Favoritos** pasan a una barra lateral izquierda colapsable (`208px` ↔ `56px` solo iconos, persistida en `localStorage`), liberando todo el ancho horizontal y `32px` de alto en la barra superior minimalista (`44px`).

### Corregido

- **Resolución automática de `.venv` por build de Basalt (`resolve_python_for_executable`):** al cambiar entre distintos binarios de Basalt (ej. `basalt/bin/basalt.exe` y `basalt-glimmer15/src-v010/bin/basalt.exe`), prioriza automáticamente el `.venv` propio o hermano (`../src/.venv`, `../.venv`) cuando el `--python` global pertenece a otro árbol, evitando conflictos de `uv.lock` (como `pillow 13.0.0` vs `12.3.0`).

## [0.4.0] - 2026-12-23

### Añadido

- **Monitor y Entorno unificados + gráfico `tok/s` con paleta del logo y 3 diseños:**
  - Fusionadas *Monitor y Logs* y *Entorno y Doctor* en una única sección (`Monitor y Entorno`) con sub-pestañas accesibles (`role="tablist"` / `role="tab"`).
  - Nuevo `ThroughputChart` con la paleta exacta de `public/basalt-desktop.svg` (`#111419`, `#1c2129`, `#262c36`, `#ea7a3d` y acero mineral `#94a3b8` / `#cbd5e1`) y toggle persistente entre **Área**, **Barras** y **Línea** (con línea + pastilla `Media` y escala `niceCeil` mejorada). Alimentado por `/v1/status` (`last_timings`), líneas de log y Chat en vivo, con estado vacío compacto.
- **Comprobación real de flags (`basalt --list-flags`) y corrección reactiva:**
  - Sustituidas las heurísticas de cambio de modelo por comprobación real contra `--list-flags` del binario activo.
  - Banner reactivo ante errores `unknown argument: --xxx` al arrancar, con acción de 1 clic para quitar la flag y reiniciar.
- **Modal global de Ajustes (`Ctrl+,`) y auditoría UX/UI completa:**
  - Nuevo `SettingsModal` siempre accesible desde la cabecera (a cualquier ancho) con idioma, minimizar a la bandeja, rutas locales, asistente inicial y actualizaciones.
  - Divulgación progresiva en `ModelsTab` (solo campos esenciales visibles por defecto, selector de GPU detectada, campos multi-GPU ocultos con 1 GPU, `idle-sleep` oculto en Windows y acordeón **Ajustes avanzados de memoria y motor**).
  - `ConfirmButton` reutilizable de 2 pasos en Perfiles, Chat, Modelos, Logs y Gráfica; pila de hasta 3 *toasts* (errores persistentes con botón de copiar); atajos `Ctrl+1..6`, `Ctrl+S` y `Ctrl+,`; indicadores `configDirty` / `needsRestart`; spinners y texto progresivo en `Launch` / `Restart` / `Stop`.
  - Mejoras de contraste (`--muted-foreground: #9499a6`), hit-targets (`h-8`), `aria-current="page"`, `aria-pressed` y extracción completa de textos a los 7 idiomas (`es`, `en`, `fr`, `de`, `pt`, `ja`, `zh`).
- **Agentes instalados con configs JSON aisladas:**
  - La pestaña *Agentes* muestra únicamente los agentes instalados, añade avisos offline (`Arrancar y lanzar` / `Lanzar solo`) y genera archivos JSON aislados bajo `runtime/agents/<id>/` sin secretos en disco para **Claude Code** (`--settings`), **OpenCode** (`OPENCODE_CONFIG`) y **Pi Agent** (`--agent-dir`), además de los argumentos verificados para **Qwen Code**.

### Cambiado

- **Chat minimalista:** cabecera compacta de una fila, estado vacío limpio con solo el modelo activo, aviso offline con botón directo `Lanzar Basalt`, indicador de parámetros activos y métricas sin duplicación en el último mensaje.
- **Modelos HF simplificado:** eliminados los repositorios recomendados y el comando IPC `get_hf_catalog` (46 comandos IPC en total); unificada la búsqueda/inspección en una barra inteligente y plegado el campo `HF Token`.
- **Perfiles reordenado:** buscador y cuadrícula primero, creación en panel desplegable, estado vacío diferenciado (`0` perfiles vs. filtro) y badges `Activo` / `Sin guardar`.
- **Configurador:** vista inicial `form` en pantallas `<1440px` y `split` en `≥1440px`; `CliPreviewBar` desplegable desde la cabecera; botón `Guardar` del editor JSON renombrado a `Exportar…`.

### Corregido

- Eliminada la numeración contradictoria `1..4` de las tarjetas del paso 1 de `SetupWizard` bajo la barra de 6 pasos.
- Capturas de `docs/screenshots/` actualizadas (incluida la nueva `settings.png`).

## [0.3.0] - 2026-12-22

### Añadido

- **Parada de modelos cargados y procesos externos + cierre completo al salir:**
  - Nuevos comandos IPC `list_loaded_models`, `unload_model`, `stop_basalt_process` y `stop_all_models` (además de `check_desktop_update`).
  - Nueva tarjeta **Modelos y procesos activos** en *Monitor y Logs* con descarga en caliente (`POST /v1/unload`), parada por PID (`Gestionado` / `Externo`) y botón **Parar todos**; el botón **Detener** de la cabecera también aparece ante modelos/procesos externos.
  - Telemetría en vivo desde `GET /v1/status` en *Monitor y Logs* (GPU VRAM/util/temperatura/potencia, RAM, concurrencia y uptime).
  - Enumeración nativa en Windows (`CreateToolhelp32Snapshot`, sin arrancar PowerShell) y cierre ordenado (`taskkill /T` / `SIGTERM`) antes de forzar terminación en `stop_all_blocking()` al salir.
- **Instancia única (`tauri-plugin-single-instance`):** evita procesos duplicados de Basalt Desktop y enfoca la ventana existente; `minimizeToTray` pasa a `false` por defecto para que cerrar la ventana cierre la app y sus modelos.
- **Prevención de mezclas incompatibles al cambiar `.basalt`:** aviso y acciones de 1 clic en `ModelsTab` (cargar perfil coincidente o limpiar flags del modelo anterior) y limpieza automática en `HuggingFaceView` al usar un modelo descargado.
- **Chat mejorado:** persistencia local de conversaciones, bloques de código Markdown con botón copiar, selector de modelo en configs multi-modelo y botón **Regenerar**.
- **Seguridad y robustez:**
  - Verificación SHA-256 en el actualizador del motor (`sha2`, campo `digest` de GitHub), smoke check con rollback si el nuevo binario no responde, limpieza de backups antiguos y comprobación de bloqueos externos.
  - Descargas Hugging Face con comprobación previa de espacio en disco, verificación SHA-256 (`lfs.oid`) y reemplazo atómico en Windows (`MoveFileExW`).
  - Los secretos de agentes CLI en Windows se pasan por `Command::env` (nunca se escriben en disco en `launch-*.ps1`).
  - Comprobación de nuevas releases de **Basalt Desktop** (`check_desktop_update`) y notas de versión desplegables del motor en *Entorno y Doctor*.
  - Confirmación en dos pasos al eliminar perfiles, fallback seguro si `settings.json` está corrupto, límite de buffer SSE en `chat_manager.rs` y respeto de `lastConfigPath` externo al iniciar.

### Corregido

- `classify_log_level` ya no marca `"0 errors"` / `"no errors"` en `stderr` como error; `export_logs` formatea los niveles en mayúsculas.
- `MonitorView` usa el idioma activo para fechas y números; completada la localización en los 7 idiomas para las nuevas vistas y controles.
- CI (`ci.yml`) ahora incluye `macos-latest` en la matriz Rust; `release.yml` añade `GH_REPO` al job de `SHA256SUMS.txt`.
- CSP en `tauri.conf.json` ahora incluye `http://[::1]:*`.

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
