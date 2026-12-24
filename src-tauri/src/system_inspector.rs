use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use crate::config_manager::{
    find_all_in_path, find_in_path, home_dir, is_executable_file, is_windows_store_python_stub,
};
use crate::models::GpuTelemetry;
use crate::platform::apply_no_window;
use std::sync::atomic::{AtomicBool, Ordering};

pub const EVENT_INSTALL_PROGRESS: &str = "basalt://install-progress";
static INSTALL_ACTIVE: AtomicBool = AtomicBool::new(false);
static INSTALL_CANCEL: AtomicBool = AtomicBool::new(false);
const CMD_TIMEOUT: Duration = Duration::from_secs(5);
const INSTALL_TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// Solicita cancelar la instalación en curso de un prerrequisito.
pub fn cancel_prerequisite_install() -> bool {
    if !INSTALL_ACTIVE.load(Ordering::SeqCst) {
        return false;
    }
    INSTALL_CANCEL.store(true, Ordering::SeqCst);
    true
}

/// Información detectada de una GPU en el sistema del usuario.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GpuInfo {
    pub index: u32,
    pub name: String,
    /// `nvidia`, `apple`, `amd`, `intel` o `unknown`.
    pub vendor: String,
    pub vram_mib: Option<u64>,
    pub driver_version: Option<String>,
    pub compute_cap: Option<String>,
    pub arch_label: Option<String>,
    pub blackwell_compatible: bool,
    pub cuda_supported: bool,
}

/// Estado detectado del intérprete Python y si se recomienda instalarlo.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PythonStatus {
    pub found: bool,
    pub executable: Option<String>,
    pub version: Option<String>,
    pub major: Option<u32>,
    pub minor: Option<u32>,
    pub is_venv: bool,
    pub meets_minimum: bool,
    pub needs_install: bool,
    pub recommendation: String,
}

/// Estado detectado del driver NVIDIA, CUDA 13, `nvcc` y `cublas`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CudaStatus {
    pub nvidia_smi_found: bool,
    pub driver_version: Option<String>,
    pub driver_cuda_version: Option<String>,
    pub driver_cuda_major: Option<u32>,
    pub nvcc_found: bool,
    pub nvcc_path: Option<String>,
    pub nvcc_version: Option<String>,
    pub cublas_found: bool,
    pub cublas_path: Option<String>,
    pub cublas_13_ready: bool,
    pub needs_driver: bool,
    pub needs_cuda_13: bool,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MemoryInfo {
    pub total_mib: Option<u64>,
    pub available_mib: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiskSpaceInfo {
    pub target_path: String,
    pub free_bytes: Option<u64>,
    pub total_bytes: Option<u64>,
}

/// Recomendación accionable mostrada en el asistente de instalación.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InstallSuggestion {
    pub id: String,
    pub title: String,
    /// `ok`, `warn` o `missing`.
    pub status: String,
    pub summary: String,
    pub command: Option<String>,
    pub url: Option<String>,
    #[serde(default)]
    pub can_auto_install: bool,
}

/// Evento emitido durante la instalación bajo demanda de Python o CUDA/cuBLAS.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallProgressEvent {
    pub id: String,
    /// `starting`, `output`, `completed` o `error`.
    pub stage: String,
    pub line: String,
    pub ok: Option<bool>,
    pub exit_code: Option<i32>,
}

/// Resultado final de instalar un prerrequisito permitido desde el asistente.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPrereqResult {
    pub id: String,
    pub ok: bool,
    pub exit_code: Option<i32>,
    pub command_label: String,
    pub output: String,
}

/// Resultado completo del análisis de hardware y requisitos previos.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInspection {
    pub os: String,
    pub arch: String,
    pub cpu_threads: u32,
    pub default_install_root: String,
    pub gpus: Vec<GpuInfo>,
    pub has_nvidia_gpu: bool,
    pub has_blackwell_gpu: bool,
    pub total_vram_mib: u64,
    pub memory: MemoryInfo,
    pub disk: DiskSpaceInfo,
    pub python: PythonStatus,
    pub cuda: CudaStatus,
    pub recommended_profile_id: String,
    pub recommended_profile_reason: String,
    pub suggestions: Vec<InstallSuggestion>,
}

/// Resultado de preparar la estructura de carpetas del workspace de Basalt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInitResult {
    pub install_root: String,
    pub models_dir: String,
    pub configs_dir: String,
    pub created_dirs: Vec<String>,
}

/// Inspecciona GPU, RAM, disco, Python y CUDA 13 de forma multiplataforma sin elevación ni shell.
pub async fn inspect_system(
    target_path: Option<&str>,
    basalt_executable: Option<&str>,
    python_path: Option<&str>,
) -> SystemInspection {
    let os = std::env::consts::OS.to_string();
    let arch = std::env::consts::ARCH.to_string();
    let cpu_threads = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(1);
    let default_root = default_install_root_path();
    let effective_target = target_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(expand_tilde)
        .unwrap_or_else(|| default_root.clone());

    let (nvidia_gpus, nvidia_smi_found, driver_version, driver_cuda_version) =
        probe_nvidia_smi().await;

    #[cfg(target_os = "macos")]
    let gpus = if nvidia_gpus.is_empty() {
        probe_macos_gpu().await
    } else {
        nvidia_gpus
    };
    #[cfg(not(target_os = "macos"))]
    let gpus = nvidia_gpus;

    let has_nvidia_gpu = gpus.iter().any(|g| g.vendor == "nvidia");
    let has_blackwell_gpu = gpus.iter().any(|g| g.blackwell_compatible);
    let total_vram_mib: u64 = gpus
        .iter()
        .filter(|g| g.vendor == "nvidia")
        .filter_map(|g| g.vram_mib)
        .sum();

    let memory = query_system_memory();
    let disk = query_disk_space(&effective_target);

    let python = inspect_python(python_path, basalt_executable, Some(&effective_target)).await;
    let cuda = inspect_cuda(
        has_nvidia_gpu,
        nvidia_smi_found,
        driver_version,
        driver_cuda_version,
        basalt_executable,
        python.executable.as_deref(),
    )
    .await;

    #[cfg(target_os = "linux")]
    let linux_pip_ready = match python.executable.as_deref() {
        Some(py) if python.found => check_linux_pip_installable(Path::new(py)).await,
        _ => false,
    };
    #[cfg(not(target_os = "linux"))]
    let linux_pip_ready = false;

    let (recommended_profile_id, recommended_profile_reason) =
        recommend_profile(&gpus, total_vram_mib);
    let suggestions = build_install_suggestions(
        &os,
        basalt_executable,
        has_nvidia_gpu,
        has_blackwell_gpu,
        &python,
        &cuda,
        linux_pip_ready,
    );

    SystemInspection {
        os,
        arch,
        cpu_threads,
        default_install_root: default_root.to_string_lossy().into_owned(),
        gpus,
        has_nvidia_gpu,
        has_blackwell_gpu,
        total_vram_mib,
        memory,
        disk,
        python,
        cuda,
        recommended_profile_id,
        recommended_profile_reason,
        suggestions,
    }
}

