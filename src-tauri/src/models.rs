use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Estado operativo del servidor Basalt.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ServerStatus {
    #[default]
    Stopped,
    Starting,
    Loading,
    Ready,
    Error,
}

impl ServerStatus {
    pub fn label_es(self) -> &'static str {
        match self {
            Self::Stopped => "Detenido",
            Self::Starting => "Iniciando",
            Self::Loading => "Cargando pesos",
            Self::Ready => "Listo",
            Self::Error => "Error",
        }
    }
}

/// Preferencias y rutas locales guardadas por Basalt Desktop.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default)]
    pub install_root: String,
    #[serde(default)]
    pub basalt_executable: String,
    #[serde(default)]
    pub models_dir: String,
    #[serde(default)]
    pub python_path: String,
    #[serde(default)]
    pub probe_executable: String,
    #[serde(default)]
    pub minimize_to_tray: bool,
    #[serde(default)]
    pub setup_completed: bool,
    #[serde(default)]
    pub language: String,
    #[serde(default)]
    pub last_config_path: String,
    #[serde(default)]
    pub active_profile_id: Option<String>,
}

/// Metadatos de un archivo de modelo `.basalt` encontrado en disco.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ModelFileInfo {
    pub name: String,
    pub file_name: String,
    pub path: String,
    pub size_bytes: u64,
}

/// Entrada local de modelo completo (`.basalt`) o descarga incompleta (`.part`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalModelEntry {
    pub name: String,
    pub file_name: String,
    pub path: String,
    pub size_bytes: u64,
    pub complete: bool,
    pub modified_at_ms: Option<u64>,
}

/// Perfil (preset) reutilizable de configuración de Basalt.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProfileRecord {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub executable: Option<String>,
    #[serde(default)]
    pub python_path: Option<String>,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
    /// Contenido de `basalt_config.json` v2.
    pub config: Value,
    /// Flags CLI adicionales que se pasan a `basalt serve`.
    #[serde(default)]
    pub extra_args: Vec<String>,
}

/// Resultado de la autodetección de rutas del entorno.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DetectedEnvironment {
    pub basalt_executable: Option<String>,
    #[serde(default)]
    pub basalt_executables: Vec<String>,
    pub probe_executable: Option<String>,
    pub models_dir: Option<String>,
    #[serde(default)]
    pub models_dirs: Vec<String>,
    #[serde(default)]
    pub discovered_models: Vec<ModelFileInfo>,
    pub python_path: Option<String>,
}

/// Nivel normalizado de una línea de log.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LogLevel {
    Debug,
    Info,
    Warn,
    Error,
}

/// Origen de una línea de log emitida por el proceso o el gestor.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LogStream {
    Stdout,
    Stderr,
    System,
}

/// Evento individual de log enviado en tiempo real a la interfaz.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: u64,
    pub timestamp_ms: u64,
    pub stream: LogStream,
    pub level: LogLevel,
    pub message: String,
    #[serde(default)]
    pub launch_id: Option<u64>,
}

/// Snapshot instantáneo del estado del servidor Basalt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSnapshot {
    pub status: ServerStatus,
    pub pid: Option<u32>,
    pub host: String,
    pub port: u16,
    pub config_path: Option<String>,
    pub command_line: Option<String>,
    pub load_percent: Option<f64>,
    pub message: Option<String>,
    pub exit_code: Option<i32>,
    pub last_error: Option<String>,
    pub started_at_ms: Option<u64>,
    pub model: Option<String>,
    pub max_context: Option<u64>,
    pub lazy_ready: bool,
}

impl Default for ServerSnapshot {
    fn default() -> Self {
        Self {
            status: ServerStatus::Stopped,
            pid: None,
            host: "127.0.0.1".to_string(),
            port: 8080,
            config_path: None,
            command_line: None,
            load_percent: None,
            message: None,
            exit_code: None,
            last_error: None,
            started_at_ms: None,
            model: None,
            max_context: None,
            lazy_ready: false,
        }
    }
}

/// Opciones para lanzar `basalt serve`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartServerOptions {
    pub executable: String,
    #[serde(default)]
    pub python_path: Option<String>,
    #[serde(default)]
    pub config_path: Option<String>,
    /// Contenido JSON v2 a escribir en `config_path` (o en el archivo runtime por defecto).
    #[serde(default)]
    pub config_json: Option<Value>,
    #[serde(default)]
    pub extra_args: Vec<String>,
    /// Argumentos extra en formato cadena de texto (se tokenizan sin usar shell).
    #[serde(default)]
    pub extra_args_raw: Option<String>,
    #[serde(default = "default_host")]
    pub host: String,
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default)]
    pub working_dir: Option<String>,
}

fn default_host() -> String {
    "127.0.0.1".to_string()
}

fn default_port() -> u16 {
    8080
}

