# Changelog

Todos los cambios notables de **Basalt GUI** se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y este proyecto usa [Semantic Versioning](https://semver.org/lang/es/).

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