/// Crea de forma segura la estructura de carpetas (`models/`, `configs/`) del workspace de Basalt.
pub fn prepare_install_workspace(raw_root: &str) -> Result<WorkspaceInitResult, String> {
    let trimmed = raw_root.trim();
    if trimmed.is_empty() {
        return Err("debes elegir una carpeta destino para el workspace de Basalt".to_string());
    }
    let root = expand_tilde(trimmed);
    if !root.is_absolute() {
        return Err("la ruta de instalación debe ser una ruta absoluta".to_string());
    }
    if root
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("la ruta de instalación no puede contener '..'".to_string());
    }

    let models_dir = root.join("models");
    let configs_dir = root.join("configs");
    let mut created_dirs = Vec::new();

    for dir in [&root, &models_dir, &configs_dir] {
        if !dir.exists() {
            fs::create_dir_all(dir)
                .map_err(|e| format!("no se pudo crear '{}': {e}", dir.display()))?;
            created_dirs.push(dir.to_string_lossy().into_owned());
        } else if !dir.is_dir() {
            return Err(format!("'{}' existe pero no es una carpeta", dir.display()));
        }
    }

    Ok(WorkspaceInitResult {
        install_root: root.to_string_lossy().into_owned(),
        models_dir: models_dir.to_string_lossy().into_owned(),
        configs_dir: configs_dir.to_string_lossy().into_owned(),
        created_dirs,
    })
}

pub fn default_install_root_path() -> PathBuf {
    if let Some(home) = home_dir() {
        return home.join("basalt");
    }
    if cfg!(windows) {
        PathBuf::from(r"C:\basalt")
    } else {
        PathBuf::from("/opt/basalt")
    }
}

fn expand_tilde(input: &str) -> PathBuf {
    if let Some(rest) = input
        .strip_prefix("~/")
        .or_else(|| input.strip_prefix("~\\"))
    {
        if let Some(home) = home_dir() {
            return home.join(rest);
        }
    } else if input == "~" {
        if let Some(home) = home_dir() {
            return home;
        }
    }
    PathBuf::from(input)
}

async fn run_probe_cmd(program: &Path, args: &[&str]) -> Option<(String, String, bool)> {
    let owned: Vec<String> = args.iter().map(|s| s.to_string()).collect();
    let output = crate::platform::run_cmd_capture(program, &owned, None, CMD_TIMEOUT)
        .await
        .ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr).into_owned();
    Some((stdout, stderr, output.status.success()))
}

