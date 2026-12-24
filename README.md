<div align="center">

<img src="public/basalt-desktop.svg" alt="Basalt Desktop logo" width="88" height="88" />

# Basalt Desktop

**Open-source, minimalist, cross-platform desktop control center for configuring, updating, chatting with, and monitoring the local [Basalt](https://github.com/jesdga95/basalt) LLM inference engine.**

*Local LLM Server Manager · NVIDIA Blackwell · CUDA 13 · `basalt_config.json` v2 · Agentic Chat (Vision, Drag & Drop, Tool Calling) · Hugging Face `.basalt` Downloader · AI Coding Agents Launcher*

[English](#-what-is-basalt-desktop) · [Español](#-resumen-en-español)

[![CI](https://github.com/ivanheral/basalt-desktop/actions/workflows/ci.yml/badge.svg)](https://github.com/ivanheral/basalt-desktop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ivanheral/basalt-desktop?include_prereleases&sort=semver)](https://github.com/ivanheral/basalt-desktop/releases/latest)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Backend-Rust-000000?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![React 19](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![OS](https://img.shields.io/badge/OS-Windows%20%7C%20Linux%20%7C%20macOS-4b5563)](#-installation)
[![Languages](https://img.shields.io/badge/Languages-7-F2662B)](#-9-multi-language-support-7-languages)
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

Its minimalist interface is designed exclusively around the **official Basalt logo palette** (`basalt-mark.svg` and `favicon.svg`): volcanic slate stones (`#0E1114`, `#222A31`, `#2C353E`, `#3A4550`, `#6B7782`, `#7C8893`, `#8E9AA5`) and the ember core gradient (`#FFC566`, `#F2662B`, `#C9461C`).

1. **Guides first-time setup** across Windows, Linux, and macOS with a 6-step wizard that prepares folders, detects GPUs, checks Python and CUDA 13 / `cuBLAS 13`, and suggests a starter profile.
2. **Downloads and manages `.basalt` packs** directly in pure Rust with pause/resume support, live SHA-256 verification progress (`%` and `MB/s`), safe `HTTP 416` handling, and complete/incomplete local file deletion.
3. **Configures every parameter** of `basalt_config.json` v2 through a clean **form-only interface** with **93 built-in parameter tooltips**, zero-dependency TypeScript validation, **Save / Save as…**, CLI command preview, and real `basalt --list-flags` checks.
4. **Chats live with the loaded model** through a CORS-free Rust SSE stream with **Agent mode** (local tool calling with permission prompts + inline SVG rendering), **Vision image attachments via native drag & drop**, and live **decode `tok/s`**, **prefill `tok/s`**, **TTFT**, and thinking blocks.
5. **Updates the Basalt engine safely** from GitHub Releases with `bin/` backup/rollback, `.git` checkout protection, automatic `uv sync` when `uv.lock` changes, and user-data preservation.
6. **Keeps everything in one collapsible sidebar** with **direct sidebar Profiles**, **Command Palette (`Ctrl+K`)**, **Settings modal (`Ctrl+,`)**, **coding agents launcher** (isolated configs, untouched globals), **live throughput area chart**, **minimalist telemetry**, **log-only console**, and a localized system tray.

---

## Why Use Basalt Desktop?

| Manual CLI Workflow | With Basalt Desktop |
| --- | --- |
| Hand-editing `basalt_config*.json` and discovering mistakes on startup | Clean form-only Configurator with **93 tooltips** and zero-dependency TypeScript validation |
| Guessing whether Python, drivers, `uv.lock`, or `cuBLAS 13` are mismatched | **6-step Setup Wizard**, normalized `uv.lock` `.venv` matcher, `basalt doctor --json`, and one-click `uv sync` |
| Maintaining separate `.bat` / `.sh` scripts per model or engine fork | **Direct sidebar Profiles** with per-profile `executable` & `pythonPath` overrides and **Save as…** |
| Manually downloading & extracting new `jesdga95/basalt` releases | One-click **Update & Restart** button with backup/rollback and `.git` checkout protection |
| Running scripts to fetch multi-GB `.basalt` packs and verify integrity | Native Rust **Models** downloader with `.part` HTTP `Range` resume, live **SHA-256** progress, and local cleanup |
| Writing curl commands or fighting browser CORS to test Vision / tool calling | Minimalist **Chat** tab with Rust SSE streaming, **native drag & drop images**, **Agent mode**, and `tok/s` telemetry |
| Killing orphaned `basalt.exe` / Python / `basalt-vision` processes | Automatic process-tree cleanup (**Windows Job Object** / **Unix process group `-pgid`**) |
| Configuring env vars by hand for coding CLIs | **Agents** tab launches installed CLIs pointed at Basalt without modifying global JSON configs |

---

## Screenshots

> Captured directly from the `v0.6.1` production frontend build (`vite preview`, English UI at `1440×900`) using the official Basalt logo palette (`#0E1114` / `#222A31` / `#2C353E` / `#F2662B` / `#FFC566`). Views that inspect local binaries, Hugging Face APIs, or saved profiles populate automatically inside the Tauri desktop runtime.

| Configurator (Form-only, Tooltips & Save As) | 6-Step Cross-Platform Setup Wizard |
| --- | --- |
| ![Basalt Desktop Configurator](docs/screenshots/configurator.png) | ![Basalt Desktop Setup Wizard](docs/screenshots/setup-wizard.png) |

| Minimalist Chat (Agent, Params & Drag & Drop) | Global Settings Modal (`Ctrl+,`) |
| --- | --- |
| ![Basalt Desktop Chat](docs/screenshots/chat.png) | ![Basalt Desktop Settings](docs/screenshots/settings.png) |

| Monitor (Area `tok/s` Chart & Live Log) | Environment & Doctor (`basalt doctor` & Auto-Tuning) |
| --- | --- |
| ![Basalt Desktop Monitor](docs/screenshots/monitor.png) | ![Basalt Desktop Environment and Doctor](docs/screenshots/diagnostics.png) |

| Models (Local `.basalt`/`.part` Manager & HF Search) |
| :---: |
| ![Basalt Desktop Models](docs/screenshots/hf-models.png) |

---

## Full Feature Breakdown

### 1. Multi-Step Cross-Platform Setup Wizard
Opens automatically on first launch (`!setupCompleted`) across **Windows, Linux, and macOS** — and can be re-opened anytime from **Settings → Setup wizard**:
1. **Welcome:** language selector, detected OS/architecture, CPU thread count, and runtime mode.
2. **Paths & Workspace:** choose the base workspace directory (creates `models/` and `configs/` safely without overwriting existing files), inspect live free disk space, pick `.basalt` models folder, `basalt` binary, Python `.venv`, and optional `basalt-probe`.
3. **GPU & Hardware Detector:** real `nvidia-smi` inspection (GPU model, VRAM, driver, compute capability, **Blackwell `sm_100`/`sm_120`** compatibility, plus Apple Silicon / Metal info on macOS), system RAM (`vm_stat` on macOS), free disk space, and automatic profile recommendation.
4. **Python & CUDA 13 Check:** verifies Python 3.10+ (skipping Windows Store stubs), NVIDIA driver CUDA level, `cublas64_13.dll` / `libcublas.so.13`, and `nvcc`; displays copyable OS-specific install commands, download links, opt-in **Install** buttons with live output (when `winget`, `brew`, or Linux `pip` is available, always requiring explicit confirmation), and one-click `basalt doctor`. *(Never installs privileged software silently.)*
5. **Preferences & Starter Profile:** recommended starter preset, default host/port (warns on `0.0.0.0` without `--api-key`), minimize-to-tray toggle, and preview of detected coding agents.
6. **Summary:** saves `installRoot` and `setupCompleted: true`, with a shortcut straight to **Models**.

### 2. Form-Only Configurator with Tooltips & Sidebar Profiles
Streamlined, full-width form experience with **Save**, inline **Save as…** (new profile name + optional description), collapsible **CLI command** bar, and **`InfoTooltip` icons on all 93 parameters** (accessible via hover or keyboard focus, zero extra dependencies):
- **Models (progressive disclosure):** detected `.basalt` selector, `alias`, `max-context` presets (`8K`–`1M`), `gpu` dropdown, `kv`, and `vision`. Multi-GPU fields (`gpu-mode`, `gpu-share`) appear when relevant; `idle-sleep` hides on Windows and macOS; `max-running`, `kv-pool`, `kv-resident`, `idle-unload`, `min-free-vram-mib`, `media-cache`, `fit-max-tokens`, and `grammar` live inside **Advanced memory & engine settings**. Real `basalt --list-flags` checks warn when switching models or binaries.
- **Hardware & MoE:** `pool-workers` (with `basalt-probe` auto-tune button), `pool-affinity`, `expert-cache`, MoE offload (`resident-experts`, `resident-budget-gib`, `mmap-experts`, `resident-cpu-experts`, `peer-exclusive`), VRAM/RAM/peer reserves, n-gram table (`ple-io`, `ple-row-cache`), prefill chunking, adaptive swaps, speculative decoding (`spec`, `drafter`, `suffix-draft`, `mtp-window`, `relaxed-drafting`), `expert-profile-save`, and disk conversation cache.
- **Server & API:** `host`, `port`, `web-host`/`web-port`, `health-loading` (`200`/`503`), `max-loaded-models`, `max-queue`, `queue-timeout`, `stall-seconds`, `max-payload-mib`, `cors-origin`, `allowed-host`, `session-headers`, `totals-file`, `more-samplers`, `gbnf-grammar`, `open`, `lazy`, `debug`, and `request-lines`.
- **Sampling & Thinking:** `reasoning-effort`, `reasoning-budget-tokens`, `reasoning-wrap-up`, `thinking-loop-tokens`, `thinking-max-codeblocks`, `answer-room`, `script-filter`, `force-call-on-reopen`, default sampling (`temperature`, `thinking-temperature`, `top-p`, `top-k`, `min-p`, penalties, `seed`), and extended samplers (`tfs`, `typical`, `top-a`, `xtc-*`, `dynatemp-*`, `smoothing-*`).
- **Advanced / Custom:** arbitrary key-value editor for `engine`, `server`, `models[i]`, or root (passthrough preserved), plus **Extra CLI Arguments** with quick chips (`--api-key`, `--api-key-file`, `--debug`, `--stats`, `--reproducible`, `--decode-timing`, `--trace-ring`).
- **Zero-dependency validation:** Zod has been removed and replaced with strict TypeScript rules in `basaltConfig.ts`, shrinking the main bundle from `~502 kB` to `~465 kB`.
- **Direct Sidebar Profiles:** no dedicated Profiles page or Favorites bar — all saved profiles appear directly inside the collapsible left sidebar (click to load into Configurator, compact **Import JSON** button, unsaved indicator dot, and confirmed deletion of the JSON file from disk).

### 3. Minimalist Agentic Chat (`tok/s`, `prefill`, Vision & Native Drag & Drop)
- **Distraction-free header:** model selector, status dot, and **only `Agent` and `Params` controls** (plus the workspace folder button when Agent mode is enabled).
- **Native image drag & drop (`dragDropEnabled: false`):** drags directly from Windows Explorer, macOS Finder, Linux file managers, or a browser onto the chat area with a dashed drop overlay and extension fallback (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.avif`). A global `window` drag/drop guard prevents stray drops outside the chat from navigating the WebView to `file:///`.
- **Agent mode (local tool calling):** exposes `get_system_status`, `list_files`, `read_file`, `search_text`, `write_file`, and `run_command`. Read/search tools run automatically; **`write_file` and `run_command` always require explicit user approval (`Allow` / `Deny`)** and show exact target paths and execution results. Supports inline rendering & download of valid ```` ```svg ```` blocks (since Basalt does not expose `/v1/images`).
- **CORS-free Rust SSE streaming:** routes `/v1/chat/completions` through `reqwest` (`rustls-tls`), attaches `--api-key`, supports instant cancellation, measures high-resolution `std::time::Instant` timings, renders collapsible `reasoning_content` blocks, and shows the compact telemetry strip (**Decode `tok/s`**, **Prefill `tok/s`**, **TTFT**, **Tokens + cache hits**).
- **Session privacy & param persistence:** chat messages live strictly in memory (always starting empty on restart), while chat parameters persist in `basalt-desktop-chat-params-v1` (legacy `basalt-desktop-chat-v2` / `v1` keys are automatically cleaned up).

### 4. Models Manager & Universal Hugging Face Downloader (`Models`)
- **Local models manager:** lists both complete `.basalt` packs and incomplete downloads (`.part` / `.tmp`) with filter pills (`All`, `Complete`, `Incomplete`), one-click **Use** in Configurator, folder reveal, and confirmed permanent disk deletion.
- **Smart Hugging Face search:** searches **any** repo (with optional `.basalt` filter toggle) or inspects `owner/repo` slugs and URLs directly.
- **Pure Rust, resumable & verified:** `reqwest` + `rustls-tls` + 4 MiB SHA-256 hashing (`opt-level = 3` in dev so multi-GB packs verify quickly), live `SHA-256 · XX.X% · XX.X MB/s` progress, cancel support, and safe `HTTP 416` handling (`Content-Range`, `X-Linked-Size`, and `GET Range: bytes=0-0` before ever discarding a `.part` file).

### 5. Installed AI Coding Agents Launcher (`Agents`)
- **Shows only installed agents** detected across `PATH` and standard user locations (`~/.local/bin`, `%APPDATA%\npm`, `~/.bun/bin`, `~/.opencode/bin`, `~/.nvm/versions/node/*/bin`, `/home/linuxbrew/.linuxbrew/bin`, `/opt/homebrew/bin`, etc.): **Claude Code**, **OpenCode**, **Hermes Agent**, **Codex CLI**, **Pi Agent**, **Qwen Code**, **Aider**, and **Goose**.
- **Isolated JSON configs without touching global settings:** generates dedicated config files under `runtime/agents/<id>/` with **zero raw secrets on disk** (env-var references + `Command::env`). On Linux, `.sh` wrapper scripts (`0o700`) never embed `KEY`/`TOKEN` values; on macOS, `0o700` self-deleting scripts hand off cleanly to `Terminal.app`.
- **Offline-aware launching & inspection:** inline warning with **Start & launch** vs. **Launch only**, **View JSON** preview, **Open folder**, per-agent remembered `workingDir`, and copyable masked command preview.

### 6. Monitor, Actionable Diagnostics & System Tray
- **Minimalist Live Throughput (`tok/s`) Area Chart:** strictly **in-memory** (resets cleanly on every app restart), renders **area-only** using the official Basalt ember gradient (`#C9461C` → `#F2662B` → `#FFC566`) and slate (`#8E9AA5`), stays **visible at zero** after clicking the 1-click trash button, supports per-model filtering, and exports **CSV/JSON**.
- **Compact Live Telemetry:** single sleek card displaying `Driver`/`CUDA`, live generation state (`tok/s`), GPU rows (`%`, VRAM bar, `°C`, `W`, SM/Mem clocks, PCIe link, RX/TX, H2D, throttle), RAM, CPU, disk read, slots (`running/queued`), and uptime.
- **Log-Only Live Console:** distraction-free terminal output with automatic scroll (pauses when scrolling up and resumes at bottom) — no filter toolbar clutter.
- **Actionable Startup Error Recovery:** detects and offers one-click fixes for `unknown argument: --xxx`, `--max-context` OOM errors (step-down context / disable vision), models with no vision projector (`--vision`), unsupported architectures (switch binary / open Models), `uv.lock` mismatches (safe `sync_python_env` command to run `uv sync` and retry), missing `.basalt` files, and busy ports.
- **Environment & Doctor sub-tab:** `basalt doctor --json` (with legacy text fallback), `basalt-probe` CPU auto-tuning, `basalt config check`, and `basalt --list-flags`.
- **System Tray:** optional minimize-to-tray with dynamically localized menu (`Show Basalt Desktop`, `Stop server`, `Quit`) and reactive status tooltip.

### 7. Global Settings Modal (`Ctrl+,`) & Command Palette (`Ctrl+K`)
- **Collapsible left sidebar (`208px` ↔ `56px`)** hosting the 5 main views + direct **Profiles** list.
- **Command Palette (`Ctrl+K` / `⌘K`):** instant jump to sections, saved profiles, **Settings**, **`basalt doctor`**, and server controls.
- **Persistent Settings modal (`Ctrl+,` / `⌘,`):** **Theme** (`Dark / Light`), **Density** (`Normal / Compact`), **Language** (instant UI + tray switch), **Minimize to tray**, **Local paths**, **Setup wizard**, and **Engine / Desktop Updates**.
- **One-click clear consistency:** trash actions that clear in-memory data (logs, throughput chart, in-memory model entry) execute in **1 click** without confirmation dialogs; permanent disk deletions (`.basalt`/`.part` files and saved profile JSON files) keep two-step confirmation.

### 8. One-Click Basalt Engine Updater (with `.git` & `uv.lock` Safety)
- Checks `basalt --version` against `https://api.github.com/repos/jesdga95/basalt/releases/latest`.
- **Refuses to overwrite `.git` source checkouts** (prevents clobbering custom branches or PR builds).
- Verifies download size and `bin/basalt(.exe)` presence, backs up `bin/` with **automatic rollback on error**, skips user `models/`, `.venv/`, `configs/`, `*.basalt`, `*.prof`, and `basalt_config*.json`, automatically runs **`uv sync`** if `uv.lock` changes and `.venv` exists, and **restarts the server** if it was running.
- Across builds, `resolve_python_for_executable` matches normalized CRLF/LF `uv.lock` hashes across own, configured, sibling, and home-root `.venv` directories automatically.

### 9. Multi-Language Support (7 Languages)
Auto-detects OS language on first run and switches live from **Settings** or the **Setup Wizard** — updating the Rust **System Tray** immediately. Non-default locale chunks (`16–19 kB` uncompressed / `6.5–7.7 kB` gzip) load lazily on demand.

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
| **Windows (x64)** | `.msi` & `.exe` (NSIS) | NSIS uses `installMode: "both"` (choose current user / all users, install directory, and language selector across all 7 languages) and prompts interactively on uninstall whether to also delete configurations/profiles and `.basalt`/`.part`/`.tmp` model files (defaulting to **No** for both). |
| **Linux (x64)** | `.AppImage` & `.deb` | Declares WebKitGTK 4.1 & AppIndicator3 dependencies. On Wayland + NVIDIA, launch with `WEBKIT_DISABLE_DMABUF_RENDERER=1` if you see a blank or flickering window |
| **macOS (arm64)** | `.dmg` | macOS 11.0+ (remote Basalt / CUDA client mode; not code-signed/notarized yet — if Gatekeeper blocks first open, run `xattr -cr "/Applications/Basalt Desktop.app"`) |

Every release includes `SHA256SUMS.txt` for artifact integrity verification.

---

## Quick Start

1. Launch **Basalt Desktop** and complete the **6-step Setup Wizard** (pick workspace directory, inspect GPU/VRAM, check Python & CUDA 13, choose a starter profile).
2. If you do not have a `.basalt` pack yet, open **Models**, search a repository, and download it into your models folder.
3. Adjust context length, KV cache, MoE offload, or custom flags in **Configurator** (hover or focus any `i` icon for tooltips), then use **Save** or **Save as…** to manage profiles right in the left sidebar.
4. Click **Launch** — Basalt Desktop monitors `/health`, live throughput (`tok/s`), compact GPU telemetry, and logs under **Monitor**.
5. Once status hits **Ready**, chat with **Vision** (drag & drop images directly) or **Agent** mode in **Chat**, or launch coding CLIs from **Agents**.

---

## Architecture & Project Structure

```mermaid
flowchart LR
    subgraph UI["Frontend (React 19 + TS + Tailwind v4 · Lazy-Loaded)"]
        Config["Configurator\nForm-only + 93 Tooltips"]
        Chat["Chat\nAgent · Vision · Drag & Drop"]
        Models["Models\nLocal + HF Downloader"]
        Agents["Agents"]
        Monitor["Monitor\nArea Chart · Telemetry · Log"]
        Diag["Environment & Doctor"]
        Wizard["6-Step Setup Wizard"]
        I18n["i18n (7 locales, lazy)"]
        Store["Zustand Slices\nconfig · profile · server\nwizard · updater · chat · throughput"]
    end

    subgraph Backend["Backend Rust (Tauri v2 · 53 IPC commands)"]
        CM["config_manager.rs\nSettings, profiles, local models"]
        PM["process_manager.rs\nserve, doctor, probe, uv.lock matcher"]
        SI["system_inspector.rs\nGPU, CUDA 13, Python, RAM, disk"]
        CH["chat_manager.rs\nSSE streaming, Vision, tool_calls"]
        AT["agent_tools.rs\nSandboxed chat agent tools"]
        UP["updater.rs\nEngine updates, .git guard & uv sync"]
        HFM["hf_manager.rs\nreqwest + rustls, SHA-256 & 416 safe"]
        AM["agents_manager.rs\nCLI detection & isolated JSON"]
        HC["healthcheck.rs\nByte-safe HTTP/1.1 (/health, /metrics)"]
        PL["platform.rs\nShared HTTP, loopback & 4 MiB SHA-256"]
        TR["tray.rs\nLocalized System Tray"]
    end

    Store <--> CM
    Store <--> PM
    Store <--> SI
    Store <--> UP
    Chat <--> CH
    Chat <--> AT
    Models <--> HFM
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
├── public/basalt-desktop.svg   # Official hexagonal Basalt logo
├── src/                        # React 19 + TypeScript frontend
│   ├── components/
│   │   ├── layout/             # AppShell (sidebar + Profiles), SettingsModal & CommandPalette
│   │   └── ui/                 # Minimalist UI primitives styled with official Basalt tokens
│   ├── features/
│   │   ├── agents/             # Coding agents detection, JSON preview & terminal launcher
│   │   ├── chat/               # Minimalist SSE chat: Agent mode, Vision drag & drop, SVG preview
│   │   ├── configurator/       # 5 form tabs, InfoTooltip, paramTooltips (93) & CliPreviewBar
│   │   ├── diagnostics/        # Environment summary, doctor, probe & flags
│   │   ├── models/             # Local .basalt/.part manager & universal HF downloader
│   │   ├── monitor/            # Status, recovery banners, area tok/s chart, telemetry & log
│   │   └── setup/              # 6-step cross-platform Setup Wizard (modular steps/)
│   ├── i18n/                   # Spanish base + lazy-loaded en/fr/de/pt/ja/zh chunks
│   ├── lib/                    # Tauri IPC wrappers, appearance, modelSwitch & platform utils
│   ├── schemas/                # Zero-dependency TypeScript config validator & CLI tokenizer
│   ├── stores/                 # Zustand slices: config, profile, server, wizard, updater, chat, throughput
│   └── types/                  # TypeScript contracts mirrored with Rust serde structs
└── src-tauri/                  # Tauri v2 Rust backend
    ├── capabilities/           # Minimal window permission manifest
    ├── icons/                  # PNG, ICO & ICNS app icons
    ├── Info.plist              # macOS AppleEvents, Desktop & Documents usage descriptions
    └── src/
        ├── commands/mod.rs     # 53 IPC commands exposed to the frontend
        ├── agent_tools.rs      # Workspace-scoped chat agent tools (+ XDG user-dirs)
        ├── agents_manager.rs   # Cross-platform agent detection & isolated configs
        ├── chat_manager.rs     # Rust SSE streaming, Vision, tool_calls + timings (+ tests)
        ├── config_manager.rs   # Settings, auto-detect, local model cleanup, profiles (+ tests)
        ├── healthcheck.rs      # Byte-safe HTTP/1.1 /health, /v1/status & /metrics (+ tests)
        ├── hf_manager.rs       # Universal HF search, .part resume, live SHA-256 (+ tests)
        ├── models.rs           # Shared serde structs
        ├── platform.rs         # Shared HTTP client, loopback, no-window & 4 MiB SHA-256
        ├── process_manager.rs  # Zombie-free lifecycle, uv.lock venv match, doctor & probe (+ tests)
        ├── system_inspector.rs # GPU, CUDA 13, Python, RAM (incl. vm_stat) & disk (+ tests)
        ├── tray.rs             # Dynamically localized System Tray (+ tests)
        └── updater.rs          # Engine updater, .git guard, auto uv sync & rollback (+ tests)
```

---

## Security & Reliability

- **No secrets in JSON:** `api-key` and `api-key-file` are rejected by both frontend validation and `config_manager.rs`; pass them only via CLI arguments.
- **Ephemeral credentials & safe Unix scripts:** HF tokens stay strictly in memory; Unix `.sh` agent launch scripts are created directly with mode `0o700` (so D-Bus terminals on Linux and `osascript` on macOS receive env vars reliably), register an `EXIT`/`HUP`/`INT`/`TERM` trap, and unlink themselves before `cd`; Windows `.ps1` scripts include UTF-8 BOM and self-delete.
- **Explicit agent approvals:** chat agent `write_file` and `run_command` actions always require user approval (`Allow` / `Deny`) before running.
- **Safe `uv sync` & `.git` update guard:** `sync_python_env` requires `uv.lock` alongside `CMakeLists.txt`/`pyproject.toml`; `updater.rs` never overwrites `.git` source checkouts and rolls back `bin/` on copy errors.
- **No shell injection:** external binaries (`basalt`, `basalt-probe`, `taskkill`, `nvidia-smi`, `python`, `nvcc`, `tar`, `uv`) spawn with vectorized arguments and no shell (`CREATE_NO_WINDOW` on Windows).
- **Path traversal & symlink protection:** strict validation on profile IDs, workspace paths, HF repo slugs/file paths, local model deletions, and updater staging copies.
- **Restrictive CSP & zombie-free cleanup:** WebView allows only loopback connections (`127.0.0.1:*` / `localhost:*` / `[::1]:*`); external network I/O stays in Rust. Child process trees are cleaned up via Windows Job Objects and Unix process groups (`SIGTERM` → `SIGKILL` to `-pgid`).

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

- **`ci.yml`:** runs on every `push` to `main` and `pull_request` (Node 24 actions) — frontend lint, typecheck, Vitest (`38` tests), Vite production build, Tauri config sanity checks (`tauri.conf.json`, `installer-hooks.nsh`, `plutil -lint Info.plist` on macOS), plus `cargo fmt --check`, `cargo clippy -D warnings`, and `cargo test` (`67` tests) on `ubuntu-latest`, `windows-latest`, and `macos-latest`.
- **`release.yml`:** on `v*.*.*` tags (or manual dispatch), creates a release, builds native installers via `tauri-apps/tauri-action@v0` across **Windows** (`.msi`/`.exe`), **Ubuntu 22.04** (`.AppImage`/`.deb`), and **macOS** (`.dmg`), verifies all expected bundle patterns exist, uploads **`SHA256SUMS.txt`**, and publishes (`--draft=false --latest`). Release binaries use `[profile.release]` (`lto = "thin"`, `codegen-units = 1`, `strip = true`).

> **Platform notes:**
> - **Ubuntu 24.04+ (AppImage):** install `libfuse2t64` if launching the `.AppImage` reports a missing `libfuse.so.2`.
> - **macOS (unsigned `.dmg`):** if Gatekeeper blocks the first launch, run `xattr -cr "/Applications/Basalt Desktop.app"`.

---

## FAQ

<details>
<summary><strong>Does the "Update" button update Basalt Desktop or the Basalt engine?</strong></summary>

It checks and updates the **Basalt inference engine** (`jesdga95/basalt`) by comparing `basalt --version` with the latest GitHub Release, replacing engine files safely with backup/rollback while preserving your models and configs, and automatically skipping `.git` source checkouts.
</details>

<details>
<summary><strong>Why is there no Profiles page or Favorites bar anymore?</strong></summary>

To keep navigation simple and fast: every saved profile now lives directly in the left sidebar (one click loads it into the Configurator), and creating new profiles happens inline via **Save as…** right inside the Configurator header.
</details>

<details>
<summary><strong>Why does the throughput chart reset when I close the app?</strong></summary>

Live throughput (`tok/s`) is intentionally kept in memory only so every session reflects current hardware/model performance cleanly. Clearing it with the trash icon resets the data while keeping the chart visible.
</details>

<details>
<summary><strong>Do I need Python or <code>huggingface_hub</code> to download models?</strong></summary>

No. The **Models** downloader is implemented natively in Rust with `reqwest` + `rustls-tls` and live SHA-256 verification. Python is only needed when running `basalt serve`.
</details>

<details>
<summary><strong>Why is the Chat tab powered by Rust instead of browser <code>fetch()</code>?</strong></summary>

Routing SSE streams through Rust avoids CORS errors, attaches `--api-key` safely, enables instant cancellation, supports local tool execution with user approval, and captures accurate `TTFT`, `prefill`, and `decode tok/s` timestamps using `std::time::Instant`.
</details>

---

## Resumen en español

**Basalt Desktop** es una aplicación de escritorio open-source, minimalista y multiplataforma (**Tauri v2 + Rust + React 19 + TypeScript + Tailwind v4**) diseñada para gestionar el motor de inferencia local **[Basalt](https://github.com/jesdga95/basalt)** usando exclusivamente la paleta oficial del logo de Basalt (`#0E1114`, `#222A31`, `#2C353E`, `#3A4550`, `#8E9AA5`, `#FFC566`, `#F2662B`, `#C9461C`).

- **Asistente inicial (6 pasos):** workspace (`models/` y `configs/`), detector real de GPU (`nvidia-smi` / Blackwell / aviso Apple Silicon), comprobación de Python 3.10+ y CUDA 13 / `cuBLAS 13`, perfil sugerido y resumen.
- **Configurador minimalista (solo formulario):** **93 tooltips** explicativos en todas las pestañas, validación TypeScript pura (**sin `zod`**), **Guardar** y **Guardar como…**, vista previa CLI y comprobación real `--list-flags`.
- **Perfiles en la barra lateral:** sin sección separada ni Favoritos; carga en 1 clic, importación JSON y borrado confirmado en disco.
- **Chat agéntico y Vision:** solo **Agente** y **Parámetros** en la barra superior, **drag & drop nativo de imágenes** (`dragDropEnabled: false`), herramientas locales con confirmación obligatoria para `write_file` / `run_command`, renderizado inline de ```` ```svg ```` y persistencia segura en `localStorage`.
- **Modelos:** descarga nativa en Rust con progreso **SHA-256 en vivo** (`%`, `MB/s`), protección frente a falsos `HTTP 416` y gestión/borrado de `.basalt` completos e incompletos (`.part`/`.tmp`).
- **Monitor:** gráfico `tok/s` solo de **área** y en memoria (visible vacío al limpiarlo), **Telemetría en vivo** compacta, **Consola de logs** sin filtros ni botones sobrantes, avisos accionables de arranque (`--vision`, arquitectura, `uv.lock`, puerto ocupado, OOM) y sub-pestaña *Entorno y Doctor*.
- **Actualizador inteligente y multiplataforma:** protege checkouts `.git`, empareja `.venv` según `uv.lock`, ejecuta `uv sync` cuando corresponde y mejora el soporte de macOS y Linux.
- **7 idiomas** (`es`, `en`, `fr`, `de`, `pt-BR`, `ja`, `zh-CN`) en UI, bandeja del sistema e instaladores Windows.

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