/// Resultado de un chequeo individual de `basalt doctor`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorCheck {
    pub id: String,
    /// `ok`, `warn` o `fail`.
    pub status: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorPython {
    pub version: Option<String>,
    pub executable: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorDriver {
    pub name: Option<String>,
    pub cuda: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorGpu {
    pub index: u32,
    pub name: String,
    pub arch: Option<String>,
    #[serde(alias = "vram_mib")]
    pub vram_mib: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorCublas {
    pub found: bool,
    pub path: Option<String>,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorCuda {
    pub cublas: Option<DoctorCublas>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorRam {
    #[serde(alias = "total_mib")]
    pub total_mib: Option<u64>,
    #[serde(alias = "available_mib")]
    pub available_mib: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DoctorDisk {
    pub path: Option<String>,
    #[serde(alias = "free_bytes")]
    pub free_bytes: Option<u64>,
    #[serde(alias = "total_bytes")]
    pub total_bytes: Option<u64>,
}

/// Informe completo devuelto por `run_doctor`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DoctorReport {
    pub schema: Option<u32>,
    pub ok: bool,
    pub used_json: bool,
    pub exit_code: Option<i32>,
    pub python: Option<DoctorPython>,
    pub driver: Option<DoctorDriver>,
    pub gpus: Vec<DoctorGpu>,
    pub cuda: Option<DoctorCuda>,
    pub ram: Option<DoctorRam>,
    pub disk: Option<DoctorDisk>,
    pub checks: Vec<DoctorCheck>,
    pub raw_output: String,
}

/// Resultado de ejecutar `basalt-probe` para sugerir `--pool-workers`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub found: bool,
    pub executable_path: Option<String>,
    pub suggested_pool_workers: Option<u32>,
    pub exit_code: Option<i32>,
    pub message: String,
    pub raw_output: String,
}

/// Respuesta normalizada de `GET /health` del servidor Basalt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub reachable: bool,
    pub http_status: Option<u16>,
    pub status: ServerStatus,
    pub service: Option<String>,
    pub loaded: Option<bool>,
    pub loading: Option<bool>,
    pub percent: Option<f64>,
    pub progress: Option<f64>,
    pub message: Option<String>,
    pub model: Option<String>,
    pub max_context: Option<u64>,
    pub images: Option<bool>,
    pub api_key_required: Option<bool>,
    pub error: Option<String>,
}

/// Modelo reportado por `GET /v1/status` del servidor Basalt.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LoadedModelInfo {
    pub id: String,
    /// `loaded`, `loading`, `unloaded` o `failed`.
    pub status: String,
    pub context_length: Option<u64>,
    pub asleep: bool,
    pub running: Option<u64>,
}

/// Proceso del motor/servidor `basalt` detectado en el sistema operativo.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BasaltProcessInfo {
    pub pid: u32,
    pub name: String,
    pub command_line: Option<String>,
    pub managed: bool,
}

/// Telemetría en vivo reportada por `GET /metrics` y `GET /v1/status` de Basalt (con fallback `nvidia-smi`).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GpuTelemetry {
    pub index: Option<u32>,
    pub name: Option<String>,
    pub bus: Option<String>,
    pub used_mib: Option<u64>,
    pub total_mib: Option<u64>,
    pub peak_mib: Option<u64>,
    pub util_pct: Option<f64>,
    pub temp_c: Option<f64>,
    pub power_w: Option<f64>,
    pub power_limit_w: Option<f64>,
    pub pcie_gen: Option<u32>,
    pub pcie_gen_max: Option<u32>,
    pub pcie_width: Option<u32>,
    pub pcie_rx_mb: Option<f64>,
    pub pcie_tx_mb: Option<f64>,
    pub sm_clock_mhz: Option<u32>,
    pub mem_clock_mhz: Option<u32>,
    pub throttle: Option<String>,
    pub expert_slots: Option<u64>,
    pub h2d_gbps: Option<f64>,
    pub vram_experts_mib: Option<u64>,
    pub vram_kv_mib: Option<u64>,
    pub vram_other_mib: Option<u64>,
    pub source: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RamTelemetry {
    pub used_gib: Option<f64>,
    pub total_gib: Option<f64>,
    pub experts_gib: Option<f64>,
    pub page_cache_gib: Option<f64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConcurrencyTelemetry {
    pub running: Option<u64>,
    pub queued: Option<u64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LastTimings {
    pub at: Option<u64>,
    pub prompt_n: Option<u64>,
    pub prompt_per_second: Option<f64>,
    pub predicted_n: Option<u64>,
    pub predicted_per_second: Option<f64>,
    pub cache_n: Option<u64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ServerTelemetry {
    pub uptime_s: Option<u64>,
    pub gpu: Option<GpuTelemetry>,
    #[serde(default)]
    pub gpus: Vec<GpuTelemetry>,
    pub ram: Option<RamTelemetry>,
    pub cpu_pct: Option<f64>,
    pub disk_read_mb: Option<f64>,
    pub driver: Option<String>,
    pub cuda: Option<String>,
    pub live_state: Option<String>,
    pub live_tok_s: Option<f64>,
    pub live_prefill_tok_s: Option<f64>,
    pub concurrency: Option<ConcurrencyTelemetry>,
    pub last_timings: Option<LastTimings>,
}

/// Instantánea combinada de modelos cargados, telemetría y procesos `basalt` vivos.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LoadedModelsSnapshot {
    pub server_reachable: bool,
    pub models: Vec<LoadedModelInfo>,
    pub telemetry: Option<ServerTelemetry>,
    pub processes: Vec<BasaltProcessInfo>,
}

/// Información de actualización de la propia aplicación Basalt Desktop.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub latest_tag: String,
    pub update_available: bool,
    pub release_url: String,
    pub published_at: Option<String>,
}

/// Devuelve la marca de tiempo actual en milisegundos desde Unix epoch.
pub fn now_epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