fn find_nvidia_smi() -> Option<PathBuf> {
    let bin = if cfg!(windows) {
        "nvidia-smi.exe"
    } else {
        "nvidia-smi"
    };
    if let Some(found) = find_in_path(bin) {
        return Some(found);
    }
    #[cfg(windows)]
    {
        for candidate in [
            r"C:\Windows\System32\nvidia-smi.exe",
            r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe",
        ] {
            let p = PathBuf::from(candidate);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    #[cfg(unix)]
    {
        for candidate in ["/usr/bin/nvidia-smi", "/usr/local/bin/nvidia-smi"] {
            let p = PathBuf::from(candidate);
            if is_executable_file(&p) {
                return Some(p);
            }
        }
    }
    None
}

async fn probe_nvidia_smi() -> (Vec<GpuInfo>, bool, Option<String>, Option<String>) {
    let Some(smi) = find_nvidia_smi() else {
        return (Vec::new(), false, None, None);
    };

    let gpus = match run_probe_cmd(
        &smi,
        &[
            "--query-gpu=index,name,memory.total,driver_version,compute_cap",
            "--format=csv,noheader,nounits",
        ],
    )
    .await
    {
        Some((stdout, _, true)) => parse_nvidia_smi_gpus(&stdout),
        _ => Vec::new(),
    };

    let header_cuda = match run_probe_cmd(&smi, &[]).await {
        Some((stdout, _, true)) => parse_nvidia_smi_cuda_version(&stdout),
        _ => None,
    };

    let driver_version = gpus.first().and_then(|g| g.driver_version.clone());
    (gpus, true, driver_version, header_cuda)
}

#[cfg(any(target_os = "macos", test))]
fn parse_macos_system_profiler_gpus(json_str: &str, arch: &str) -> Vec<GpuInfo> {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(json_str) else {
        return Vec::new();
    };
    let Some(items) = val.get("SPDisplaysDataType").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut gpus = Vec::new();
    for (idx, item) in items.iter().enumerate() {
        let Some(name) = item
            .get("sppci_model")
            .or_else(|| item.get("_name"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let vendor_raw = item
            .get("spdisplays_vendor")
            .or_else(|| item.get("sppci_vendor"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_lowercase();
        let name_low = name.to_lowercase();
        let vendor = if vendor_raw.contains("apple") || name_low.starts_with("apple ") {
            "apple"
        } else if vendor_raw.contains("amd")
            || vendor_raw.contains("ati")
            || name_low.contains("radeon")
        {
            "amd"
        } else if vendor_raw.contains("intel") || name_low.contains("intel") {
            "intel"
        } else if vendor_raw.contains("nvidia") || name_low.contains("nvidia") {
            "nvidia"
        } else {
            "unknown"
        };
        let vram_mib = item
            .get("spdisplays_vram")
            .or_else(|| item.get("spdisplays_vram_shared"))
            .and_then(|v| v.as_str())
            .and_then(|s| {
                let mut parts = s.split_whitespace();
                let num = parts.next()?.parse::<f64>().ok()?;
                let unit = parts.next()?.to_lowercase();
                if unit.starts_with("gb") {
                    Some((num * 1024.0) as u64)
                } else if unit.starts_with("mb") {
                    Some(num as u64)
                } else {
                    None
                }
            });
        let arch_label = if vendor == "apple" && arch == "aarch64" {
            "Apple Silicon / Metal (CUDA no soportado)".to_string()
        } else {
            format!("{} / Metal (CUDA no soportado)", vendor.to_uppercase())
        };
        gpus.push(GpuInfo {
            index: idx as u32,
            name: name.to_string(),
            vendor: vendor.to_string(),
            vram_mib,
            driver_version: None,
            compute_cap: None,
            arch_label: Some(arch_label),
            blackwell_compatible: false,
            cuda_supported: false,
        });
    }
    gpus
}

#[cfg(target_os = "macos")]
async fn probe_macos_gpu() -> Vec<GpuInfo> {
    if let Some((stdout, _, true)) = run_probe_cmd(
        Path::new("/usr/sbin/system_profiler"),
        &["SPDisplaysDataType", "-json"],
    )
    .await
    {
        let parsed = parse_macos_system_profiler_gpus(&stdout, std::env::consts::ARCH);
        if !parsed.is_empty() {
            return parsed;
        }
    }

    if cfg!(target_arch = "aarch64") {
        let brand = run_probe_cmd(
            Path::new("/usr/sbin/sysctl"),
            &["-n", "machdep.cpu.brand_string"],
        )
        .await
        .filter(|(_, _, ok)| *ok)
        .map(|(out, _, _)| out.trim().to_string())
        .filter(|s| !s.is_empty());

        if let Some(name) = brand {
            return vec![GpuInfo {
                index: 0,
                name,
                vendor: "apple".to_string(),
                vram_mib: None,
                driver_version: None,
                compute_cap: None,
                arch_label: Some("Apple Silicon / Metal (CUDA no soportado)".to_string()),
                blackwell_compatible: false,
                cuda_supported: false,
            }];
        }
    }

    Vec::new()
}

/// Consulta métricas en vivo multi-GPU mediante `nvidia-smi` como respaldo de `GET /metrics`.
pub async fn query_live_gpu_telemetry() -> Vec<GpuTelemetry> {
    let Some(smi) = find_nvidia_smi() else {
        return Vec::new();
    };
    let res = run_probe_cmd(
        &smi,
        &[
            "--query-gpu=index,name,pci.bus_id,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,power.limit,clocks.sm,clocks.mem,pcie.link.gen.current,pcie.link.gen.max,pcie.link.width.current",
            "--format=csv,noheader,nounits",
        ],
    )
    .await;
    match res {
        Some((stdout, _, true)) => parse_nvidia_smi_live_telemetry(&stdout),
        _ => Vec::new(),
    }
}

fn parse_optional_f64(raw: &str) -> Option<f64> {
    parse_optional_field(raw)?.parse::<f64>().ok()
}

fn parse_optional_u32(raw: &str) -> Option<u32> {
    parse_optional_field(raw)?.parse::<u32>().ok()
}

/// Parsea telemetría GPU completa desde `nvidia-smi --format=csv,noheader,nounits`.
pub fn parse_nvidia_smi_live_telemetry(output: &str) -> Vec<GpuTelemetry> {
    let mut out = Vec::new();
    for line in output.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let cols: Vec<&str> = trimmed.split(',').map(str::trim).collect();
        if cols.len() < 14 {
            continue;
        }
        let Ok(index) = cols[0].parse::<u32>() else {
            continue;
        };
        out.push(GpuTelemetry {
            index: Some(index),
            name: parse_optional_field(cols[1]),
            bus: parse_optional_field(cols[2]),
            util_pct: parse_optional_f64(cols[3]),
            used_mib: parse_optional_u64(cols[4]),
            total_mib: parse_optional_u64(cols[5]),
            temp_c: parse_optional_f64(cols[6]),
            power_w: parse_optional_f64(cols[7]),
            power_limit_w: parse_optional_f64(cols[8]),
            sm_clock_mhz: parse_optional_u32(cols[9]),
            mem_clock_mhz: parse_optional_u32(cols[10]),
            pcie_gen: parse_optional_u32(cols[11]),
            pcie_gen_max: parse_optional_u32(cols[12]),
            pcie_width: parse_optional_u32(cols[13]),
            source: Some("nvidia-smi".to_string()),
            ..Default::default()
        });
    }
    out
}

/// Parsea la salida CSV de `nvidia-smi --query-gpu=index,name,memory.total,driver_version,compute_cap`.
pub fn parse_nvidia_smi_gpus(output: &str) -> Vec<GpuInfo> {
    let mut gpus = Vec::new();
    for line in output.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let cols: Vec<&str> = trimmed.split(',').map(str::trim).collect();
        if cols.len() < 4 {
            continue;
        }
        let Ok(index) = cols[0].parse::<u32>() else {
            continue;
        };
        let name = cols[1].to_string();
        let vram_mib = parse_optional_u64(cols[2]);
        let driver_version = parse_optional_field(cols[3]);
        let compute_cap = cols.get(4).and_then(|s| parse_optional_field(s));
        let (arch_label, blackwell_compatible) = compute_cap
            .as_deref()
            .map(classify_nvidia_arch)
            .unwrap_or((None, false));

        gpus.push(GpuInfo {
            index,
            name,
            vendor: "nvidia".to_string(),
            vram_mib,
            driver_version,
            compute_cap,
            arch_label,
            blackwell_compatible,
            cuda_supported: true,
        });
    }
    gpus
}

fn parse_optional_field(raw: &str) -> Option<String> {
    let t = raw.trim();
    if t.is_empty() || t.eq_ignore_ascii_case("N/A") || t.starts_with('[') {
        None
    } else {
        Some(t.to_string())
    }
}

fn parse_optional_u64(raw: &str) -> Option<u64> {
    parse_optional_field(raw)?.parse::<u64>().ok()
}

/// Clasifica la arquitectura NVIDIA a partir del compute capability de `nvidia-smi`.
pub fn classify_nvidia_arch(compute_cap: &str) -> (Option<String>, bool) {
    let trimmed = compute_cap.trim();
    let sm = trimmed.replace('.', "");
    let major = trimmed
        .split('.')
        .next()
        .and_then(|s| s.parse::<u32>().ok());
    match major {
        Some(12) | Some(10) => (Some(format!("Blackwell (sm_{sm})")), true),
        Some(9) => (Some(format!("Hopper (sm_{sm})")), false),
        Some(8) => {
            let label = if trimmed.starts_with("8.9") {
                "Ada Lovelace"
            } else {
                "Ampere"
            };
            (Some(format!("{label} (sm_{sm})")), false)
        }
        Some(7) => (Some(format!("Turing / Volta (sm_{sm})")), false),
        Some(_) => (Some(format!("CUDA sm_{sm}")), false),
        None => (None, false),
    }
}

/// Extrae la versión de CUDA desde la cabecera de `nvidia-smi`.
/// Soporta tanto el formato clásico (`CUDA Version: 13.3`) como drivers nuevos (`CUDA UMD Version: 13.5`).
pub fn parse_nvidia_smi_cuda_version(output: &str) -> Option<String> {
    for label in [
        "CUDA Version:",
        "CUDA UMD Version:",
        "CUDA Runtime Version:",
    ] {
        if let Some(idx) = output.find(label) {
            let tail = &output[idx + label.len()..];
            let token: String = tail
                .trim_start()
                .chars()
                .take_while(|c| c.is_ascii_digit() || *c == '.')
                .collect();
            if !token.is_empty() {
                return Some(token);
            }
        }
    }
    None
}

async fn inspect_python(
    explicit_python: Option<&str>,
    basalt_executable: Option<&str>,
    workspace_dir: Option<&Path>,
) -> PythonStatus {
    let mut candidates: Vec<(PathBuf, bool)> = Vec::new();

    if let Some(exp) = explicit_python.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(exp);
        let is_venv = path_looks_like_venv(&p);
        candidates.push((p, is_venv));
    }

    let mut roots = Vec::new();
    if let Some(ws) = workspace_dir {
        roots.push(ws.to_path_buf());
    }
    if let Some(exe) = basalt_executable.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(parent) = Path::new(exe).parent() {
            roots.push(parent.to_path_buf());
            if let Some(gp) = parent.parent() {
                roots.push(gp.to_path_buf());
            }
        }
    }
    for root in roots {
        let venv_candidates: &[&[&str]] = if cfg!(windows) {
            &[&[".venv", "Scripts", "python.exe"]]
        } else {
            &[
                &[".venv", "bin", "python"],
                &[".venv", "bin", "python3"],
                &["venv", "bin", "python"],
            ]
        };
        for parts in venv_candidates {
            let mut venv_py = root.clone();
            for seg in *parts {
                venv_py.push(seg);
            }
            if is_executable_file(&venv_py) {
                candidates.push((venv_py, true));
            }
        }
    }

    // En macOS priorizamos Homebrew antes de PATH para no quedarnos en /usr/bin/python3 (3.9.6).
    #[cfg(target_os = "macos")]
    {
        for p in [
            "/opt/homebrew/bin/python3.12",
            "/opt/homebrew/bin/python3",
            "/usr/local/bin/python3.12",
            "/usr/local/bin/python3",
        ] {
            candidates.push((PathBuf::from(p), false));
        }
    }

    let path_bins: &[&str] = if cfg!(windows) {
        &["python.exe", "python3.exe", "py.exe"]
    } else {
        &["python3", "python"]
    };
    for bin in path_bins {
        for found in find_all_in_path(bin) {
            if !is_windows_store_python_stub(&found) {
                candidates.push((found, false));
            }
        }
    }

    // Rutas estándar fuera del PATH actual (útil justo después de instalar Python con winget).
    #[cfg(windows)]
    {
        let mut py_roots = Vec::new();
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            py_roots.push(PathBuf::from(local).join("Programs").join("Python"));
        }
        if let Some(pf) = std::env::var_os("ProgramFiles") {
            py_roots.push(PathBuf::from(pf));
        }
        for root in py_roots {
            if let Ok(entries) = fs::read_dir(root) {
                let mut found_dirs: Vec<PathBuf> = entries
                    .flatten()
                    .map(|e| e.path())
                    .filter(|p| {
                        p.is_dir()
                            && p.file_name()
                                .and_then(|n| n.to_str())
                                .is_some_and(|n| n.to_ascii_lowercase().starts_with("python3"))
                    })
                    .collect();
                found_dirs.sort_by(|a, b| b.cmp(a));
                for dir in found_dirs {
                    candidates.push((dir.join("python.exe"), false));
                }
            }
        }
    }

    let mut seen = std::collections::HashSet::new();
    let mut fallback_old: Option<PythonStatus> = None;
    for (candidate, is_venv) in candidates {
        if !is_executable_file(&candidate) {
            continue;
        }
        let key = crate::config_manager::path_dedup_key(&candidate.to_string_lossy());
        if !seen.insert(key) {
            continue;
        }
        let is_py_launcher = candidate
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.eq_ignore_ascii_case("py.exe"));
        let args: &[&str] = if is_py_launcher {
            &["-3", "--version"]
        } else {
            &["--version"]
        };
        if let Some((stdout, stderr, true)) = run_probe_cmd(&candidate, args).await {
            let combined = format!("{stdout}\n{stderr}");
            if let Some((version, major, minor)) = parse_python_version(&combined) {
                let meets_minimum = major > 3 || (major == 3 && minor >= 10);
                let recommendation = if meets_minimum && is_venv {
                    "Entorno virtual Python listo para Basalt.".to_string()
                } else if meets_minimum {
                    "Python compatible detectado. Se recomienda usar un .venv dedicado para Basalt."
                        .to_string()
                } else {
                    "Python encontrado, pero se recomienda Python 3.10 o superior (ideal 3.12)."
                        .to_string()
                };
                let status = PythonStatus {
                    found: true,
                    executable: Some(candidate.to_string_lossy().into_owned()),
                    version: Some(version),
                    major: Some(major),
                    minor: Some(minor),
                    is_venv,
                    meets_minimum,
                    needs_install: !meets_minimum,
                    recommendation,
                };
                if meets_minimum {
                    return status;
                }
                if fallback_old.is_none() {
                    fallback_old = Some(status);
                }
            }
        }
    }

    if let Some(old) = fallback_old {
        return old;
    }

    PythonStatus {
        found: false,
        executable: None,
        version: None,
        major: None,
        minor: None,
        is_venv: false,
        meets_minimum: false,
        needs_install: true,
        recommendation:
            "No se detectó un intérprete Python funcional. Necesitas Python 3.10+ (recomendado 3.12) para ejecutar `basalt serve`."
                .to_string(),
    }
}

