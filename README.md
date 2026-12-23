<div align="center">

<img src="public/basalt-desktop.svg" alt="Basalt Desktop logo" width="88" height="88" />

# Basalt Desktop

**Open-source, cross-platform desktop control center for configuring, updating, chatting with, and monitoring the local [Basalt](https://github.com/jesdga95/basalt) LLM inference engine.**

*Local LLM Server Manager · NVIDIA Blackwell · CUDA 13 · `basalt_config.json` v2 · Live Chat (`tok/s` & `prefill`) · Hugging Face `.basalt` Downloader · AI Coding Agents Launcher*

[English](#-what-is-basalt-desktop) · [Español](#-resumen-en-español)

[![CI](https://github.com/ivanheral/basalt-desktop/actions/workflows/ci.yml/badge.svg)](https://github.com/ivanheral/basalt-desktop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ivanheral/basalt-desktop?include_prereleases&sort=semver)](https://github.com/ivanheral/basalt-desktop/releases/latest)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Backend-Rust-000000?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![React 19](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![OS](https://img.shields.io/badge/OS-Windows%20%7C%20Linux%20%7C%20macOS-4b5563)](#-installation)
[![Languages](https://img.shields.io/badge/Languages-7-orange)](#-10-multi-language-support-7-languages)
[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

</div>

---

## Table of Contents

- [What is Basalt Desktop?](#-what-is-basalt-desktop)
- [Why Use Basalt Desktop?](#-why-use-basalt-desktop)
- [Screenshots](#-screenshots)
- [Full Feature Breakdown](#-full-feature-breakdown)
- [Requirements](#-requirements)
- [Installation](#-installation)
- [Quick Start](#-quick-start)
- [Architecture & Project Structure](#-architecture--project-structure)
- [Security & Reliability](#-security--reliability)
- [Local Development & Validation](#-local-development--validation)
- [CI/CD & Releases](#-cicd--releases)
- [FAQ](#-faq)
- [Resumen en español](#-resumen-en-español)
- [Contributing](#-contributing)
- [Discovery Topics](#-discovery-topics)
- [License](#-license)

---

## What is Basalt Desktop?

**Basalt Desktop** is a native, lightweight desktop application built with **Tauri v2**, **Rust**, and **React 19** for **[Basalt](https://github.com/jesdga95/basalt)** — the local LLM inference engine optimized for **NVIDIA Blackwell** GPUs and **CUDA 13**.

Basalt ships as a CLI server (`basalt serve --config basalt_config.json`) with diagnostics (`basalt doctor`) and a web UI that only becomes available *after* the engine is running. **Basalt Desktop** covers the entire lifecycle before, during, and after inference from a single dark-mode desktop interface:

1. **Guides first-time setup** across Windows, Linux, and macOS with a 6-step wizard that prepares folders, detects GPUs, checks Python and CUDA 13 / `cuBLAS 13`, and suggests a starter profile.
2. **Searches any Hugging Face model** and downloads `.basalt` packs directly in pure Rust with pause/resume support — or converts `.gguf` / `safetensors` checkpoints using Basalt's own `tools/convert/convert.py` tool with live logs.
3. **Configures every parameter** of `basalt_config.json` v2 and extra CLI flags with real-time **GUI ↔ JSON ↔ CLI** sync, **Zod** validation, pre-launch `.basalt` path checks, and reactive OOM / flag fixes.
4. **Updates and restarts the Basalt engine** from GitHub Releases with automatic `bin/` backup and rollback while preserving user models and configs.
5. **Chats live with the loaded model** through a CORS-free Rust SSE stream with **Vision image attachments**, **multi-session history**, Markdown/JSON export, and live **decode `tok/s`**, **prefill `tok/s`**, **TTFT**, token usage, cache hits, and collapsible thinking blocks.
6. **Manages processes, logs, profiles, command palette (`Ctrl+K`), themes, and coding agents** (Claude Code, OpenCode, Hermes Agent, Codex CLI, Pi Agent, Qwen Code, Aider, Goose) from a collapsible left sidebar with zero zombie processes and a localized system tray.

---

## Why Use Basalt Desktop?

| Manual CLI Workflow | With Basalt Desktop |
| --- | --- |
| Hand-editing `basalt_config*.json` and discovering mistakes on startup | Visual form + highlighted JSON v2 editor + live **Zod** validation |
| Guessing whether Python, drivers, or `cuBLAS 13` are missing | Built-in **6-step Setup Wizard** + `nvidia-smi` detector + `basalt doctor --json` |
| Maintaining separate `.bat` / `.sh` scripts per model or engine fork | **★ Favorites** bar with optional per-profile `executable` binary override |
| Manually downloading & extracting new `jesdga95/basalt` releases | One-click **Update & Restart** button with backup/rollback and user-data protection |
| Running Python scripts to fetch multi-GB `.basalt` packs | Native Rust **HF Models** downloader with `.part` HTTP `Range` resume |
| Writing curl commands or fighting browser CORS to benchmark `tok/s` | Built-in **Chat** tab powered by Rust SSE streaming with live `tok/s` & `prefill` telemetry |
| Killing orphaned `basalt.exe` / Python / `basalt-vision` processes | Automatic process-tree cleanup (**Windows Job Object** / **Unix process group**) |
| Configuring env vars by hand for coding CLIs | **Agents** tab launches installed CLIs pointed at Basalt without touching global configs |

---

## Screenshots

> Captured directly from the production frontend build (`vite preview`, English UI at `1440×900`). Views that inspect local binaries, Hugging Face APIs, or saved profiles populate automatically inside the Tauri desktop runtime.

| Configurator (Form ↔ JSON v2 ↔ CLI) | 6-Step Cross-Platform Setup Wizard |
| --- | --- |
| ![Basalt Desktop Configurator](docs/screenshots/configurator.png) | ![Basalt Desktop Setup Wizard](docs/screenshots/setup-wizard.png) |

| Live Chat (`tok/s`, `prefill` & `TTFT`) | Global Settings Modal (`Ctrl+,`) |
| --- | --- |
| ![Basalt Desktop Chat](docs/screenshots/chat.png) | ![Basalt Desktop Settings](docs/screenshots/settings.png) |

| Unified Monitor & System (`tok/s` Chart & Logs) | Diagnostics (`basalt doctor` & Auto-Tuning) |
| --- | --- |
| ![Basalt Desktop Monitor and System](docs/screenshots/monitor.png) | ![Basalt Desktop Environment and Doctor](docs/screenshots/diagnostics.png) |

| Profiles & ★ Favorites | HF Models & `.basalt` Converter |
| --- | --- |
| ![Basalt Desktop Profiles](docs/screenshots/profiles.png) | ![Basalt Desktop HF Models and Converter](docs/screenshots/hf-models.png) |

---

## Full Feature Breakdown

### 1. Multi-Step Cross-Platform Setup Wizard
Opens automatically on first launch (`!setupCompleted`) across **Windows, Linux, and macOS** — and can be re-opened anytime from **Environment & Doctor → Setup wizard**:
1. **Welcome:** language selector, detected OS/architecture, CPU thread count, and runtime mode.
2. **Paths & Workspace:** choose the base workspace directory (creates `models/` and `configs/` safely without overwriting existing files), inspect live free disk space on the target volume, pick `.basalt` models folder, `basalt` binary (with direct GitHub link if missing), Python `.venv`, and optional `basalt-probe`.
3. **GPU & Hardware Detector:** real `nvidia-smi` inspection (GPU model, VRAM, driver, compute capability, **Blackwell `sm_100`/`sm_120`** compatibility, plus informative Apple Silicon / Metal detection on macOS), system RAM, free disk space, and automatic profile recommendation based on VRAM and GPU count.
4. **Python & CUDA 13 Check:** verifies a working Python 3.10+ interpreter (skipping Windows Store stubs), NVIDIA driver CUDA level, `cublas64_13.dll` / `libcublas.so.13`, and `nvcc`; displays copyable OS-specific install commands, official download links, and one-click `basalt doctor`. *(Never installs privileged software silently.)*
5. **Preferences & Starter Profile:** recommended starter preset, default host/port (warns on `0.0.0.0` without `--api-key`), minimize-to-tray toggle, pin-to-**★ Favorites**, and preview of detected coding agents.
6. **Summary:** saves `installRoot` and `setupCompleted: true`, with a shortcut to jump straight to **HF Models** if you have not downloaded a `.basalt` model yet.

### 2. Total Configurator (`Form ↔ JSON v2 ↔ CLI`)
Real-time bidirectional sync between **Form**, **Split**, and **JSON v2** views (defaults to **Form** below `1440px` and **Split** on wider displays), with a collapsible **CLI command** bar in the header and contextual **Save changes** indicator when editing an active profile:
- **Models (progressive disclosure):** essential fields first (detected `.basalt` pack selector, `alias`, `max-context` presets `8K`–`1M`, `gpu` with detected GPU dropdown, `kv`, and `vision`). Multi-GPU fields (`gpu-mode`, `gpu-share`) appear only when relevant; `idle-sleep` hides on Windows; `max-running`, `kv-pool`, `kv-resident`, `idle-unload`, `min-free-vram-mib`, `media-cache`, `fit-max-tokens`, and `grammar` live inside an expandable **Advanced memory & engine settings** panel. Real `basalt --list-flags` validation warns when switching models or binaries.
- **Hardware & MoE:** `pool-workers` (with `basalt-probe` auto-tune button), `pool-affinity`, `expert-cache`, MoE offload (`resident-experts`, `resident-budget-gib`, `mmap-experts`, `resident-cpu-experts`, `peer-exclusive`), VRAM/RAM/peer reserves, n-gram table (`ple-io`, `ple-row-cache`), prefill chunking, adaptive swaps, speculative decoding (`spec`, `drafter`, `suffix-draft`, `mtp-window`, `relaxed-drafting`), `expert-profile-save`, and disk conversation cache.
- **Server & API:** `host`, `port`, `web-host`/`web-port`, `health-loading` (`200`/`503`), `max-loaded-models`, `max-queue`, `queue-timeout`, `stall-seconds`, `max-payload-mib`, `cors-origin`, `allowed-host`, `session-headers`, `totals-file`, `more-samplers`, `gbnf-grammar`, `open`, `lazy`, `debug`, and `request-lines`.
- **Sampling & Thinking:** `reasoning-effort`, `reasoning-budget-tokens`, `reasoning-wrap-up`, `thinking-loop-tokens`, `thinking-max-codeblocks`, `answer-room`, `script-filter`, `force-call-on-reopen`, default sampling (`temperature`, `thinking-temperature`, `top-p`, `top-k`, `min-p`, penalties, `seed`), and extended samplers (`tfs`, `typical`, `top-a`, `xtc-*`, `dynatemp-*`, `smoothing-*`).
- **Advanced / Custom:** arbitrary key-value editor for `engine`, `server`, `models[i]`, or root powered by **Zod `.passthrough()`**, plus an **Extra CLI Arguments** field with quick chips (`--api-key`, `--api-key-file`, `--debug`, `--stats`, `--reproducible`, `--decode-timing`, `--trace-ring`).
- **JSON v2 Editor:** lightweight syntax highlighter, line numbers, `//` comment stripping (matching Basalt), live Zod validation, format, open, **Export…**, and copy.

### 3. Minimalist Live Chat (`tok/s`, `prefill`, Vision & Multi-Session)
- **Minimalist interface:** single-row header with synced model selector, online/offline indicator, icon-only controls with active-params badge, offline banner with one-click **Launch Basalt**, and two-step clear confirmation.
- **Vision & multi-session:** attach images (`image_url` data URLs for `vision: dynamic` models), switch between multiple persistent conversations (`basalt-desktop-chat-v2`, auto-migrated from `v1`), and export threads to **Markdown** or **JSON**.
- **CORS-free Rust SSE streaming:** sends `/v1/chat/completions` through `reqwest` (`rustls-tls`) in the Rust backend, supports `--api-key` automatically, allows instant cancellation, and measures timestamps with high-resolution `std::time::Instant`.
- **Compact telemetry strip:** **Decode (`tok/s`)**, **Prefill (`tok/s`)**, **TTFT (`ms`)**, **Tokens (`prompt → completion` + `cache` hits)**, and **Total duration** without duplicating values on the last message. Prefers exact server `timings` (`server` badge), falling back cleanly to SSE estimates (`~` prefix during streaming).
- **Thinking & parameters:** collapsible **`reasoning_content`** blocks, adjustable `system prompt`, `temperature`, `top_p`, `max_tokens`, `reasoning_effort`, code blocks with copy button, regenerate, and memoized assistant cards.

### 4. Universal Hugging Face Downloader & `.basalt` Converter (`HF Models`)
- **Smart single search bar:** searches **any** Hugging Face model by default (with an optional **`.basalt`** filter toggle) or inspects `owner/repo` slugs and URLs directly (`list_hf_repo_files`) to detect `.basalt`, `.gguf`, and `safetensors` checkpoints.
- **Pure Rust & resumable:** `reqwest` + `rustls-tls` + shared 256 KiB `BufWriter`, temporary `.part` files, pause & resume via HTTP `Range`, SHA-256 verification, atomic replace, live MB/s speed and percentage, installed detection, one-click **Use** in Configurator, and an optional collapsed **HF Token** toggle kept strictly in memory.
- **Built-in `tools/convert/convert.py` integration (`ConvertPanel`):** downloads selected GGUF quantizations (plus matching shards and optional `mmproj`) or full `safetensors` checkpoints into `_sources/`, or converts local files directly with live output streaming, cancellation, and one-click **Use in Configurator**.

### 5. Installed AI Coding Agents Launcher (`Agents`)
- **Shows only installed agents** detected across `PATH` and standard user locations (`~/.local/bin`, `%APPDATA%\npm`, `~/.pi/agent/bin`, `%LOCALAPPDATA%\hermes\bin`, `/opt/homebrew/bin`, etc.): **Claude Code**, **OpenCode**, **Hermes Agent**, **Codex CLI**, **Pi Agent**, **Qwen Code**, **Aider**, and **Goose**.
- **Isolated JSON configs without touching global settings:** generates tailored config files under `runtime/agents/<id>/` with **zero raw API keys on disk** (env-var references + `Command::env`) for **Claude Code** (`--settings .../claude/settings.json`), **OpenCode** (`OPENCODE_CONFIG=.../opencode/opencode.json`), and **Pi Agent** (`--agent-dir .../pi --provider basalt --model ...`), plus verified CLI flags/env vars for **Qwen Code**, **Codex CLI**, **Hermes Agent**, **Aider**, and **Goose**.
- **Offline-aware launching & inspection:** displays an inline warning with **Start & launch** vs. **Launch only** when Basalt is stopped, badges each card (`Isolated JSON` vs. `CLI / env`), includes inline **View JSON** preview (secret-free), **Open folder**, per-agent remembered `workingDir`, copyable masked command preview, and self-deleting temporary `.ps1` (UTF-8 BOM) / `.sh` wrapper scripts.

### 6. Global Settings Modal (`Ctrl+,`), Command Palette (`Ctrl+K`) & Diagnostics
- **Collapsible left sidebar + Command Palette (`Ctrl+K`):** compact `208px` ↔ `56px` sidebar hosting the 6 sections and **★ Favorites**, paired with instant `Ctrl+K` jump to sections, favorite profiles, Settings, `basalt doctor`, and server actions.
- **Persistent Settings modal** accessible from the header gear icon at any window width: **Theme** (`Dark / Light`), **Density** (`Normal / Compact`), **Language** (instant UI + tray switch), **Minimize to tray**, **Local environment paths** (`basalt`, `models/`, Python `.venv`, `basalt-probe`, multi-build switcher), **Setup wizard**, and **Engine / Desktop Updates**.
- **Per-build `.venv` & flag caching:** profiles store optional `executable` and `pythonPath` overrides; `resolve_python_for_executable` avoids `uv.lock` mismatches across builds, and `--list-flags` results are cached per executable (`flagsByExecutable`).
- **Integrated `basalt doctor --json`:** parses schema v1 (with automatic text fallback for legacy builds) into cards for GPUs/VRAM, driver/CUDA 13/cuBLAS, RAM, disk, and check messages.
- **Extra tools:** `basalt-probe` CPU auto-tuner (fills `--pool-workers`), `basalt config check` (writes to internal `runtimeConfigPath` without overwriting external user files), and `basalt --list-flags`.

### 7. One-Click Basalt Engine Updater
- Checks `basalt --version` silently on startup (and on demand via **Check**) against `https://api.github.com/repos/jesdga95/basalt/releases/latest`.
- When a newer version is available, a compact **Update vX.Y.Z** alert button appears in the top header alongside the full **Basalt Update** card in **Environment & Doctor**.
- Downloads the official platform archive (`windows-x64.zip`, `windows-arm64.zip`, `linux-x64.tar.gz`, `linux-arm64.tar.gz`; opens the release page on macOS), verifies download size and `bin/basalt(.exe)` presence, extracts without shell using native `tar` (with PowerShell `Expand-Archive` fallback on Windows), creates a backup of `bin/` with **automatic rollback on error**, strictly skips `models/`, `.venv/`, `configs/`, `*.basalt`, `*.prof`, and `basalt_config*.json`, and **stops & restarts the server automatically** if it was running.

### 8. Profiles (Presets) & ★ Favorites
- Full CRUD: create, update active, duplicate, rename, delete, search, import (full profile or raw `basalt_config.json` v2), and export `.json`.
- Ships with starter presets: **`Coding 128K`**, **`Bajo VRAM`**, and **`Multi-GPU`**.
- **★ Favorites bar:** pin frequent presets to the header with optional per-profile `executable` binary override to switch models and engine builds in one click.

### 9. Unified Monitor & System, Throughput Chart & System Tray
- Persistent **Launch**, **Restart** (highlighted when config changed while running), and **Stop** controls with progress spinners, stacked toast notifications (persistent copyable error alerts), and keyboard shortcuts (`Ctrl+1..6`, `Ctrl+K`, `Ctrl+S`, `Ctrl+,`).
- **Live Throughput Chart (`tok/s`)** using Basalt Desktop's exact brand palette (`#111419`, `#1c2129`, `#262c36`, `#ea7a3d`, mineral slate `#94a3b8`/`#cbd5e1`) with a persisted toggle between **Area**, **Bars**, and **Line** designs, per-model filter dropdown (when multiple models are recorded), and **CSV/JSON export**. Fed by real `/v1/status` `last_timings`, engine log lines, and Chat completions.
- **Pre-launch validation & reactive fixes:** rejects missing or placeholder `.basalt` paths (`models/model.basalt`) before spawning `basalt serve`, parses `unknown argument: --xxx` errors with one-click flag removal + restart, and detects `--max-context N needs X MiB, Y MiB available` OOM errors with one-click step-down context or vision-disable + retry.
- Real-time GPU/RAM/concurrency telemetry, active models & processes management (hot unload / per-PID stop / stop all), ANSI-stripped `stdout`/`stderr` log stream (5,000-line ring buffer) with accessible **Live log console** | **Environment & Doctor** sub-tabs.
- **System Tray:** optional minimize-to-tray keeping Basalt alive, with dynamically localized menu (`Show Basalt Desktop`, `Stop server`, `Quit`) and reactive status tooltip.

### 10. Multi-Language Support (7 Languages)
Auto-detects the OS language on first run and switches immediately from the **header**, **Setup Wizard**, or **Environment & Doctor** — updating the Rust **System Tray** in real time. Non-default locale chunks (`7.8–9.0 kB` each) are lazy-loaded on demand.

| Code | Language | WiX (`.msi`) | NSIS (`.exe`) | App UI & Tray |
| --- | --- | --- | --- | --- |
| `es` | Español | `es-ES` | `Spanish` | Yes (default) |
| `en` | English | `en-US` | `English` | Yes (lazy chunk) |
| `fr` | Français | `fr-FR` | `French` | Yes (lazy chunk) |
| `de` | Deutsch | `de-DE` | `German` | Yes (lazy chunk) |
| `pt` | Português (BR) | `pt-BR` | `PortugueseBR` | Yes (lazy chunk) |
| `ja` | 日本語 | `ja-JP` | `Japanese` | Yes (lazy chunk) |
| `zh` | 简体中文 | `zh-CN` | `SimpChinese` | Yes (lazy chunk) |

---

## Requirements

### Running Basalt Desktop
- A local **[Basalt](https://github.com/jesdga95/basalt)** binary (`basalt` / `basalt.exe`).
- A compatible NVIDIA GPU (e.g., Blackwell RTX 50 series / DGX Spark) and CUDA 13-capable driver (verifiable in the Setup Wizard and **Environment & Doctor**).
- Python 3.10+ (for `basalt serve`; not needed for downloading `.basalt` models).
- On Windows: WebView2 Runtime (preinstalled on Windows 11).

### Building from Source
- **Node.js** 20+ and **npm** 10+
- **Rust** stable (`rustup`) with `cargo`, `rustfmt`, and `clippy`
- **Windows:** Visual Studio Build Tools (C++)
- **Linux (Ubuntu/Debian):** `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libgtk-3-dev`, `libssl-dev`, `patchelf`, `pkg-config`
- **macOS:** Xcode Command Line Tools

---

## Installation

Native installers are published automatically to GitHub Releases on every `v*.*.*` tag:

| Operating System | Formats | Notes |
| --- | --- | --- |
| **Windows (x64)** | `.msi` (`es-ES`, `en-US`, `fr-FR`, `de-DE`, `pt-BR`, `ja-JP`, `zh-CN`) & `.exe` (NSIS) | NSIS uses `installMode: "both"` (choose current user / all users, install directory, and language selector across all 7 languages) |
| **Linux (x64)** | `.AppImage` & `.deb` | Declares WebKitGTK 4.1 & AppIndicator3 dependencies; guided 6-step Setup Wizard runs on first launch |
| **macOS** | `.dmg` | macOS 11.0+; guided 6-step Setup Wizard runs on first launch |

Every release includes `SHA256SUMS.txt` for artifact integrity verification.

---

## Quick Start

1. Launch **Basalt Desktop** and complete the **6-step Setup Wizard** (pick workspace directory, inspect GPU/VRAM, check Python & CUDA 13, choose a starter profile).
2. If you do not have a `.basalt` pack yet, open **HF Models**, select or search a repository, and download it into your models folder.
3. Fine-tune context length, KV cache, MoE offload, or custom flags in **Configurator** (or pick a preset in **Profiles** and star it for the top bar).
4. Click **Launch** — the app switches to **Monitor & Logs** showing live `/health` progress and logs.
5. Once status hits **Ready**, test inference and `tok/s` / `prefill` in **Chat**, or open **Agents** to launch Claude Code, OpenCode, Hermes, Codex, or other coding CLIs directly against Basalt.

---

## Architecture & Project Structure

```mermaid
flowchart LR
    subgraph UI["Frontend (React 19 + TS + Tailwind v4 · Lazy-Loaded)"]
        Config["Configurator\nForm ↔ JSON ↔ CLI"]
        Chat["Chat\ntok/s · prefill · TTFT"]
        HF["HF Models"]
        Agents["Agents"]
        Profiles["Profiles & ★ Favorites"]
        Diag["Environment & Doctor"]
        Monitor["Monitor & Logs"]
        Wizard["6-Step Setup Wizard"]
        I18n["i18n (7 locales, lazy)"]
        Store["Zustand Slices\nconfig · profile · server\nwizard · updater · chat"]
    end

    subgraph Backend["Backend Rust (Tauri v2 · 51 IPC commands)"]
        CM["config_manager.rs\nSettings, profiles, JSON v2"]
        PM["process_manager.rs\nserve, doctor, probe, Job Object / PGID"]
        SI["system_inspector.rs\nGPU, CUDA 13, Python, RAM, disk"]
        CH["chat_manager.rs\nSSE streaming, Vision, tok/s & prefill"]
        UP["updater.rs\nEngine updates, backup & restart"]
        HFM["hf_manager.rs\nreqwest + rustls (.part resume)"]
        CV["converter.rs\ntools/convert/convert.py runner"]
        AM["agents_manager.rs\nCLI detection & isolated JSON"]
        HC["healthcheck.rs\nByte-safe HTTP/1.1 (/health)"]
        PL["platform.rs\nShared HTTP, loopback & I/O helpers"]
        TR["tray.rs\nLocalized System Tray"]
    end

    Store <--> CM
    Store <--> PM
    Store <--> SI
    Store <--> UP
    Chat <--> CH
    HF <--> HFM
    Agents <--> AM
    Store <--> HC
    PM --> Basalt["basalt serve / doctor / probe"]
    HFM --> Hub["Hugging Face Hub API"]
    UP --> GH["GitHub Releases (jesdga95/basalt)"]
    CH --> Basalt
    AM --> CLIs["Claude / OpenCode / Hermes / Codex / Pi / Qwen / Aider / Goose"]
    PM --> TR
```

```text
basalt-desktop/
├── .github/
│   ├── ISSUE_TEMPLATE/         # bug_report.yml & feature_request.yml
│   └── workflows/              # ci.yml & release.yml
├── docs/screenshots/           # Captured UI screenshots (1440×900)
├── public/basalt-desktop.svg   # Vector app logo
├── src/                        # React 19 + TypeScript frontend
│   ├── components/
│   │   ├── layout/             # AppShell sidebar, SettingsModal & CommandPalette (Ctrl+K)
│   │   └── ui/                 # shadcn/ui primitives + reusable PathField
│   ├── features/
│   │   ├── agents/             # Coding agents detection, JSON preview & terminal launcher
│   │   ├── chat/               # Live SSE chat with Vision, multi-session & tok/s telemetry
│   │   ├── configurator/       # 5 tabs, JsonHighlightEditor & CliPreviewBar
│   │   ├── diagnostics/        # Paths, language, updater, doctor, probe & flags
│   │   ├── models/             # Universal HF downloader & ConvertPanel (convert.py)
│   │   ├── monitor/            # /health status, OOM/flag fixes, chart & ANSI-clean logs
│   │   ├── profiles/           # CRUD, ★ Favorites, import/export .json
│   │   └── setup/              # 6-step cross-platform Setup Wizard (modular steps/)
│   ├── i18n/                   # Spanish base + lazy-loaded en/fr/de/pt/ja/zh chunks
│   ├── lib/                    # Tauri IPC wrappers, appearance, modelSwitch & helpers
│   ├── schemas/                # Zod v2 schema (.passthrough), CLI tokenizer & tests
│   ├── stores/                 # Zustand slices: config, profile, server, wizard, updater, chat
│   └── types/                  # TypeScript contracts mirrored with Rust serde structs
└── src-tauri/                  # Tauri v2 Rust backend
    ├── capabilities/           # Minimal window permission manifest
    ├── icons/                  # PNG, ICO & ICNS app icons
    └── src/
        ├── commands/mod.rs     # 51 IPC commands exposed to the frontend
        ├── agents_manager.rs   # Cross-platform agent detection & isolated configs
        ├── chat_manager.rs     # Rust SSE streaming, Vision + timings (+ tests)
        ├── config_manager.rs   # Settings, auto-detect, JSON v2, profiles (+ tests)
        ├── converter.rs        # Basalt tools/convert/convert.py runner (+ tests)
        ├── healthcheck.rs      # Byte-safe HTTP/1.1 /health client (+ tests)
        ├── hf_manager.rs       # Universal HF search, source & .basalt downloads (+ tests)
        ├── models.rs           # Shared serde structs
        ├── platform.rs         # Shared HTTP client, User-Agent, loopback, no-window & BufWriter
        ├── process_manager.rs  # Zombie-free process lifecycle, doctor & probe (+ tests)
        ├── system_inspector.rs # GPU, CUDA 13, Python, RAM & disk inspection (+ tests)
        ├── tray.rs             # Dynamically localized System Tray (+ tests)
        └── updater.rs          # Basalt engine release updater & rollback (+ tests)
```

---

## Security & Reliability

- **No secrets in JSON:** `api-key` and `api-key-file` are rejected by both Zod validation and `config_manager.rs`; pass them only via CLI arguments.
- **Ephemeral credentials:** HF tokens stay strictly in memory; agent launch scripts use unique UUID filenames, include UTF-8 BOM on Windows PowerShell 5.1, and delete themselves immediately after exporting env vars.
- **No shell injection:** `basalt`, `basalt-probe`, `taskkill`, `nvidia-smi`, `python`, `nvcc`, and `tar` are spawned with vectorized arguments and no shell (and `CREATE_NO_WINDOW` on Windows).
- **Path traversal & symlink protection:** strict validation on profile IDs, workspace paths, HF repo slugs/file paths, and updater staging copies (symlinks ignored, user `models/`/`.venv`/`configs`/`basalt_config*.json` skipped).
- **Trusted update origins:** the engine updater only accepts downloads from `https://github.com/` and `https://objects.githubusercontent.com/`, verifies non-empty exact byte size and presence of `bin/basalt(.exe)`, and rolls back `bin/` on copy errors.
- **Byte-safe chunked HTTP:** `healthcheck.rs` decodes `Transfer-Encoding: chunked` on raw bytes before UTF-8 conversion to prevent panics on split multi-byte characters.
- **Restrictive CSP & zombie-free cleanup:** WebView allows only `127.0.0.1:*` / `localhost:*` connections; external network I/O stays in Rust. Child process trees are cleaned up via Windows Job Objects (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) and Unix process groups (`SIGTERM` → `SIGKILL`).

---

## Local Development & Validation

```bash
# Install frontend dependencies
npm ci

# Web preview (safe degradation outside Tauri runtime)
npm run dev

# Run the native Tauri desktop app in dev mode
npm run tauri dev

# Full validation suite matching CI
npm run lint
npm run typecheck
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml

# Build native installers for your OS
npm run tauri build
# Explicit Windows example:
npm run tauri build -- --bundles msi,nsis
```

---

## CI/CD & Releases

- **`ci.yml`:** runs on every `push` to `main` and `pull_request` (Node 24 actions: `actions/checkout@v6`, `actions/setup-node@v6`) — frontend lint, typecheck, Vitest (`26` tests), Vite production build (code-split by tab and locale), plus `cargo fmt --check`, `cargo clippy -D warnings`, and `cargo test` (`49` tests) on `ubuntu-latest`, `windows-latest`, and `macos-latest`.
- **`release.yml`:** on `v*.*.*` tags (or manual dispatch), creates a release, builds native installers via `tauri-apps/tauri-action@v0` across **Windows**, **Ubuntu 22.04**, and **macOS**, uploads **`SHA256SUMS.txt`**, and automatically publishes the release (`gh release edit "$TAG" --draft=false --latest`).

---

## FAQ

<details>
<summary><strong>Does the "Update" button update Basalt Desktop or the Basalt engine?</strong></summary>

It checks and updates the **Basalt inference engine** (`jesdga95/basalt`) by comparing `basalt --version` with the latest GitHub Release, replacing engine files safely with backup/rollback while preserving your models and configs, and restarting the server if it was running.
</details>

<details>
<summary><strong>I upgraded from Basalt GUI — where are my old settings and profiles?</strong></summary>

The Tauri app identifier changed from `io.github.basalt-gui.desktop` to `io.github.ivanheral.basalt-desktop`. Copy your existing `settings.json` and `profiles/` folder from the old `app_data_dir` into the new one to keep them.
</details>

<details>
<summary><strong>Do I need Python or <code>huggingface_hub</code> to download models?</strong></summary>

No. The **HF Models** downloader is implemented natively in Rust with `reqwest` + `rustls-tls`. Python is only needed when running `basalt serve`.
</details>

<details>
<summary><strong>What happens if a Basalt server is already running on port 8080?</strong></summary>

Basalt Desktop leaves it untouched and displays an **`External · Ready`** badge in **Monitor & Logs** with live `/health` status, model name, and context length.
</details>

<details>
<summary><strong>Why is the Chat tab powered by Rust instead of browser <code>fetch()</code>?</strong></summary>

Routing SSE streams through Rust avoids CORS errors when `cors-origin` is not configured, safely attaches `--api-key`, enables instant cancellation, and captures accurate `TTFT`, `prefill`, and `decode tok/s` timestamps using `std::time::Instant`.
</details>

---

## Resumen en español

**Basalt Desktop** es una aplicación de escritorio open-source y multiplataforma (**Tauri v2 + Rust + React 19 + TypeScript + Tailwind v4**) diseñada para gestionar de principio a fin el motor de inferencia local **[Basalt](https://github.com/jesdga95/basalt)**.

- **Asistente inicial multi-paso (6 etapas):** selección de workspace (`models/` y `configs/`), detector real de GPU (`nvidia-smi` / Blackwell / aviso Apple Silicon), comprobación de Python 3.10+ y CUDA 13 / `cuBLAS 13`, perfil sugerido según VRAM y resumen final.
- **Configurador total (`Formulario ↔ JSON v2 ↔ CLI`):** validación Zod en vivo, resaltado JSON con soporte de comentarios `//`, campos arbitrarios y flags CLI extra.
- **Chat en vivo:** streaming SSE desde Rust (sin CORS) con métricas de **decode (`tok/s`)**, **prefill (`tok/s`)**, **TTFT (`ms`)**, tokens/caché y bloques de razonamiento (`reasoning_content`) desplegables.
- **Modelos HF y Agentes:** descargador nativo `.basalt` con reanudación `.part` por HTTP `Range` y lanzador seguro en terminal para Claude Code, OpenCode, Hermes Agent, Codex CLI, Pi Agent, Qwen Code, Aider y Goose.
- **Actualizador del motor Basalt:** botón de aviso en la cabecera y tarjeta en *Entorno y Doctor* que descarga la última release oficial, respalda `bin/`, protege tus modelos/configs y reinicia el servidor automáticamente.
- **7 idiomas** en instaladores Windows (`.msi` y `.exe` NSIS `installMode: "both"`), app (con carga diferida por idioma) y menú/tooltip de la bandeja del sistema: `es`, `en`, `fr`, `de`, `pt-BR`, `ja`, `zh-CN`.

Consulta [CONTRIBUTING.md](CONTRIBUTING.md) y [CHANGELOG.md](CHANGELOG.md) para más detalles.

---

## Contributing

Contributions, bug reports, and feature ideas are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and use the templates in `.github/ISSUE_TEMPLATE/`.

---

## Discovery Topics

```text
basalt basalt-desktop local-llm llm-inference llm-server tauri tauri-v2 rust react typescript tailwindcss nvidia-blackwell cuda huggingface openai-compatible claude-code opencode hermes-agent cross-platform open-source
```

---

## License

Released under the [MIT License](LICENSE).
