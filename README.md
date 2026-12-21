<div align="center">

<img src="public/basalt-gui.svg" alt="Logotipo de Basalt GUI" width="84" height="84" />

# Basalt GUI

**Interfaz gráfica de escritorio open-source y multiplataforma para configurar, descargar modelos, diagnosticar, lanzar y monitorizar el motor de inferencia local [Basalt](https://github.com/jesdga95/basalt).**

*Local LLM Server Manager · NVIDIA Blackwell · CUDA 13 · `basalt_config.json` v2 · Hugging Face `.basalt` Downloader · AI Coding Agents Launcher*

[![CI](https://github.com/ivanheral/basalt-gui/actions/workflows/ci.yml/badge.svg)](https://github.com/ivanheral/basalt-gui/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ivanheral/basalt-gui?include_prereleases&sort=semver)](https://github.com/ivanheral/basalt-gui/releases/latest)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Backend-Rust-000000?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![React 19](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Plataformas](https://img.shields.io/badge/SO-Windows%20%7C%20Linux%20%7C%20macOS-4b5563)](#-instalación)
[![Licencia MIT](https://img.shields.io/badge/Licencia-MIT-green.svg)](LICENSE)

</div>

---

## Tabla de contenidos

- [¿Qué es Basalt GUI?](#-qué-es-basalt-gui)
- [¿Por qué usar Basalt GUI?](#-por-qué-usar-basalt-gui)
- [Características principales](#-características-principales)
- [Capturas de pantalla](#-capturas-de-pantalla)
- [Requisitos](#-requisitos)
- [Instalación](#-instalación)
- [Guía rápida de uso](#-guía-rápida-de-uso)
- [Arquitectura técnica](#-arquitectura-técnica)
- [Seguridad y buenas prácticas](#-seguridad-y-buenas-prácticas)
- [Desarrollo local y validación](#-desarrollo-local-y-validación)
- [CI/CD y publicación de releases](#-cicd-y-publicación-de-releases)
- [Preguntas frecuentes (FAQ)](#-preguntas-frecuentes-faq)
- [Contribuir](#-contribuir)
- [Tags y Topics SEO](#-tags-y-topics-seo)
- [Licencia](#-licencia)

---

## ¿Qué es Basalt GUI?

**Basalt GUI** es un launcher, configurador visual y monitor en tiempo real diseñado específicamente para **[Basalt](https://github.com/jesdga95/basalt)**, el motor de inferencia de modelos de lenguaje locales (LLMs) optimizado para arquitecturas **NVIDIA Blackwell** y **CUDA 13**.

Basalt incluye de serie un servidor CLI (`basalt serve --config basalt_config.json`), utilidades de diagnóstico (`basalt doctor`) y una interfaz web que solo se abre *después* de arrancar el servidor. **Basalt GUI** cubre todo el flujo previo y operativo desde una única ventana nativa ligera:

1. **Detecta** automáticamente dónde tienes instalado Basalt (incluso múltiples builds o forks en carpetas `basalt*`), tu entorno Python (`.venv`) y tus modelos `.basalt`.
2. **Descarga** nuevos modelos `.basalt` directamente desde **Hugging Face** (con reanudación `.part` y progreso en tiempo real).
3. **Configura** *cualquier* parámetro de `basalt_config.json` v2 y flags CLI adicionales antes de lanzar el servidor, con validación **Zod** en vivo.
4. **Gestiona** perfiles y **★ Favoritos** en 1 clic (incluyendo binario específico por perfil).
5. **Lanza, reinicia y detiene** el servidor limpiamente sin procesos zombis, con logs en streaming, healthcheck `/health` y bandeja del sistema.
6. **Conecta y lanza** agentes de programación CLI instalados (**Claude Code**, **OpenCode**, **Hermes Agent**, **Codex CLI**, **Pi Agent**, **Qwen Code**, **Aider**, **Goose**) directamente contra tu instancia local de Basalt.

---

## ¿Por qué usar Basalt GUI?

| Flujo manual habitual | Con Basalt GUI |
| --- | --- |
| Editar archivos `basalt_config*.json` a mano y descubrir errores solo al arrancar | Formulario visual + editor JSON con resaltado y validación **Zod** en tiempo real |
| Mantener múltiples scripts `.bat` / `.sh` por modelo o versión de binario | **★ Favoritos** en la barra superior con `executable` opcional por perfil |
| Ejecutar comandos `huggingface_hub` o scripts Python para bajar packs | Pestaña **Modelos HF** nativa en Rust con catálogo oficial, pausa y reanudación `Range` |
| Cerrar procesos huérfanos (`basalt.exe`, Python, `basalt-vision`) manualmente | Limpieza garantizada del árbol de procesos (**Windows Job Object** / **Unix process group**) |
| Configurar variables de entorno a mano para Claude Code, OpenCode o Hermes | Pestaña **Agentes** que detecta los CLIs instalados y los abre en terminal listos para usar |

---

## Características principales

### 1. Entorno, autodetección y diagnóstico (`basalt doctor`)
- **Autodetección inteligente:** busca `basalt` / `basalt.exe` en `PATH` y rutas habituales (`~/basalt`, `~/basalt-*`, `*/bin`, `C:\basalt\bin`, `/usr/local/bin`, `/opt/basalt/bin`), junto con `models/`, `.venv` y `basalt-probe` opcional.
- **Cambio rápido entre binarios:** si tienes varias builds de Basalt instaladas (por ejemplo distintas versiones para distintos packs), puedes alternar entre ellas en 1 clic.
- **Diagnóstico integrado (`basalt doctor --json`):** parsea el esquema JSON oficial (`schema: 1`) —con fallback automático a salida de texto para builds antiguas— y muestra tarjetas visuales para GPU/arquitectura Blackwell, VRAM, driver NVIDIA, CUDA 13 / `cublas64_13.dll` (`libcublas.so.13`), Python, RAM disponible, espacio en disco y los mensajes de solución exactos del binario.
- **Herramientas extra:** auto-tuning opcional de CPU con **`basalt-probe`** (rellena `--pool-workers` automáticamente), validación real mediante **`basalt config check FILE --json`** y consulta de flags soportados con **`basalt --list-flags`**.

### 2. Configurador total (GUI ↔ JSON ↔ CLI)
Sincronización bidireccional en tiempo real entre tres vistas (**Formulario**, **Dividida** o **JSON v2**):
- **Modelos (multi-modelo):** selector de archivos `.basalt` escaneados en tu carpeta de modelos o explorador de disco, `alias`, `max-context` con presets rápidos (`8K` a `1M`), `gpu`, `gpu-mode` (`peer`, `split`, `pool`), `gpu-share`, `kv` (`fp16`, `fp8`, `int8`, `nvfp4`, `k8v4`, `k8v5`, `f32`), `kv-pool`, `kv-resident`, `max-running` (1–64), `vision`, `media-cache`, `fit-max-tokens`, `grammar`, `idle-unload`, `idle-sleep` y `min-free-vram-mib`.
- **Hardware y MoE:** `pool-workers` (con botón rápido `basalt-probe`), `pool-affinity` (`auto`, `p-cores`, `all`), offload de expertos MoE a RAM (`resident-experts`, `resident-budget-gib`, `mmap-experts`, `resident-cpu-experts`, `peer-exclusive`), reservas VRAM/RAM/peer, tabla n-gram (`ple-io`, `ple-row-cache`), prefill, swaps adaptativos, speculative/draft decoding (`spec`, `drafter`, `suffix-draft`, `mtp-window`, `relaxed-drafting`), `expert-profile-save` y caché de conversaciones en disco.
- **Servidor y API:** `host`, `port`, `web-host`/`web-port`, `health-loading` (`200`/`503`), `max-loaded-models`, `max-queue`, `queue-timeout`, `stall-seconds`, `max-payload-mib`, `cors-origin`, `allowed-host`, `session-headers`, `totals-file`, `more-samplers`, `gbnf-grammar`, `open`, `lazy`, `debug` y `request-lines`.
- **Muestreo y Thinking:** `reasoning-effort`, `reasoning-budget-tokens`, `reasoning-wrap-up`, `thinking-loop-tokens`, `thinking-max-codeblocks`, `answer-room`, `script-filter`, `force-call-on-reopen`, parámetros de muestreo por defecto (`temperature`, `thinking-temperature`, `top-p`, `top-k`, `min-p`, penalties, `seed`) y samplers extendidos (`tfs`, `typical`, `top-a`, `xtc-*`, `dynatemp-*`, `smoothing-*`).
- **Avanzado / Custom (extensibilidad total):**
  - Editor clave-valor para añadir campos JSON arbitrarios (`string`, `number`, `boolean`, `json`) en `engine`, `server`, `models[i]` o la raíz gracias al esquema **Zod `.passthrough()`**.
  - Campo de **Argumentos CLI adicionales** (`--flag valor`) con atajos rápidos (`--api-key`, `--api-key-file`, `--debug`, `--stats`, `--reproducible`, `--decode-timing`, `--trace-ring`) para soportar al instante futuras versiones de Basalt sin actualizar la GUI.
- **Editor `basalt_config.json` v2:** resaltado léxico ligero sin dependencias pesadas, números de línea, soporte de comentarios `//`, validación Zod en vivo, formateo, apertura, guardado y copiado.
- **Vista previa CLI exacta:** muestra y copia el comando exacto que ejecutará el backend Rust.

### 3. Instalador nativo de modelos `.basalt` (Hugging Face)
- **Catálogo curado integrado** con los repositorios de la documentación oficial de Basalt (`Qwen4-35B-A3B`, `Qwen3.8-Flash-Next`, `Qwen3.8-27B`, `Qwen3.6-35B-A3B`, `Gemma-4`, `DeepSeek-V4.1-Flash`, `Mistral-5-Nano`, `Hy4-flash`, `Inkling-2-Mini`, `ERNIE-5.5-Flash`).
- **Búsqueda en Hugging Face API** y lectura directa por `usuario/repositorio` o URL completa.
- **Sin dependencias de Python:** implementado 100% en Rust con `reqwest` + `rustls-tls` (sin OpenSSL) y cliente HTTP compartido.
- **Descargas grandes fiables (15–35+ GiB):** escritura con `BufWriter` de 256 KiB, archivo temporal `.part`, **pausa y reanudación por HTTP `Range`**, indicador de velocidad `MB/s` y porcentaje en tiempo real, detección de packs ya instalados y botón **Usar en Configurador**.
- **Soporte de repos privados/gated:** HF Token opcional que vive únicamente en memoria durante la sesión.

### 4. Lanzador de agentes de programación (Agentes)
- Detecta automáticamente en `PATH` y rutas habituales (`~/.local/bin`, `%APPDATA%\npm`, `~/.pi/agent/bin`, `%LOCALAPPDATA%\hermes\bin`, `/opt/homebrew/bin`, etc.) **Claude Code**, **OpenCode**, **Hermes Agent**, **Codex CLI**, **Pi Agent**, **Qwen Code**, **Aider** y **Goose**.
- Abre el agente seleccionado en una nueva terminal apuntando al endpoint (`/v1` OpenAI o raíz Anthropic), modelo y contexto activos de Basalt **sin modificar tus archivos de configuración globales**.
- Permite elegir carpeta de proyecto, muestra el estado `Online`/`Offline` del servidor y ofrece vista previa copiable del comando (enmascarando tokens/API keys).

### 5. Perfiles (presets) y ★ Favoritos
- CRUD completo: crear, guardar cambios, duplicar, renombrar, eliminar, buscar, importar (acepta perfil completo o `basalt_config.json` v2 crudo) y exportar `.json`.
- Incluye presets iniciales: **`Coding 128K`**, **`Bajo VRAM`** y **`Multi-GPU`**.
- **★ Favoritos en la barra superior:** fija tus combinaciones habituales y asocia un binario `executable` opcional a cada perfil para alternar entre modelos y versiones de Basalt en 1 clic.

### 6. Ciclo de vida, monitorización en vivo y System Tray
- Controles persistentes **Lanzar**, **Reiniciar** y **Detener** en la cabecera.
- Streaming en tiempo real de `stdout` y `stderr` con limpieza de códigos ANSI, buffer circular de 5.000 líneas, auto-scroll pausable, filtros por texto/nivel/stream, limpiar y exportar logs.
- Polling ligero a `GET /health` mostrando `Detenido`, `Iniciando`, `Cargando pesos (%)`, `Listo`, `Error` y badge **`Externo · Listo`** si ya había un servidor Basalt iniciado fuera de la GUI.
- Accesos rápidos para abrir el dashboard web de Basalt, `/docs` (Swagger/OpenAPI) y copiar la URL base `/v1`.
- **Bandeja del sistema (System Tray):** minimizar a la bandeja manteniendo Basalt en ejecución y menú contextual (`Mostrar Basalt GUI`, `Detener servidor`, `Salir`).

---

## Capturas de pantalla

> Vistas renderizadas desde el frontend de producción (`vite preview`). Las pantallas dependientes del runtime nativo Tauri (**Modelos HF** y **Agentes**) muestran el catálogo y los binarios locales al ejecutar la app de escritorio.

| Configurador GUI ↔ JSON v2 | Entorno y Doctor |
| --- | --- |
| ![Configurador total de Basalt GUI](docs/screenshots/configurator.png) | ![Entorno y diagnóstico de Basalt GUI](docs/screenshots/diagnostics.png) |

| Monitor y Logs en vivo |
| --- |
| ![Monitor y consola de logs de Basalt GUI](docs/screenshots/monitor.png) |

---

## Requisitos

### Para ejecutar Basalt GUI
- Una instalación local de **[Basalt](https://github.com/jesdga95/basalt)** (`basalt` / `basalt.exe`).
- GPU NVIDIA compatible (ej. serie Blackwell RTX 50 / DGX Spark) y driver compatible con CUDA 13 (verificable desde **Entorno y Doctor**).
- En Windows: WebView2 Runtime (incluido en Windows 11).

### Para compilar desde el código fuente
- **Node.js** 20+ y **npm** 10+
- **Rust** estable (`rustup`) con Cargo, `rustfmt` y `clippy`
- **Windows:** Visual Studio Build Tools (C++)
- **Linux (Ubuntu/Debian):** `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libgtk-3-dev`, `libssl-dev`, `patchelf`, `pkg-config`
- **macOS:** Xcode Command Line Tools

---

## Instalación

Los instaladores nativos se generan automáticamente en GitHub Releases al publicar un tag `v*.*.*`:

| Sistema operativo | Formatos | Notas |
| --- | --- | --- |
| **Windows (x64)** | `.msi` (`es-ES` / `en-US`) y `.exe` (NSIS) | El instalador NSIS instala en modo `currentUser` sin permisos de administrador |
| **Linux (x64)** | `.AppImage` y `.deb` | Dependencias declaradas para WebKitGTK 4.1 y AppIndicator3 |
| **macOS** | `.dmg` | Compatible desde macOS 11.0+ |

Cada release incluye `SHA256SUMS.txt` para verificar la integridad de todos los artefactos.

---

## Guía rápida de uso

1. Abre **Basalt GUI** y ve a **Entorno y Doctor** para confirmar las rutas detectadas (o pulsa **Autodetectar**).
2. Ejecuta **Ejecutar doctor** para comprobar GPU, CUDA 13 / cuBLAS, Python, RAM y disco.
3. Si aún no tienes un pack `.basalt`, abre **Modelos HF**, elige un repositorio (o busca en Hugging Face) y descárgalo en tu carpeta de modelos.
4. En **Configurador**, ajusta modelo, contexto, KV cache y hardware (o carga un perfil en **Perfiles** y márcalo con ★ para fijarlo arriba).
5. Pulsa **Lanzar**: la app te lleva a **Monitor y Logs** con estado `/health` y salida en vivo.
6. Cuando el servidor esté en **`Listo`**, abre **Agentes** (o el botón rápido *Detectar y lanzar agente*) para iniciar Claude Code, OpenCode, Hermes o Codex apuntando directamente a Basalt.

---

## Arquitectura técnica

```mermaid
flowchart LR
    subgraph UI["Frontend (React 19 + TS + Tailwind v4)"]
        Config["Configurador\nGUI ↔ JSON ↔ CLI"]
        HF["Modelos HF"]
        Agents["Agentes"]
        Profiles["Perfiles y ★ Favoritos"]
        Diag["Entorno y Doctor"]
        Monitor["Monitor y Logs"]
        Store["Zustand Slices\n+ Zod v2 (.passthrough)"]
    end

    subgraph Backend["Backend Rust (Tauri v2 · 36 comandos IPC)"]
        CM["config_manager.rs\nAjustes, perfiles, JSON v2"]
        PM["process_manager.rs\nserve, doctor, probe, Job Object / PGID"]
        HC["healthcheck.rs\nHTTP/1.1 ligero (/health)"]
        HFM["hf_manager.rs\nreqwest + rustls + BufWriter (.part)"]
        AM["agents_manager.rs\nDetección y terminal segura"]
        TR["tray.rs\nSystem Tray"]
    end

    Store <--> CM
    Store <--> PM
    Store <--> HC
    HF <--> HFM
    Agents <--> AM
    PM --> Basalt["basalt serve / doctor / probe"]
    HFM --> Hub["Hugging Face Hub API"]
    AM --> CLIs["Claude / OpenCode / Hermes / Codex / Pi / Qwen / Aider / Goose"]
    PM --> TR
```

### Estructura del repositorio

```text
basalt-gui/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Plantillas bug_report.yml y feature_request.yml
│   └── workflows/              # ci.yml (PR/push) y release.yml (tags v*.*.*)
├── public/                     # Logotipo SVG
├── src/                        # Frontend React 19 + TypeScript
│   ├── components/
│   │   ├── layout/AppShell.tsx # Cabecera persistente, nav y barra ★ Favoritos
│   │   └── ui/                 # Primitivos shadcn/ui (Radix + Tailwind v4)
│   ├── features/
│   │   ├── agents/             # Detección y lanzamiento de agentes
│   │   ├── configurator/       # 5 pestañas + JsonHighlightEditor + CliPreviewBar
│   │   ├── diagnostics/        # Entorno, autodetección, doctor, probe y flags
│   │   ├── models/             # Descargador nativo Hugging Face (.basalt)
│   │   ├── monitor/            # Estado /health, accesos rápidos y logs en vivo
│   │   └── profiles/           # CRUD, ★ Favoritos, importar y exportar .json
│   ├── lib/                    # api Tauri, cn(), status.ts y useCopyFeedback.ts
│   ├── schemas/                # Esquema Zod v2, comentarios // y tests
│   ├── stores/                 # Zustand slices: config, profile, server y storeTypes
│   └── types/                  # Contratos TypeScript alineados con Rust
└── src-tauri/                  # Backend Rust (Tauri v2)
    ├── capabilities/           # Permisos mínimos de seguridad Tauri v2
    ├── icons/                  # PNG (32/128/256/512), ICO e ICNS
    └── src/
        ├── commands/mod.rs     # 36 comandos IPC expuestos al frontend
        ├── agents_manager.rs   # Detección multiplataforma y scripts escapados
        ├── config_manager.rs   # Ajustes, autodetección, JSON v2 y perfiles (+ tests)
        ├── healthcheck.rs      # Cliente HTTP/1.1 sin OpenSSL para /health
        ├── hf_manager.rs       # Catálogo, búsqueda y descargas resumibles HF
        ├── models.rs           # Structs serde compartidos
        ├── process_manager.rs  # Ciclo de vida sin zombis, logs, doctor y probe (+ tests)
        └── tray.rs             # Bandeja del sistema
```

---

## Seguridad y buenas prácticas

- **Cero secretos en JSON:** `api-key` y `api-key-file` están bloqueados tanto en la validación Zod del frontend como en `config_manager.rs`; úsalos únicamente como flags CLI en *Avanzado / Custom*.
- **Token HF efímero:** el token opcional de Hugging Face solo se mantiene en memoria y no se guarda en disco ni en logs.
- **Sin inyección de shell:** `basalt`, `basalt-probe` y `taskkill` se ejecutan directamente con argumentos vectorizados; los lanzadores de agentes generan scripts `.ps1`/`.sh` con escape estricto (`ps_quote`, `sh_quote`, `applescript_quote`).
- **Prevención de *path traversal*:** validación estricta en IDs de perfiles, rutas remotas de Hugging Face y `owner/repo` (bloqueando `.` y `..`).
- **CSP restrictiva:** la WebView solo permite conexiones locales (`127.0.0.1:*` y `localhost:*`); las descargas externas de Hugging Face ocurren en el backend Rust.
- **Limpieza de procesos:** Windows **Job Object** (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) + `taskkill /T` y grupos de procesos Unix (`SIGTERM` → `SIGKILL`).

---

## Desarrollo local y validación

```bash
# Instalar dependencias de frontend
npm ci

# Vista previa web (modo navegador, degradación segura sin runtime Tauri)
npm run dev

# Ejecutar aplicación de escritorio Tauri en modo desarrollo
npm run tauri dev

# Validaciones completas equivalentes a CI
npm run lint
npm run typecheck
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml

# Compilar instaladores nativos de tu sistema operativo
npm run tauri build
# Ejemplo explícito en Windows:
npm run tauri build -- --bundles msi,nsis
```

---

## CI/CD y publicación de releases

- **`ci.yml`:** en cada `push` a `main` y `pull_request` ejecuta lint, typecheck, tests Vitest y build del frontend, además de `cargo fmt --check`, `cargo clippy -D warnings` y `cargo test` en `ubuntu-latest` y `windows-latest`.
- **`release.yml`:** al publicar un tag `v*.*.*` (o `workflow_dispatch`) crea primero un **Draft Release** con notas automáticas, compila instaladores nativos con `tauri-apps/tauri-action@v0` en **Windows**, **Ubuntu 22.04** y **macOS**, y añade **`SHA256SUMS.txt`**.

---

## Preguntas frecuentes (FAQ)

<details>
<summary><strong>¿Necesito tener Python o <code>huggingface_hub</code> para descargar modelos?</strong></summary>

No. El descargador de **Modelos HF** está implementado directamente en Rust con `reqwest` + `rustls-tls`. Python solo es necesario para el propio servidor `basalt serve` (y Basalt GUI autodetecta tu `.venv`).
</details>

<details>
<summary><strong>¿Puedo usar distintas versiones compiladas de Basalt según el modelo?</strong></summary>

Sí. Guarda cada modelo como perfil/favorito y asigna su binario específico en `executable` (o alterna desde **Entorno y Doctor**). Al cambiar de **★ Favorito** se cambian modelo, configuración y binario automáticamente.
</details>

<details>
<summary><strong>¿Qué ocurre si ya tenía un servidor Basalt ejecutándose en el puerto 8080?</strong></summary>

Basalt GUI no lo detiene ni lo interfiere: **Monitor y Logs** muestra un badge **`Externo · Listo`** con la respuesta real de `/health` y el modelo cargado.
</details>

<details>
<summary><strong>¿Por qué no aparece un flag nuevo que acaba de añadir Basalt?</strong></summary>

En la pestaña **Avanzado / Custom** puedes añadir cualquier clave JSON arbitraria en `basalt_config.json` v2 o cualquier flag en **Argumentos CLI adicionales** sin esperar una actualización de la GUI.
</details>

---

## Contribuir

Las contribuciones, reportes de errores y propuestas son bienvenidos. Consulta [CONTRIBUTING.md](CONTRIBUTING.md) y utiliza las plantillas en `.github/ISSUE_TEMPLATE/`.

---

## Tags y Topics SEO

**GitHub Topics recomendados** *(máximo 20 permitidos por GitHub — Settings → General → Topics)*:

```text
basalt basalt-gui local-llm llm-inference llm-server tauri tauri-v2 rust react typescript tailwindcss nvidia-blackwell cuda huggingface openai-compatible claude-code opencode hermes-agent cross-platform open-source
```

**Palabras clave de descubrimiento:** interfaz gráfica para Basalt, configurador visual `basalt_config.json` v2, launcher local de LLMs para NVIDIA Blackwell y CUDA 13, gestor multiplataforma de modelos `.basalt` desde Hugging Face, lanzador de agentes de IA locales (Claude Code, OpenCode, Hermes Agent, Codex CLI, Pi Agent, Qwen Code, Aider, Goose).

---

## Licencia

Distribuido bajo la licencia [MIT](LICENSE).