fn path_looks_like_venv(path: &Path) -> bool {
    let lower = path.to_string_lossy().to_lowercase();
    lower.contains(".venv") || lower.contains("venv") || lower.contains("conda")
}

/// Parsea `Python 3.12.4` desde la salida de `python --version`.
pub fn parse_python_version(output: &str) -> Option<(String, u32, u32)> {
    for line in output.lines() {
        let trimmed = line.trim();
        let Some(rest) = trimmed
            .strip_prefix("Python ")
            .or_else(|| trimmed.strip_prefix("python "))
        else {
            continue;
        };
        let version: String = rest
            .chars()
            .take_while(|c| c.is_ascii_digit() || *c == '.')
            .collect();
        let mut parts = version.split('.');
        let major = parts.next()?.parse::<u32>().ok()?;
        let minor = parts.next()?.parse::<u32>().ok()?;
        return Some((version, major, minor));
    }
    None
}

async fn inspect_cuda(
    has_nvidia_gpu: bool,
    nvidia_smi_found: bool,
    driver_version: Option<String>,
    driver_cuda_version: Option<String>,
    basalt_executable: Option<&str>,
    python_executable: Option<&str>,
) -> CudaStatus {
    let driver_cuda_major = driver_cuda_version
        .as_deref()
        .and_then(|v| v.split('.').next())
        .and_then(|s| s.parse::<u32>().ok());

    let nvcc_bin = if cfg!(windows) { "nvcc.exe" } else { "nvcc" };
    let nvcc_path = find_in_path(nvcc_bin).or_else(|| {
        std::env::var_os("CUDA_PATH")
            .or_else(|| std::env::var_os("CUDA_HOME"))
            .map(|p| PathBuf::from(p).join("bin").join(nvcc_bin))
            .filter(|p| is_executable_file(p))
    });
    #[cfg(unix)]
    let nvcc_path = nvcc_path.or_else(|| {
        ["/usr/local/cuda/bin/nvcc", "/opt/cuda/bin/nvcc"]
            .into_iter()
            .map(PathBuf::from)
            .find(|p| is_executable_file(p))
    });

    let nvcc_version = if let Some(ref p) = nvcc_path {
        run_probe_cmd(p, &["--version"])
            .await
            .filter(|(_, _, ok)| *ok)
            .and_then(|(out, err, _)| parse_nvcc_version(&format!("{out}\n{err}")))
    } else {
        None
    };

    let cublas_path = find_cublas_13(basalt_executable, python_executable);
    let cublas_found = cublas_path.is_some();
    let driver_supports_13 = driver_cuda_major.is_some_and(|m| m >= 13);
    let driver_cuda_unknown = has_nvidia_gpu && nvidia_smi_found && driver_cuda_major.is_none();
    let cublas_13_ready = cublas_found && (driver_supports_13 || !nvidia_smi_found);

    let needs_driver = has_nvidia_gpu && (!nvidia_smi_found || !driver_supports_13);
    let needs_cuda_13 = has_nvidia_gpu && !cublas_13_ready;

    let recommendation = if !has_nvidia_gpu {
        if cfg!(target_os = "macos") {
            "macOS / Apple Silicon no dispone de CUDA 13; Basalt requiere una GPU NVIDIA (local o remota)."
                .to_string()
        } else {
            "No se detectó GPU NVIDIA. Verifica el driver NVIDIA si este equipo cuenta con una tarjeta compatible."
                .to_string()
        }
    } else if driver_cuda_unknown {
        if cublas_found {
            "Driver NVIDIA y cuBLAS 13 detectados, pero no se pudo leer la versión CUDA en la cabecera de nvidia-smi."
                .to_string()
        } else {
            "Driver NVIDIA detectado, pero no se pudo leer la versión CUDA en nvidia-smi ni se localizó cuBLAS 13."
                .to_string()
        }
    } else if !driver_supports_13 {
        "Actualiza el driver NVIDIA a una versión compatible con CUDA 13.".to_string()
    } else if cublas_found {
        "Driver compatible con CUDA 13 y librería cuBLAS 13 detectada.".to_string()
    } else {
        "El driver soporta CUDA 13, pero no se encontró cuBLAS 13 (cublas64_13.dll / libcublas.so.13). Instala CUDA Toolkit 13 o el paquete nvidia-cublas."
            .to_string()
    };

    CudaStatus {
        nvidia_smi_found,
        driver_version,
        driver_cuda_version,
        driver_cuda_major,
        nvcc_found: nvcc_path.is_some(),
        nvcc_path: nvcc_path.map(|p| p.to_string_lossy().into_owned()),
        nvcc_version,
        cublas_found,
        cublas_path: cublas_path.map(|p| p.to_string_lossy().into_owned()),
        cublas_13_ready,
        needs_driver,
        needs_cuda_13,
        recommendation,
    }
}

/// Extrae la versión de `nvcc --version` (ej. `release 13.3` → `"13.3"`).
pub fn parse_nvcc_version(output: &str) -> Option<String> {
    if let Some(pos) = output.find("release ") {
        let tail = &output[pos + "release ".len()..];
        let v: String = tail
            .chars()
            .take_while(|c| c.is_ascii_digit() || *c == '.')
            .collect();
        if !v.is_empty() {
            return Some(v);
        }
    }
    None
}

fn find_cublas_13(
    basalt_executable: Option<&str>,
    python_executable: Option<&str>,
) -> Option<PathBuf> {
    if cfg!(target_os = "macos") {
        return None;
    }

    let lib_name = if cfg!(windows) {
        "cublas64_13.dll"
    } else {
        "libcublas.so.13"
    };

    let mut search_dirs: Vec<PathBuf> = Vec::new();

    if let Some(exe) = basalt_executable.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(dir) = Path::new(exe).parent() {
            search_dirs.push(dir.to_path_buf());
        }
    }

    if let Some(py) = python_executable.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(scripts_dir) = Path::new(py).parent() {
            let mut roots = vec![scripts_dir.to_path_buf()];
            if let Some(env_root) = scripts_dir.parent() {
                roots.push(env_root.to_path_buf());
            }
            for env_root in roots {
                if cfg!(windows) {
                    search_dirs.push(
                        env_root
                            .join("Lib")
                            .join("site-packages")
                            .join("nvidia")
                            .join("cublas")
                            .join("bin"),
                    );
                } else {
                    for lib_dir in ["lib", "lib64"] {
                        if let Ok(entries) = fs::read_dir(env_root.join(lib_dir)) {
                            for entry in entries.flatten() {
                                for pkg_dir in ["site-packages", "dist-packages"] {
                                    let sub = entry
                                        .path()
                                        .join(pkg_dir)
                                        .join("nvidia")
                                        .join("cublas")
                                        .join("lib");
                                    if sub.is_dir() {
                                        search_dirs.push(sub);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    #[cfg(unix)]
    if let Some(home) = home_dir() {
        if let Ok(entries) = fs::read_dir(home.join(".local").join("lib")) {
            for entry in entries.flatten() {
                for pkg_dir in ["site-packages", "dist-packages"] {
                    let sub = entry
                        .path()
                        .join(pkg_dir)
                        .join("nvidia")
                        .join("cublas")
                        .join("lib");
                    if sub.is_dir() {
                        search_dirs.push(sub);
                    }
                }
            }
        }
    }

    for var in ["CUDA_PATH", "CUDA_HOME"] {
        if let Some(val) = std::env::var_os(var) {
            let p = PathBuf::from(val);
            search_dirs.push(p.join("bin"));
            search_dirs.push(p.join("bin").join("x64"));
            search_dirs.push(p.join("lib64"));
            search_dirs.push(p.join("lib"));
        }
    }

    if let Some(path_var) = std::env::var_os("PATH") {
        search_dirs.extend(std::env::split_paths(&path_var));
    }
    #[cfg(unix)]
    {
        if let Some(ld) = std::env::var_os("LD_LIBRARY_PATH") {
            search_dirs.extend(std::env::split_paths(&ld));
        }
        search_dirs.push(PathBuf::from("/usr/local/cuda/lib64"));
        search_dirs.push(PathBuf::from("/usr/local/cuda/targets/x86_64-linux/lib"));
        search_dirs.push(PathBuf::from("/usr/local/cuda/targets/sbsa-linux/lib"));
        search_dirs.push(PathBuf::from("/opt/cuda/lib64"));
        search_dirs.push(PathBuf::from("/usr/lib64"));
        search_dirs.push(PathBuf::from("/usr/lib/x86_64-linux-gnu"));
        search_dirs.push(PathBuf::from("/usr/lib/aarch64-linux-gnu"));
        if let Ok(entries) = fs::read_dir("/usr/local") {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_lowercase();
                if name.starts_with("cuda-13") {
                    search_dirs.push(entry.path().join("lib64"));
                    search_dirs.push(entry.path().join("targets/x86_64-linux/lib"));
                    search_dirs.push(entry.path().join("targets/sbsa-linux/lib"));
                }
            }
        }
    }
    #[cfg(windows)]
    {
        let toolkit_root = Path::new(r"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA");
        if let Ok(entries) = fs::read_dir(toolkit_root) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_lowercase();
                if name.starts_with("v13") {
                    search_dirs.push(entry.path().join("bin"));
                    search_dirs.push(entry.path().join("bin").join("x64"));
                }
            }
        }
    }

    for dir in search_dirs {
        let candidate = dir.join(lib_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn recommend_profile(gpus: &[GpuInfo], total_vram_mib: u64) -> (String, String) {
    let nvidia_count = gpus.iter().filter(|g| g.vendor == "nvidia").count();
    if nvidia_count >= 2 {
        return (
            "multi-gpu".to_string(),
            format!(
                "Se detectaron {nvidia_count} GPUs NVIDIA; la plantilla Multi-GPU activa modo peer para repartir expertos."
            ),
        );
    }
    if total_vram_mib >= 24_000 {
        let gib = total_vram_mib as f64 / 1024.0;
        return (
            "coding-128k".to_string(),
            format!(
                "Tu GPU dispone de ~{gib:.0} GiB de VRAM: ideal para contexto amplio (128K) con KV int8."
            ),
        );
    }
    if total_vram_mib > 0 {
        let gib = total_vram_mib as f64 / 1024.0;
        return (
            "bajo-vram".to_string(),
            format!(
                "Tu GPU dispone de ~{gib:.0} GiB de VRAM: conviene empezar con KV nvfp4, contexto 32K y expertos mmap."
            ),
        );
    }
    (
        "bajo-vram".to_string(),
        "Perfil conservador inicial hasta detectar o configurar una GPU NVIDIA compatible."
            .to_string(),
    )
}

#[cfg(target_os = "linux")]
async fn check_linux_pip_installable(py_path: &Path) -> bool {
    if !is_executable_file(py_path) {
        return false;
    }
    if path_looks_like_venv(py_path) {
        return run_probe_cmd(py_path, &["-m", "pip", "--version"])
            .await
            .is_some_and(|(_, _, ok)| ok);
    }
    const PROBE: &str = "import os,sys,sysconfig,importlib.util; p=sysconfig.get_path('stdlib') or ''; ext=os.path.exists(os.path.join(p,'EXTERNALLY-MANAGED')); has_pip=importlib.util.find_spec('pip') is not None; raise SystemExit(0 if (has_pip and (not ext or sys.prefix!=sys.base_prefix)) else 1)";
    run_probe_cmd(py_path, &["-c", PROBE])
        .await
        .is_some_and(|(_, _, ok)| ok)
}

fn build_install_suggestions(
    os: &str,
    basalt_executable: Option<&str>,
    has_nvidia_gpu: bool,
    has_blackwell_gpu: bool,
    python: &PythonStatus,
    cuda: &CudaStatus,
    linux_pip_ready: bool,
) -> Vec<InstallSuggestion> {
    let mut items = Vec::new();
    let has_winget = os == "windows" && find_winget_bin().is_some();
    let has_brew = os == "macos" && find_brew_bin().is_some();
    let has_linux_pip = os == "linux" && linux_pip_ready && python.executable.is_some();

    if has_nvidia_gpu && has_blackwell_gpu {
        items.push(InstallSuggestion {
            id: "gpu".into(),
            title: "GPU NVIDIA Blackwell".into(),
            status: "ok".into(),
            summary: "Arquitectura óptima detectada para Basalt.".into(),
            command: None,
            url: None,
            can_auto_install: false,
        });
    } else if has_nvidia_gpu {
        items.push(InstallSuggestion {
            id: "gpu".into(),
            title: "GPU NVIDIA detectada".into(),
            status: "warn".into(),
            summary: "GPU NVIDIA presente, pero no es Blackwell (sm_100/sm_120); comprueba soporte de tu build de Basalt.".into(),
            command: None,
            url: Some("https://github.com/jesdga95/basalt".into()),
            can_auto_install: false,
        });
    } else {
        items.push(InstallSuggestion {
            id: "gpu".into(),
            title: "GPU NVIDIA no detectada".into(),
            status: "missing".into(),
            summary: if os == "macos" {
                "Basalt requiere GPU NVIDIA con CUDA 13 (no disponible nativamente en Apple Silicon)."
                    .into()
            } else {
                "No se detectó ninguna GPU NVIDIA mediante nvidia-smi.".into()
            },
            command: None,
            url: Some("https://www.nvidia.com/drivers".into()),
            can_auto_install: false,
        });
    }

    if cuda.needs_driver {
        let cmd = match os {
            "linux" => Some("sudo ubuntu-drivers install".into()),
            _ => None,
        };
        let summary = if os == "linux" {
            format!(
                "{} (En Ubuntu/Debian: ubuntu-drivers; en Fedora/Arch usa tu gestor de paquetes o la descarga oficial NVIDIA.)",
                cuda.recommendation
            )
        } else {
            cuda.recommendation.clone()
        };
        items.push(InstallSuggestion {
            id: "driver".into(),
            title: "Driver NVIDIA para CUDA 13".into(),
            status: "missing".into(),
            summary,
            command: cmd,
            url: Some("https://www.nvidia.com/drivers".into()),
            can_auto_install: false,
        });
    }

    if cuda.needs_cuda_13 || (os == "windows" && !cuda.cublas_13_ready) {
        let (cmd, can_auto, summary) = match os {
            "windows" => (
                Some("winget install --id Nvidia.CUDA -e --source winget".into()),
                has_winget,
                if !has_nvidia_gpu {
                    "No se detectó GPU NVIDIA aún, pero puedes instalar CUDA Toolkit 13 con winget o desde la descarga oficial de NVIDIA.".into()
                } else if has_winget {
                    "No se localizó cublas64_13.dll. Puedes instalar CUDA Toolkit 13 con winget o desde la descarga oficial de NVIDIA.".into()
                } else {
                    "No se localizó cublas64_13.dll y winget no está disponible en el equipo. Instala CUDA Toolkit 13 desde la descarga oficial de NVIDIA.".into()
                },
            ),
            "linux" => (
                Some(
                    python
                        .executable
                        .as_deref()
                        .map(|py| format!("{py} -m pip install nvidia-cublas-cu13"))
                        .unwrap_or_else(|| "python3 -m pip install nvidia-cublas-cu13".into()),
                ),
                has_linux_pip,
                if has_linux_pip {
                    "No se localizó libcublas.so.13. Instala CUDA Toolkit 13 o el paquete nvidia-cublas-cu13.".into()
                } else {
                    "No se localizó libcublas.so.13. En Linux (PEP 668 o sin pip), instala nvidia-cublas-cu13 dentro del .venv de Basalt o usa el paquete CUDA Toolkit 13 de tu distribución.".into()
                },
            ),
            _ => (
                None,
                false,
                "No se localizó cuBLAS 13. Instala CUDA Toolkit 13 desde la web oficial de NVIDIA."
                    .into(),
            ),
        };
        items.push(InstallSuggestion {
            id: "cuda".into(),
            title: "CUDA 13 / cuBLAS 13".into(),
            status: if has_nvidia_gpu { "missing" } else { "warn" }.into(),
            summary,
            command: cmd,
            url: Some("https://developer.nvidia.com/cuda-downloads".into()),
            can_auto_install: can_auto,
        });
    } else if has_nvidia_gpu {
        items.push(InstallSuggestion {
            id: "cuda".into(),
            title: "CUDA 13 / cuBLAS 13".into(),
            status: "ok".into(),
            summary: cuda.recommendation.clone(),
            command: None,
            url: None,
            can_auto_install: false,
        });
    }

    if python.needs_install {
        let (cmd, can_auto) = match os {
            "windows" => (
                Some("winget install --id Python.Python.3.12 -e --source winget".into()),
                has_winget,
            ),
            "macos" => (Some("brew install python@3.12".into()), has_brew),
            _ => (
                Some("sudo apt-get update && sudo apt-get install -y python3 python3-venv".into()),
                false,
            ),
        };
        let summary = if os == "linux" {
            format!(
                "{} (En Fedora usa dnf install python3; en Arch usa pacman -S python.)",
                python.recommendation
            )
        } else if os == "windows" && !has_winget {
            format!(
                "{} (winget no detectado; usa el instalador oficial de python.org.)",
                python.recommendation
            )
        } else if os == "macos" && !has_brew {
            format!(
                "{} (Homebrew no detectado; usa el instalador oficial de python.org.)",
                python.recommendation
            )
        } else {
            python.recommendation.clone()
        };
        items.push(InstallSuggestion {
            id: "python".into(),
            title: "Python 3.10+ (recomendado 3.12)".into(),
            status: if python.found {
                "warn".into()
            } else {
                "missing".into()
            },
            summary,
            command: cmd,
            url: Some("https://www.python.org/downloads/".into()),
            can_auto_install: can_auto,
        });
    } else {
        items.push(InstallSuggestion {
            id: "python".into(),
            title: "Python".into(),
            status: "ok".into(),
            summary: python.recommendation.clone(),
            command: None,
            url: None,
            can_auto_install: false,
        });
    }

    let basalt_ok = basalt_executable
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .is_some_and(|p| is_executable_file(Path::new(p)));
    items.push(InstallSuggestion {
        id: "basalt".into(),
        title: "Motor Basalt".into(),
        status: if basalt_ok {
            "ok".into()
        } else {
            "warn".into()
        },
        summary: if basalt_ok {
            "Binario ejecutable de Basalt localizado y listo.".into()
        } else {
            "Descarga o compila el motor Basalt y selecciona su binario en el paso de rutas.".into()
        },
        command: None,
        url: Some("https://github.com/jesdga95/basalt".into()),
        can_auto_install: false,
    });

    items
}

fn find_winget_bin() -> Option<PathBuf> {
    if !cfg!(windows) {
        return None;
    }
    if let Some(p) = find_in_path("winget.exe").or_else(|| find_in_path("winget")) {
        return Some(p);
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local)
            .join("Microsoft")
            .join("WindowsApps")
            .join("winget.exe");
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_brew_bin() -> Option<PathBuf> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    if let Some(p) = find_in_path("brew") {
        return Some(p);
    }
    for candidate in ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"] {
        let p = PathBuf::from(candidate);
        if is_executable_file(&p) {
            return Some(p);
        }
    }
    None
}

fn resolve_prereq_command(
    id: &str,
    python_path: Option<&str>,
) -> Result<(PathBuf, Vec<String>, String), String> {
    match (std::env::consts::OS, id) {
        ("windows", "python") => {
            let winget = find_winget_bin()
                .ok_or_else(|| "winget no está disponible en este equipo".to_string())?;
            let args = vec![
                "install".into(),
                "--id".into(),
                "Python.Python.3.12".into(),
                "-e".into(),
                "--source".into(),
                "winget".into(),
                "--accept-package-agreements".into(),
                "--accept-source-agreements".into(),
            ];
            Ok((
                winget,
                args,
                "winget install --id Python.Python.3.12 -e --source winget".into(),
            ))
        }
        ("windows", "cuda") => {
            let winget = find_winget_bin()
                .ok_or_else(|| "winget no está disponible en este equipo".to_string())?;
            let args = vec![
                "install".into(),
                "--id".into(),
                "Nvidia.CUDA".into(),
                "-e".into(),
                "--source".into(),
                "winget".into(),
                "--accept-package-agreements".into(),
                "--accept-source-agreements".into(),
            ];
            Ok((
                winget,
                args,
                "winget install --id Nvidia.CUDA -e --source winget".into(),
            ))
        }
        ("macos", "python") => {
            let brew = find_brew_bin()
                .ok_or_else(|| "Homebrew no está disponible en este equipo".to_string())?;
            Ok((
                brew,
                vec!["install".into(), "python@3.12".into()],
                "brew install python@3.12".into(),
            ))
        }
        ("linux", "cuda") => {
            let py = python_path
                .map(str::trim)
                .filter(|s| !s.is_empty() && is_executable_file(Path::new(s)))
                .map(PathBuf::from)
                .or_else(|| find_in_path("python3"))
                .ok_or_else(|| "python3 no está instalado para ejecutar pip".to_string())?;
            let label = format!("{} -m pip install nvidia-cublas-cu13", py.display());
            Ok((
                py,
                vec![
                    "-m".into(),
                    "pip".into(),
                    "install".into(),
                    "nvidia-cublas-cu13".into(),
                ],
                label,
            ))
        }
        _ => Err(format!(
            "la instalación automática de '{id}' no está soportada en {}",
            std::env::consts::OS
        )),
    }
}

fn is_benign_winget_code(code: Option<i32>) -> bool {
    // 3010 = reboot required; -1978335189 (0x8A15002B) = already installed / no upgrade; -1978335135 (0x8A150061) = already installed.
    matches!(
        code,
        Some(0) | Some(3010) | Some(-1978335189) | Some(-1978335135)
    )
}

async fn read_install_lines<R>(reader: R, tx: tokio::sync::mpsc::UnboundedSender<String>)
where
    R: tokio::io::AsyncRead + Unpin,
{
    let mut buf_reader = BufReader::new(reader);
    let mut raw = Vec::with_capacity(256);
    loop {
        raw.clear();
        match buf_reader.read_until(b'\n', &mut raw).await {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                let decoded = String::from_utf8_lossy(&raw);
                for part in decoded.split('\r') {
                    let trimmed = part.trim();
                    if !trimmed.is_empty() && tx.send(trimmed.to_string()).is_err() {
                        return;
                    }
                }
            }
        }
    }
}

/// Instala bajo demanda un prerrequisito permitido (`python` o `cuda`) sin shell y emitiendo progreso.
pub async fn install_prerequisite(
    app: &AppHandle,
    id: &str,
    python_path: Option<&str>,
) -> Result<InstallPrereqResult, String> {
    if INSTALL_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("ya hay una instalación en curso; espera a que finalice".to_string());
    }
    struct ResetInstall;
    impl Drop for ResetInstall {
        fn drop(&mut self) {
            INSTALL_CANCEL.store(false, Ordering::SeqCst);
            INSTALL_ACTIVE.store(false, Ordering::SeqCst);
        }
    }
    INSTALL_CANCEL.store(false, Ordering::SeqCst);
    let _guard = ResetInstall;

    let trimmed_id = id.trim().to_ascii_lowercase();
    let (program, args, command_label) = resolve_prereq_command(&trimmed_id, python_path)?;

    let emit = |stage: &str, line: String, ok: Option<bool>, exit_code: Option<i32>| {
        let _ = app.emit(
            EVENT_INSTALL_PROGRESS,
            InstallProgressEvent {
                id: trimmed_id.clone(),
                stage: stage.to_string(),
                line,
                ok,
                exit_code,
            },
        );
    };

    emit("starting", command_label.clone(), None, None);

    let mut cmd = Command::new(&program);
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(unix)]
    {
        cmd.process_group(0);
    }
    apply_no_window(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("no se pudo iniciar '{}': {e}", program.display()))?;
    let pid = child.id();

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let mut lines_buf: Vec<String> = Vec::new();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<String>();

    if let Some(out) = stdout {
        let tx_out = tx.clone();
        tokio::spawn(read_install_lines(out, tx_out));
    }
    if let Some(err) = stderr {
        let tx_err = tx.clone();
        tokio::spawn(read_install_lines(err, tx_err));
    }
    drop(tx);

    let deadline = tokio::time::Instant::now() + INSTALL_TIMEOUT;
    let mut cancelled = false;
    let mut timed_out = false;
    loop {
        if INSTALL_CANCEL.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }
        if tokio::time::Instant::now() >= deadline {
            timed_out = true;
            break;
        }
        match tokio::time::timeout(Duration::from_millis(200), rx.recv()).await {
            Ok(Some(line)) => {
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    if lines_buf.len() >= 120 {
                        lines_buf.remove(0);
                    }
                    lines_buf.push(trimmed.to_string());
                    emit("output", trimmed.to_string(), None, None);
                }
            }
            Ok(None) => break,
            Err(_) => continue,
        }
    }

    if cancelled || timed_out {
        if let Some(p) = pid {
            let _ = tokio::task::spawn_blocking(move || {
                crate::process_manager::kill_process_tree_by_pid_blocking(p);
            })
            .await;
        }
        let _ = child.kill().await;
        let msg = if cancelled {
            "instalación cancelada por el usuario".to_string()
        } else {
            "la instalación superó el tiempo máximo (15 min)".to_string()
        };
        emit(
            if cancelled { "cancelled" } else { "error" },
            msg.clone(),
            Some(false),
            None,
        );
        return Err(msg);
    }

    let status = match child.wait().await {
        Ok(st) => st,
        Err(e) => {
            let msg = format!("error esperando al instalador: {e}");
            emit("error", msg.clone(), Some(false), None);
            return Err(msg);
        }
    };

    let exit_code = status.code();
    let ok = status.success() || (cfg!(windows) && is_benign_winget_code(exit_code));
    let output = lines_buf.join("\n");
    emit(
        if ok { "completed" } else { "error" },
        if ok {
            if exit_code == Some(3010) {
                format!("Instalación de '{trimmed_id}' completada (se recomienda reiniciar el sistema).")
            } else {
                format!("Instalación de '{trimmed_id}' completada.")
            }
        } else {
            format!(
                "El instalador terminó con código {}.",
                exit_code
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| "desconocido".into())
            )
        },
        Some(ok),
        exit_code,
    );

    Ok(InstallPrereqResult {
        id: trimmed_id,
        ok,
        exit_code,
        command_label,
        output,
    })
}

fn nearest_existing_ancestor(path: &Path) -> PathBuf {
    let mut cur = path.to_path_buf();
    while !cur.exists() {
        let Some(parent) = cur.parent() else {
            break;
        };
        if parent == cur {
            break;
        }
        cur = parent.to_path_buf();
    }
    cur
}

#[cfg(windows)]
fn query_system_memory() -> MemoryInfo {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    // SAFETY: se inicializa dwLength al tamaño exacto de MEMORYSTATUSEX antes de la llamada.
    unsafe {
        let mut status: MEMORYSTATUSEX = std::mem::zeroed();
        status.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
        if GlobalMemoryStatusEx(&mut status) != 0 {
            MemoryInfo {
                total_mib: Some(status.ullTotalPhys / (1024 * 1024)),
                available_mib: Some(status.ullAvailPhys / (1024 * 1024)),
            }
        } else {
            MemoryInfo {
                total_mib: None,
                available_mib: None,
            }
        }
    }
}

#[cfg(any(target_os = "macos", test))]
fn parse_macos_vm_stat_available_mib(output: &str) -> Option<u64> {
    let mut page_size: Option<u64> = None;
    let mut free_pages: u64 = 0;
    let mut inactive_pages: u64 = 0;
    let mut speculative_pages: u64 = 0;

    for line in output.lines() {
        let trimmed = line.trim();
        if let Some(idx) = trimmed.find("page size of ") {
            let tail = &trimmed[idx + "page size of ".len()..];
            let digits: String = tail.chars().take_while(|c| c.is_ascii_digit()).collect();
            page_size = digits.parse::<u64>().ok();
        } else if let Some(rest) = trimmed.strip_prefix("Pages free:") {
            free_pages = parse_vm_stat_pages(rest);
        } else if let Some(rest) = trimmed.strip_prefix("Pages inactive:") {
            inactive_pages = parse_vm_stat_pages(rest);
        } else if let Some(rest) = trimmed.strip_prefix("Pages speculative:") {
            speculative_pages = parse_vm_stat_pages(rest);
        }
    }

    let size = page_size?;
    let avail_pages = free_pages
        .saturating_add(inactive_pages)
        .saturating_add(speculative_pages);
    (avail_pages > 0).then(|| avail_pages.saturating_mul(size) / (1024 * 1024))
}

#[cfg(any(target_os = "macos", test))]
fn parse_vm_stat_pages(raw: &str) -> u64 {
    let digits: String = raw
        .trim()
        .trim_end_matches('.')
        .chars()
        .filter(|c| c.is_ascii_digit())
        .collect();
    digits.parse::<u64>().unwrap_or(0)
}

#[cfg(unix)]
fn query_system_memory() -> MemoryInfo {
    if let Ok(meminfo) = fs::read_to_string("/proc/meminfo") {
        let mut total_kib = None;
        let mut avail_kib = None;
        for line in meminfo.lines() {
            if let Some(rest) = line.strip_prefix("MemTotal:") {
                total_kib = rest
                    .split_whitespace()
                    .next()
                    .and_then(|s| s.parse::<u64>().ok());
            } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
                avail_kib = rest
                    .split_whitespace()
                    .next()
                    .and_then(|s| s.parse::<u64>().ok());
            }
        }
        return MemoryInfo {
            total_mib: total_kib.map(|k| k / 1024),
            available_mib: avail_kib.map(|k| k / 1024),
        };
    }

    #[cfg(target_os = "macos")]
    {
        let mut total_bytes: u64 = 0;
        let mut len = std::mem::size_of::<u64>();
        let key = b"hw.memsize\0";
        // SAFETY: key está terminada en nulo y total_bytes/len apuntan a memoria válida.
        let rc = unsafe {
            libc::sysctlbyname(
                key.as_ptr() as *const libc::c_char,
                &mut total_bytes as *mut u64 as *mut libc::c_void,
                &mut len,
                std::ptr::null_mut(),
                0,
            )
        };
        if rc == 0 && total_bytes > 0 {
            let available_mib = std::process::Command::new("/usr/bin/vm_stat")
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .output()
                .ok()
                .filter(|o| o.status.success())
                .and_then(|o| {
                    parse_macos_vm_stat_available_mib(&String::from_utf8_lossy(&o.stdout))
                });
            return MemoryInfo {
                total_mib: Some(total_bytes / (1024 * 1024)),
                available_mib,
            };
        }
    }

    MemoryInfo {
        total_mib: None,
        available_mib: None,
    }
}

#[cfg(windows)]
pub fn query_disk_space(target_path: &Path) -> DiskSpaceInfo {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    let probe = nearest_existing_ancestor(target_path);
    let wide: Vec<u16> = probe
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let mut free_avail: u64 = 0;
    let mut total_bytes: u64 = 0;
    let mut total_free: u64 = 0;

    // SAFETY: wide es UTF-16 terminado en nulo y los punteros de salida son válidos.
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free_avail,
            &mut total_bytes,
            &mut total_free,
        )
    };
    if ok != 0 {
        DiskSpaceInfo {
            target_path: probe.to_string_lossy().into_owned(),
            free_bytes: Some(free_avail),
            total_bytes: Some(total_bytes),
        }
    } else {
        DiskSpaceInfo {
            target_path: probe.to_string_lossy().into_owned(),
            free_bytes: None,
            total_bytes: None,
        }
    }
}

#[cfg(unix)]
pub fn query_disk_space(target_path: &Path) -> DiskSpaceInfo {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;

    let probe = nearest_existing_ancestor(target_path);
    let Ok(c_path) = CString::new(probe.as_os_str().as_bytes()) else {
        return DiskSpaceInfo {
            target_path: probe.to_string_lossy().into_owned(),
            free_bytes: None,
            total_bytes: None,
        };
    };

    // SAFETY: c_path es CString válido terminado en nulo y stat se inicializa con zeroed().
    unsafe {
        let mut stat: libc::statvfs = std::mem::zeroed();
        if libc::statvfs(c_path.as_ptr(), &mut stat) == 0 {
            let frsize = stat.f_frsize as u64;
            let free = (stat.f_bavail as u64).saturating_mul(frsize);
            let total = (stat.f_blocks as u64).saturating_mul(frsize);
            DiskSpaceInfo {
                target_path: probe.to_string_lossy().into_owned(),
                free_bytes: Some(free),
                total_bytes: Some(total),
            }
        } else {
            DiskSpaceInfo {
                target_path: probe.to_string_lossy().into_owned(),
                free_bytes: None,
                total_bytes: None,
            }
        }
    }
}

#[cfg(test)]
#[path = "system_inspector_tests.rs"]
mod tests;
