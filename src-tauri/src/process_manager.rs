use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{Mutex, RwLock};

use crate::config_manager::{
    collect_candidate_home_roots, find_in_path, path_dedup_key, strip_json_line_comments,
    ConfigManager,
};
use crate::models::{
    now_epoch_ms, BasaltProcessInfo, DoctorCheck, DoctorCuda, DoctorDisk, DoctorDriver, DoctorGpu,
    DoctorPython, DoctorRam, DoctorReport, LogEntry, LogLevel, LogStream, ProbeResult,
    ServerSnapshot, ServerStatus, StartServerOptions,
};
use crate::tray;

pub const EVENT_LOG: &str = "basalt://log";
pub const EVENT_STATUS: &str = "basalt://status";
const MAX_LOG_ENTRIES: usize = 2000;
const GRACEFUL_STOP_TIMEOUT: Duration = Duration::from_secs(5);

struct RunningChild {
    pid: u32,
    child: Arc<Mutex<Child>>,
    #[cfg(windows)]
    job: Option<WinJobObject>,
    stopping: Arc<std::sync::atomic::AtomicBool>,
}

/// Gestiona el ciclo de vida de `basalt serve`, logs en vivo, `basalt doctor` y `basalt-probe`.
#[derive(Clone)]
pub struct ProcessManager {
    inner: Arc<ProcessManagerInner>,
}

struct ProcessManagerInner {
    running: Mutex<Option<RunningChild>>,
    starting: AtomicBool,
    managed_pid: AtomicU32,
    shutting_down: AtomicBool,
    snapshot: RwLock<ServerSnapshot>,
    logs: RwLock<VecDeque<LogEntry>>,
    next_log_id: AtomicU64,
    next_launch_id: AtomicU64,
}

impl Default for ProcessManager {
    fn default() -> Self {
        Self::new()
    }
}

/// Datos normalizados de `/health` usados para sincronizar el snapshot del servidor.
pub struct HealthUpdate {
    pub status: ServerStatus,
    pub load_percent: Option<f64>,
    pub message: Option<String>,
    pub model: Option<String>,
    pub max_context: Option<u64>,
    pub lazy_ready: bool,
}

impl ProcessManager {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(ProcessManagerInner {
                running: Mutex::new(None),
                starting: AtomicBool::new(false),
                managed_pid: AtomicU32::new(0),
                shutting_down: AtomicBool::new(false),
                snapshot: RwLock::new(ServerSnapshot::default()),
                logs: RwLock::new(VecDeque::with_capacity(512)),
                next_log_id: AtomicU64::new(1),
                next_launch_id: AtomicU64::new(1),
            }),
        }
    }

    pub async fn snapshot(&self) -> ServerSnapshot {
        self.inner.snapshot.read().await.clone()
    }

    pub async fn update_from_health(
        &self,
        app: &AppHandle,
        update: HealthUpdate,
    ) -> ServerSnapshot {
        let updated = {
            let mut snap = self.inner.snapshot.write().await;
            // Solo actualizar si hay un proceso gestionado activo.
            if snap.pid.is_some() {
                snap.status = update.status;
                snap.load_percent = update.load_percent;
                snap.message = update.message;
                if update.model.is_some() {
                    snap.model = update.model;
                }
                if update.max_context.is_some() {
                    snap.max_context = update.max_context;
                }
                snap.lazy_ready = update.lazy_ready;
            }
            snap.clone()
        };
        let _ = app.emit(EVENT_STATUS, &updated);
        tray::update_tray_status(app, updated.status);
        updated
    }

    pub async fn recent_logs(&self, limit: Option<usize>) -> Vec<LogEntry> {
        let logs = self.inner.logs.read().await;
        match limit {
            Some(n) if n < logs.len() => logs.iter().skip(logs.len() - n).cloned().collect(),
            _ => logs.iter().cloned().collect(),
        }
    }

    pub async fn clear_logs(&self) {
        self.inner.logs.write().await.clear();
    }

    pub async fn is_running(&self) -> bool {
        self.inner.running.lock().await.is_some()
    }

    pub async fn start(
        &self,
        app: &AppHandle,
        config_manager: &ConfigManager,
        options: StartServerOptions,
    ) -> Result<ServerSnapshot, String> {
        if self
            .inner
            .starting
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err("el servidor Basalt ya se está iniciando".to_string());
        }
        struct ResetStarting<'a>(&'a AtomicBool);
        impl Drop for ResetStarting<'_> {
            fn drop(&mut self) {
                self.0.store(false, Ordering::SeqCst);
            }
        }
        let _starting_guard = ResetStarting(&self.inner.starting);

        if self.inner.running.lock().await.is_some() {
            return Err(
                "el servidor Basalt ya está en ejecución; deténlo o usa Reiniciar".to_string(),
            );
        }

        // Validación y escritura de disco ocurren fuera del mutex `running` para no bloquear el cierre de la UI.
        let executable = options.executable.trim().to_string();
        if executable.is_empty() {
            return Err("debes seleccionar la ruta del ejecutable basalt".to_string());
        }
        let exec_path = PathBuf::from(&executable);
        if !exec_path.is_file() {
            return Err(format!("el ejecutable '{}' no existe", exec_path.display()));
        }

        let config_path = match options
            .config_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(custom) => PathBuf::from(custom),
            None => config_manager.runtime_config_path(),
        };

        if let Some(ref cfg_json) = options.config_json {
            validate_config_models_exist(cfg_json, &config_path)?;
            config_manager.write_config_file(&config_path, cfg_json)?;
        } else if !config_path.is_file() {
            return Err(format!(
                "el archivo de configuración '{}' no existe",
                config_path.display()
            ));
        } else if let Ok(raw_cfg) = std::fs::read_to_string(&config_path) {
            let without_bom = raw_cfg.strip_prefix('\u{FEFF}').unwrap_or(&raw_cfg);
            let cleaned = strip_json_line_comments(without_bom);
            if let Ok(parsed) = serde_json::from_str::<Value>(&cleaned) {
                validate_config_models_exist(&parsed, &config_path)?;
            }
        }

        let extra_args = merge_extra_args(&options.extra_args, options.extra_args_raw.as_deref())?;
        let effective_python =
            resolve_python_for_executable(&exec_path, options.python_path.as_deref());
        let python_changed = effective_python.as_deref()
            != options
                .python_path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty());
        let args = build_serve_args(&config_path, effective_python.as_deref(), &extra_args);
        let command_line = format_command_line(&executable, &args);

        let mut running_guard = self.inner.running.lock().await;
        if running_guard.is_some() {
            return Err(
                "el servidor Basalt ya está en ejecución; deténlo o usa Reiniciar".to_string(),
            );
        }

        let mut cmd = Command::new(&exec_path);
        cmd.args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        if let Some(ref wd) = options
            .working_dir
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            cmd.current_dir(wd);
        } else if let Some(parent) = config_path.parent() {
            cmd.current_dir(parent);
        }

        configure_command_isolation(&mut cmd);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("no se pudo iniciar '{}': {e}", exec_path.display()))?;
        let pid = child
            .id()
            .ok_or_else(|| "no se pudo obtener el PID del proceso Basalt".to_string())?;

        #[cfg(windows)]
        let job = match attach_windows_job(&child) {
            Ok(j) => Some(j),
            Err(err) => {
                self.push_log(
                    app,
                    LogStream::System,
                    LogLevel::Warn,
                    format!("No se pudo adjuntar Job Object en Windows (se usará taskkill): {err}"),
                )
                .await;
                None
            }
        };

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let child_arc = Arc::new(Mutex::new(child));
        let stopping = Arc::new(std::sync::atomic::AtomicBool::new(false));

        self.inner.managed_pid.store(pid, Ordering::SeqCst);
        *running_guard = Some(RunningChild {
            pid,
            child: Arc::clone(&child_arc),
            #[cfg(windows)]
            job,
            stopping: Arc::clone(&stopping),
        });
        drop(running_guard);

        let snap = {
            let mut s = self.inner.snapshot.write().await;
            *s = ServerSnapshot {
                status: ServerStatus::Starting,
                pid: Some(pid),
                host: options.host.clone(),
                port: options.port,
                config_path: Some(config_path.to_string_lossy().into_owned()),
                command_line: Some(command_line.clone()),
                load_percent: None,
                message: Some("Iniciando proceso Basalt…".to_string()),
                exit_code: None,
                last_error: None,
                started_at_ms: Some(now_epoch_ms()),
                model: None,
                max_context: None,
                lazy_ready: false,
            };
            s.clone()
        };

        let launch_id = self.inner.next_launch_id.fetch_add(1, Ordering::Relaxed);
        let _ = app.emit(EVENT_STATUS, &snap);
        tray::update_tray_status(app, snap.status);
        if python_changed {
            if let Some(ref chosen) = effective_python {
                self.push_log_for_launch(
                    app,
                    LogStream::System,
                    LogLevel::Info,
                    format!("Python seleccionado por compatibilidad de uv.lock: {chosen}"),
                    Some(launch_id),
                )
                .await;
            }
        }
        self.push_log_for_launch(
            app,
            LogStream::System,
            LogLevel::Info,
            format!("Lanzando (PID {pid}): {command_line}"),
            Some(launch_id),
        )
        .await;

        if let Some(out) = stdout {
            let pm = self.clone();
            let app_clone = app.clone();
            tokio::spawn(async move {
                stream_reader(pm, app_clone, out, LogStream::Stdout, launch_id).await;
            });
        }
        if let Some(err) = stderr {
            let pm = self.clone();
            let app_clone = app.clone();
            tokio::spawn(async move {
                stream_reader(pm, app_clone, err, LogStream::Stderr, launch_id).await;
            });
        }

        // Tarea supervisora que detecta la salida del proceso hijo y evita estados obsoletos.
        let pm = self.clone();
        let app_clone = app.clone();
        tokio::spawn(async move {
            monitor_child_exit(pm, app_clone, child_arc, pid, stopping, launch_id).await;
        });

        Ok(snap)
    }

    pub async fn stop(&self, app: &AppHandle) -> Result<ServerSnapshot, String> {
        let running = self.inner.running.lock().await.take();
        if let Some(entry) = running {
            self.inner.managed_pid.store(0, Ordering::SeqCst);
            entry.stopping.store(true, Ordering::SeqCst);
            self.push_log(
                app,
                LogStream::System,
                LogLevel::Info,
                format!("Deteniendo árbol de procesos Basalt (PID {})…", entry.pid),
            )
            .await;

            terminate_process_tree(&entry).await;
        }

        let snap = {
            let mut s = self.inner.snapshot.write().await;
            s.status = ServerStatus::Stopped;
            s.pid = None;
            s.load_percent = None;
            s.message = Some("Servidor detenido".to_string());
            s.lazy_ready = false;
            s.clone()
        };
        let _ = app.emit(EVENT_STATUS, &snap);
        tray::update_tray_status(app, snap.status);
        Ok(snap)
    }

    pub async fn restart(
        &self,
        app: &AppHandle,
        config_manager: &ConfigManager,
        options: StartServerOptions,
    ) -> Result<ServerSnapshot, String> {
        if self.is_running().await {
            let prev = self.snapshot().await;
            self.stop(app).await?;
            let host = crate::platform::normalize_connect_host(&prev.host);
            let addr = crate::platform::format_host_port(&host, prev.port);
            let deadline = std::time::Instant::now() + Duration::from_millis(2500);
            while std::time::Instant::now() < deadline {
                if tokio::net::TcpStream::connect(&addr).await.is_err() {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(120)).await;
            }
        }
        self.start(app, config_manager, options).await
    }

    /// Parada síncrona garantizada al cerrar la aplicación (sin `block_on` en el hilo UI).
    pub fn stop_blocking(&self) {
        if let Ok(mut guard) = self.inner.running.try_lock() {
            if let Some(entry) = guard.take() {
                self.inner.managed_pid.store(0, Ordering::SeqCst);
                entry.stopping.store(true, Ordering::SeqCst);
                terminate_process_tree_blocking(&entry);
            }
            return;
        }
        let pid = self.inner.managed_pid.swap(0, Ordering::SeqCst);
        if pid > 0 {
            kill_process_tree_by_pid_blocking(pid);
        }
    }

    /// Detiene el servidor gestionado y cualquier otro proceso `basalt` vivo en el equipo.
    pub async fn stop_all(&self, app: &AppHandle) -> Result<usize, String> {
        let mut stopped = 0usize;
        if self.is_running().await {
            self.stop(app).await?;
            stopped += 1;
        } else {
            let snap = {
                let mut s = self.inner.snapshot.write().await;
                s.status = ServerStatus::Stopped;
                s.pid = None;
                s.load_percent = None;
                s.lazy_ready = false;
                s.clone()
            };
            let _ = app.emit(EVENT_STATUS, &snap);
            tray::update_tray_status(app, snap.status);
        }
        let extra = tokio::task::spawn_blocking(terminate_other_basalt_processes_blocking)
            .await
            .map_err(|e| format!("error al detener procesos basalt: {e}"))?;
        stopped += extra;
        if extra > 0 {
            self.push_log(
                app,
                LogStream::System,
                LogLevel::Info,
                format!("Detenido(s) {extra} proceso(s) basalt externo(s)."),
            )
            .await;
        }
        Ok(stopped)
    }

    /// Detiene un proceso `basalt` específico por PID (gestionado o externo).
    pub async fn stop_process_by_pid(&self, app: &AppHandle, pid: u32) -> Result<bool, String> {
        if pid == std::process::id() {
            return Err("no se puede detener la propia aplicación Basalt Desktop".to_string());
        }
        let managed_pid = self.snapshot().await.pid;
        if managed_pid == Some(pid) {
            self.stop(app).await?;
            return Ok(true);
        }
        let found = tokio::task::spawn_blocking(move || {
            list_basalt_processes(None)
                .into_iter()
                .any(|p| p.pid == pid)
        })
        .await
        .map_err(|e| format!("error al verificar procesos basalt: {e}"))?;
        if !found {
            return Ok(false);
        }
        tokio::task::spawn_blocking(move || kill_process_tree_by_pid_blocking(pid))
            .await
            .map_err(|e| format!("error al detener el proceso {pid}: {e}"))?;
        self.push_log(
            app,
            LogStream::System,
            LogLevel::Info,
            format!("Proceso basalt externo (PID {pid}) detenido."),
        )
        .await;
        Ok(true)
    }

    /// Cierre síncrono completo al salir de la app (idempotente para evitar doble apagado).
    pub fn stop_all_blocking(&self) {
        if self
            .inner
            .shutting_down
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }
        self.stop_blocking();
        let _ = terminate_other_basalt_processes_blocking();
    }

    pub async fn push_log(
        &self,
        app: &AppHandle,
        stream: LogStream,
        level: LogLevel,
        message: String,
    ) {
        self.push_log_for_launch(app, stream, level, message, None)
            .await;
    }

    pub async fn push_log_for_launch(
        &self,
        app: &AppHandle,
        stream: LogStream,
        level: LogLevel,
        message: String,
        launch_id: Option<u64>,
    ) {
        let entry = LogEntry {
            id: self.inner.next_log_id.fetch_add(1, Ordering::Relaxed),
            timestamp_ms: now_epoch_ms(),
            stream,
            level,
            message,
            launch_id,
        };
        {
            let mut logs = self.inner.logs.write().await;
            if logs.len() >= MAX_LOG_ENTRIES {
                logs.pop_front();
            }
            logs.push_back(entry.clone());
        }
        let _ = app.emit(EVENT_LOG, &entry);
    }
}

async fn stream_reader<R>(
    pm: ProcessManager,
    app: AppHandle,
    reader: R,
    stream: LogStream,
    launch_id: u64,
) where
    R: tokio::io::AsyncRead + Unpin,
{
    let mut buf_reader = BufReader::new(reader);
    let mut raw = Vec::with_capacity(512);
    loop {
        raw.clear();
        match buf_reader.read_until(b'\n', &mut raw).await {
            Ok(0) => break,
            Ok(_) => {
                while matches!(raw.last(), Some(b'\n' | b'\r')) {
                    raw.pop();
                }
                let decoded = String::from_utf8_lossy(&raw);
                let clean = strip_ansi_codes(&decoded);
                let level = classify_log_level(&clean, stream);
                pm.push_log_for_launch(&app, stream, level, clean, Some(launch_id))
                    .await;
            }
            Err(_) => break,
        }
    }
}

async fn monitor_child_exit(
    pm: ProcessManager,
    app: AppHandle,
    child_arc: Arc<Mutex<Child>>,
    pid: u32,
    stopping: Arc<std::sync::atomic::AtomicBool>,
    launch_id: u64,
) {
    let status = loop {
        {
            let mut child = child_arc.lock().await;
            match child.try_wait() {
                Ok(Some(st)) => break Some(st),
                Ok(None) => {}
                Err(_) => break None,
            }
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    };

    let was_stopping = stopping.load(Ordering::SeqCst);
    {
        let mut guard = pm.inner.running.lock().await;
        if guard.as_ref().is_some_and(|r| r.pid == pid) {
            guard.take();
        }
    }

    let exit_code = status.and_then(|s| s.code());
    let (new_status, message, last_error, log_level) = if was_stopping || exit_code == Some(0) {
        (
            ServerStatus::Stopped,
            Some("Servidor detenido".to_string()),
            None,
            LogLevel::Info,
        )
    } else {
        let msg = match exit_code {
            Some(code) => format!("Basalt terminó inesperadamente (código {code})"),
            None => "Basalt terminó inesperadamente".to_string(),
        };
        (
            ServerStatus::Error,
            Some(msg.clone()),
            Some(msg),
            LogLevel::Error,
        )
    };

    let (was_current, snap) = {
        let mut s = pm.inner.snapshot.write().await;
        if s.pid == Some(pid) {
            pm.inner.managed_pid.store(0, Ordering::SeqCst);
            s.status = new_status;
            s.pid = None;
            s.load_percent = None;
            s.exit_code = exit_code;
            s.message = message.clone();
            s.last_error = last_error;
            s.lazy_ready = false;
            (true, s.clone())
        } else {
            (false, s.clone())
        }
    };

    if was_current {
        let _ = app.emit(EVENT_STATUS, &snap);
        tray::update_tray_status(&app, snap.status);
        if let Some(msg) = message {
            pm.push_log_for_launch(&app, LogStream::System, log_level, msg, Some(launch_id))
                .await;
        }
    }
}

/// Verifica antes de lanzar `basalt serve` que cada ruta `model` en `basalt_config.json`
/// exista en disco (resuelve rutas relativas respecto al directorio del archivo de configuración).
pub fn validate_config_models_exist(config: &Value, config_path: &Path) -> Result<(), String> {
    let Some(models) = config.get("models").and_then(Value::as_array) else {
        return Ok(());
    };
    let base_dir = config_path.parent().unwrap_or_else(|| Path::new("."));
    for (idx, entry) in models.iter().enumerate() {
        let Some(raw_model) = entry.get("model").and_then(Value::as_str) else {
            continue;
        };
        let trimmed = raw_model.trim();
        if trimmed.is_empty() {
            return Err(format!(
                "modelo #{}: la clave 'model' está vacía en basalt_config.json",
                idx + 1
            ));
        }
        let candidate = Path::new(trimmed);
        let resolved = if candidate.is_absolute() {
            candidate.to_path_buf()
        } else {
            base_dir.join(candidate)
        };
        if !resolved.is_file() {
            return Err(format!(
                "archivo .basalt no encontrado: {} (elige un modelo válido antes de lanzar)",
                resolved.display()
            ));
        }
    }
    Ok(())
}

/// Lee `uv.lock` normalizando finales de línea (`CRLF` → `LF`) para evitar falsos desacuerdos.
pub(crate) fn read_normalized_lock(dir: &Path) -> Option<Vec<u8>> {
    let bytes = std::fs::read(dir.join("uv.lock")).ok()?;
    Some(bytes.into_iter().filter(|b| *b != b'\r').collect())
}

fn venv_owning_dir(py_path: &Path) -> Option<PathBuf> {
    let parent = py_path.parent()?;
    let name = parent.file_name()?.to_str()?;
    if name.eq_ignore_ascii_case("scripts") || name.eq_ignore_ascii_case("bin") {
        let venv = parent.parent()?;
        if venv
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.eq_ignore_ascii_case(".venv") || n.eq_ignore_ascii_case("venv"))
        {
            return venv.parent().map(Path::to_path_buf);
        }
    }
    None
}

fn relative_venv_python() -> PathBuf {
    if cfg!(windows) {
        Path::new(".venv").join("Scripts").join("python.exe")
    } else {
        Path::new(".venv").join("bin").join("python")
    }
}

/// Resuelve el intérprete Python más compatible para un ejecutable Basalt.
/// Prioriza un `.venv` propio o uno cuyo `uv.lock` coincida exactamente con el del ejecutable
/// (revisando `--python` configurado, carpetas hermanas y otras instalaciones `~/basalt*`).
pub fn resolve_python_for_executable(
    exec_path: &Path,
    configured_python: Option<&str>,
) -> Option<String> {
    let fallback = configured_python
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let exe_dir = exec_path.parent()?;
    let root = if exe_dir
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("bin"))
    {
        exe_dir.parent().unwrap_or(exe_dir)
    } else {
        exe_dir
    };

    let rel_py = relative_venv_python();
    let root_lock = read_normalized_lock(root);

    // 1. Si el Python configurado ya vive dentro de `root`, se respeta siempre.
    if let Some(ref py) = fallback {
        let py_path = Path::new(py);
        let inside_root = if cfg!(windows) {
            let py_low = py_path.to_string_lossy().replace('/', "\\").to_lowercase();
            let root_low = root.to_string_lossy().replace('/', "\\").to_lowercase();
            py_low == root_low
                || py_low.starts_with(&format!("{}\\", root_low.trim_end_matches('\\')))
        } else {
            py_path.starts_with(root)
        };
        if inside_root {
            return Some(py.clone());
        }
    }

    // 2. El `.venv` propio del ejecutable siempre manda.
    let own_venv = root.join(&rel_py);
    if own_venv.is_file() {
        return Some(own_venv.to_string_lossy().into_owned());
    }

    // Recopila candidatos externos (hermanos + otras instalaciones Basalt en home/sistema).
    let mut sibling_candidates = Vec::new();
    if let Some(parent) = root.parent() {
        sibling_candidates.push(parent.join("src").join(&rel_py));
        sibling_candidates.push(parent.join(&rel_py));
    }

    let mut seen = std::collections::HashSet::new();
    let mut push_unique = |list: &mut Vec<PathBuf>, p: PathBuf| {
        if p.is_file() {
            let key = path_dedup_key(&p.to_string_lossy());
            if seen.insert(key) {
                list.push(p);
            }
        }
    };

    let mut extra_candidates = Vec::new();
    for home_root in collect_candidate_home_roots() {
        push_unique(&mut extra_candidates, home_root.join(&rel_py));
        if let Ok(entries) = std::fs::read_dir(&home_root) {
            for entry in entries.flatten() {
                let sub = entry.path();
                if sub.is_dir() {
                    push_unique(&mut extra_candidates, sub.join(&rel_py));
                }
            }
        }
    }

    // 3. Si `root` tiene `uv.lock`, busca primero un `.venv` con `uv.lock` idéntico.
    if let Some(ref expected_lock) = root_lock {
        // 3a. Hermanos con `uv.lock` idéntico.
        for cand in &sibling_candidates {
            if !cand.is_file() {
                continue;
            }
            if let Some(owner) = venv_owning_dir(cand) {
                if read_normalized_lock(&owner).as_ref() == Some(expected_lock) {
                    return Some(cand.to_string_lossy().into_owned());
                }
            }
        }
        // 3b. El Python configurado si su `uv.lock` coincide exactamente.
        if let Some(ref py) = fallback {
            let py_path = Path::new(py);
            if py_path.is_file() {
                if let Some(owner) = venv_owning_dir(py_path) {
                    if read_normalized_lock(&owner).as_ref() == Some(expected_lock) {
                        return Some(py.clone());
                    }
                }
            }
        }
        // 3c. Cualquier otra instalación Basalt con `uv.lock` idéntico.
        for cand in &extra_candidates {
            if let Some(owner) = venv_owning_dir(cand) {
                if read_normalized_lock(&owner).as_ref() == Some(expected_lock) {
                    return Some(cand.to_string_lossy().into_owned());
                }
            }
        }
    }

    // 4. Sin coincidencia exacta (o sin `uv.lock` en `root`): usa hermano compatible sin conflicto.
    for cand in sibling_candidates {
        if !cand.is_file() {
            continue;
        }
        if let Some(ref expected_lock) = root_lock {
            if let Some(owner) = venv_owning_dir(&cand) {
                if let Some(sib_lock) = read_normalized_lock(&owner) {
                    if sib_lock != *expected_lock {
                        continue;
                    }
                }
            }
        }
        return Some(cand.to_string_lossy().into_owned());
    }

    fallback
}

/// Construye el vector de argumentos exacto para `basalt serve`.
pub fn build_serve_args(
    config_path: &Path,
    python_path: Option<&str>,
    extra_args: &[String],
) -> Vec<String> {
    let mut args = vec![
        "serve".to_string(),
        "--config".to_string(),
        config_path.to_string_lossy().into_owned(),
    ];

    if let Some(py) = python_path.map(str::trim).filter(|s| !s.is_empty()) {
        let already_set = extra_args
            .iter()
            .any(|a| a == "--python" || a.starts_with("--python="));
        if !already_set {
            args.push("--python".to_string());
            args.push(py.to_string());
        }
    }

    args.extend(extra_args.iter().cloned());
    args
}

pub fn merge_extra_args(list: &[String], raw: Option<&str>) -> Result<Vec<String>, String> {
    let mut out: Vec<String> = list
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if let Some(raw_str) = raw.map(str::trim).filter(|s| !s.is_empty()) {
        out.extend(split_cli_args(raw_str)?);
    }
    Ok(out)
}

/// Tokeniza argumentos CLI respetando comillas simples, dobles y escapes sin invocar shell.
pub fn split_cli_args(input: &str) -> Result<Vec<String>, String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut token_started = false;
    let mut chars = input.chars().peekable();

    while let Some(c) = chars.next() {
        if in_single {
            if c == '\'' {
                in_single = false;
            } else {
                current.push(c);
            }
            continue;
        }
        if in_double {
            if c == '"' {
                in_double = false;
            } else if c == '\\' {
                if let Some(next) = chars.peek() {
                    if *next == '"' || *next == '\\' {
                        current.push(*next);
                        chars.next();
                    } else {
                        current.push(c);
                    }
                } else {
                    current.push(c);
                }
            } else {
                current.push(c);
            }
            continue;
        }

        match c {
            '\'' => {
                in_single = true;
                token_started = true;
            }
            '"' => {
                in_double = true;
                token_started = true;
            }
            ch if ch.is_whitespace() => {
                if token_started {
                    args.push(std::mem::take(&mut current));
                    token_started = false;
                }
            }
            _ => {
                current.push(c);
                token_started = true;
            }
        }
    }

    if in_single || in_double {
        return Err("comillas sin cerrar en los argumentos CLI adicionales".to_string());
    }
    if token_started {
        args.push(current);
    }
    Ok(args)
}

/// Formatea ejecutable y argumentos como una línea legible/copiable ocultando secretos.
pub fn format_command_line(executable: &str, args: &[String]) -> String {
    let redacted = crate::platform::redact_cli_secrets(args);
    let mut parts = Vec::with_capacity(redacted.len() + 1);
    parts.push(quote_arg(executable));
    for arg in &redacted {
        parts.push(quote_arg(arg));
    }
    parts.join(" ")
}

fn quote_arg(arg: &str) -> String {
    if arg.is_empty() || arg.chars().any(|c| c.is_whitespace() || c == '"') {
        format!("\"{}\"", arg.replace('"', "\\\""))
    } else {
        arg.to_string()
    }
}

/// Ejecuta un binario externo con aislamiento y timeout capturando stdout/stderr sin ANSI.
async fn run_captured_command(
    executable: &Path,
    args: &[String],
    timeout_secs: u64,
    label: &str,
) -> Result<(String, String, Option<i32>), String> {
    let mut cmd = Command::new(executable);
    cmd.args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    configure_command_isolation(&mut cmd);

    let output = tokio::time::timeout(Duration::from_secs(timeout_secs), cmd.output())
        .await
        .map_err(|_| format!("{label} superó el tiempo máximo de {timeout_secs} segundos"))?
        .map_err(|e| format!("error al ejecutar {label}: {e}"))?;

    let stdout = strip_ansi_codes(&String::from_utf8_lossy(&output.stdout));
    let stderr = strip_ansi_codes(&String::from_utf8_lossy(&output.stderr));
    Ok((stdout, stderr, output.status.code()))
}

/// Ejecuta `basalt doctor --json` y cae a parser de texto si el binario no devuelve JSON.
pub async fn run_doctor(
    executable: &str,
    config_path: Option<&str>,
    models_dir: Option<&str>,
    python_path: Option<&str>,
    extra_args: &[String],
) -> Result<DoctorReport, String> {
    let exec = executable.trim();
    if exec.is_empty() {
        return Err("debes seleccionar la ruta del ejecutable basalt".to_string());
    }
    let exec_path = Path::new(exec);
    if !exec_path.is_file() {
        return Err(format!("el ejecutable '{exec}' no existe"));
    }

    let effective_python = resolve_python_for_executable(exec_path, python_path);
    let mut args = vec!["doctor".to_string(), "--json".to_string()];
    for (flag, val) in [
        ("--config", config_path),
        ("--models-dir", models_dir),
        ("--python", effective_python.as_deref()),
    ] {
        if let Some(v) = val.map(str::trim).filter(|s| !s.is_empty()) {
            args.push(flag.to_string());
            args.push(v.to_string());
        }
    }
    args.extend(extra_args.iter().cloned());

    let (stdout, stderr, exit_code) =
        run_captured_command(exec_path, &args, 60, "basalt doctor").await?;
    let combined = combine_output(&stdout, &stderr);

    Ok(parse_doctor_output(&stdout, &stderr, &combined, exit_code))
}

#[derive(Debug, Deserialize)]
struct RawDoctorJson {
    schema: Option<u32>,
    #[serde(default)]
    ok: bool,
    python: Option<DoctorPython>,
    driver: Option<DoctorDriver>,
    #[serde(default)]
    gpus: Vec<DoctorGpu>,
    cuda: Option<DoctorCuda>,
    ram: Option<DoctorRam>,
    disk: Option<DoctorDisk>,
    #[serde(default)]
    checks: Vec<DoctorCheck>,
}

pub fn parse_doctor_output(
    stdout: &str,
    stderr: &str,
    combined: &str,
    exit_code: Option<i32>,
) -> DoctorReport {
    if let Some(json_slice) = extract_json_object(stdout) {
        if let Ok(parsed) = serde_json::from_str::<RawDoctorJson>(json_slice) {
            return DoctorReport {
                schema: parsed.schema,
                ok: parsed.ok,
                used_json: true,
                exit_code,
                python: parsed.python,
                driver: parsed.driver,
                gpus: parsed.gpus,
                cuda: parsed.cuda,
                ram: parsed.ram,
                disk: parsed.disk,
                checks: parsed.checks,
                raw_output: combined.to_string(),
            };
        }
    }

    // Fallback para binarios antiguos de Basalt sin salida `--json`.
    let text = if !stderr.trim().is_empty() && stdout.trim().is_empty() {
        stderr
    } else {
        combined
    };
    let mut checks = Vec::new();
    let mut has_fail = false;

    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_lowercase();
        let status = if lower.starts_with("warning:")
            || lower.contains("[warn]")
            || lower.starts_with("warn:")
        {
            "warn"
        } else if lower.starts_with("error:")
            || lower.starts_with("fail:")
            || lower.contains("[fail]")
            || lower.contains("missing")
            || lower.contains("not found")
        {
            has_fail = true;
            "fail"
        } else {
            "ok"
        };
        checks.push(DoctorCheck {
            id: format!("line-{}", idx + 1),
            status: status.to_string(),
            message: trimmed.to_string(),
        });
    }

    DoctorReport {
        schema: None,
        ok: exit_code == Some(0) && !has_fail,
        used_json: false,
        exit_code,
        python: None,
        driver: None,
        gpus: Vec::new(),
        cuda: None,
        ram: None,
        disk: None,
        checks,
        raw_output: combined.to_string(),
    }
}

/// Ejecuta `basalt-probe` (si está instalado) para sugerir `--pool-workers`.
pub async fn run_probe(
    explicit_probe_path: Option<&str>,
    basalt_executable: Option<&str>,
    model_path: Option<&str>,
) -> Result<ProbeResult, String> {
    let probe_path = resolve_probe_executable(explicit_probe_path, basalt_executable);
    let Some(path) = probe_path else {
        return Ok(ProbeResult {
            found: false,
            executable_path: None,
            suggested_pool_workers: None,
            exit_code: None,
            message: "No se encontró basalt-probe junto a basalt ni en PATH. Basalt auto-ajusta CPUs híbridas automáticamente y también puedes usar basalt-bench para probar valores de --pool-workers.".to_string(),
            raw_output: String::new(),
        });
    };

    let mut args = Vec::new();
    if let Some(model) = model_path.map(str::trim).filter(|s| !s.is_empty()) {
        args.push("--model".to_string());
        args.push(model.to_string());
    }
    let (stdout, stderr, exit_code) =
        run_captured_command(&path, &args, 120, "basalt-probe").await?;
    let combined = combine_output(&stdout, &stderr);
    let suggested = parse_probe_workers(&combined);

    let message = match suggested {
        Some(n) => format!("Valor sugerido por basalt-probe: --pool-workers {n}"),
        None if exit_code == Some(0) => {
            "basalt-probe terminó correctamente, pero no se pudo extraer un valor numérico de --pool-workers.".to_string()
        }
        None => format!("basalt-probe terminó con error (código {exit_code:?})."),
    };

    Ok(ProbeResult {
        found: true,
        executable_path: Some(path.to_string_lossy().into_owned()),
        suggested_pool_workers: suggested,
        exit_code,
        message,
        raw_output: combined,
    })
}

fn resolve_probe_executable(
    explicit_probe_path: Option<&str>,
    basalt_executable: Option<&str>,
) -> Option<PathBuf> {
    if let Some(explicit) = explicit_probe_path.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(explicit);
        if p.is_file() {
            return Some(p);
        }
    }
    let probe_name = if cfg!(windows) {
        "basalt-probe.exe"
    } else {
        "basalt-probe"
    };
    if let Some(basalt) = basalt_executable.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(dir) = Path::new(basalt).parent() {
            let sibling = dir.join(probe_name);
            if sibling.is_file() {
                return Some(sibling);
            }
        }
    }
    find_in_path(probe_name)
}

/// Extrae el número sugerido para `--pool-workers` desde la salida de `basalt-probe`.
pub fn parse_probe_workers(output: &str) -> Option<u32> {
    if let Some(json_slice) = extract_json_object(output) {
        if let Ok(val) = serde_json::from_str::<Value>(json_slice) {
            for key in [
                "suggested_pool_workers",
                "pool_workers",
                "pool-workers",
                "workers",
            ] {
                if let Some(n) = val.get(key).and_then(Value::as_u64) {
                    return u32::try_from(n).ok().filter(|v| *v > 0);
                }
            }
        }
    }

    for line in output.lines() {
        let lower = line.to_lowercase();
        for needle in [
            "--pool-workers=",
            "--pool-workers ",
            "pool-workers:",
            "pool_workers:",
            "pool-workers =",
            "pool_workers =",
            "suggested workers:",
            "recommended workers:",
        ] {
            if let Some(pos) = lower.find(needle) {
                let tail = &lower[pos + needle.len()..];
                if let Some(n) = parse_leading_u32(tail) {
                    return Some(n);
                }
            }
        }
    }
    None
}

fn parse_leading_u32(s: &str) -> Option<u32> {
    let digits: String = s
        .trim_start()
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    if digits.is_empty() {
        return None;
    }
    digits.parse::<u32>().ok().filter(|v| *v > 0)
}

/// Consulta `basalt --list-flags` para descubrir qué flags acepta la build instalada.
pub async fn list_basalt_flags(executable: &str) -> Result<Vec<String>, String> {
    let exec_path = Path::new(executable.trim());
    if executable.trim().is_empty() || !exec_path.is_file() {
        return Err("ruta del ejecutable basalt inválida".to_string());
    }
    let (stdout, stderr, exit_code) = run_captured_command(
        exec_path,
        &["--list-flags".to_string()],
        15,
        "basalt --list-flags",
    )
    .await?;

    if exit_code != Some(0) {
        return Err(format!("basalt --list-flags falló: {}", stderr.trim()));
    }
    Ok(stdout
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(ToOwned::to_owned)
        .collect())
}

/// Valida un archivo `basalt_config.json` usando `basalt config check FILE --json`.
pub fn build_config_check_args(config_path: &str, python_path: Option<&str>) -> Vec<String> {
    let mut args = vec![
        "config".to_string(),
        "check".to_string(),
        config_path.trim().to_string(),
        "--json".to_string(),
    ];
    if let Some(py) = python_path.map(str::trim).filter(|s| !s.is_empty()) {
        args.push("--python".to_string());
        args.push(py.to_string());
    }
    args
}

pub async fn check_config_with_basalt(
    executable: &str,
    config_path: &str,
    python_path: Option<&str>,
) -> Result<Value, String> {
    let exec_path = Path::new(executable.trim());
    if executable.trim().is_empty() || !exec_path.is_file() {
        return Err("ruta del ejecutable basalt inválida".to_string());
    }
    let effective_python = resolve_python_for_executable(exec_path, python_path);
    let args = build_config_check_args(config_path, effective_python.as_deref());
    let (stdout, stderr, exit_code) =
        run_captured_command(exec_path, &args, 30, "basalt config check").await?;

    if let Some(json_slice) = extract_json_object(&stdout) {
        if let Ok(val) = serde_json::from_str::<Value>(json_slice) {
            return Ok(val);
        }
    }
    Ok(serde_json::json!({
        "ok": exit_code == Some(0),
        "stdout": stdout.trim(),
        "stderr": stderr.trim(),
        "exitCode": exit_code
    }))
}

fn extract_json_object(text: &str) -> Option<&str> {
    // Encuentra el primer objeto JSON balanceado `{...}` válido aunque los logs contengan otras llaves.
    for (start, ch) in text.char_indices() {
        if ch != '{' {
            continue;
        }
        let mut depth = 0usize;
        let mut in_str = false;
        let mut escaped = false;
        for (offset, c) in text[start..].char_indices() {
            if in_str {
                if escaped {
                    escaped = false;
                } else if c == '\\' {
                    escaped = true;
                } else if c == '"' {
                    in_str = false;
                }
                continue;
            }
            match c {
                '"' => in_str = true,
                '{' => depth += 1,
                '}' => {
                    depth = depth.saturating_sub(1);
                    if depth == 0 {
                        let candidate = &text[start..start + offset + 1];
                        if serde_json::from_str::<Value>(candidate).is_ok() {
                            return Some(candidate);
                        }
                        break;
                    }
                }
                _ => {}
            }
        }
    }
    None
}

fn combine_output(stdout: &str, stderr: &str) -> String {
    match (stdout.trim().is_empty(), stderr.trim().is_empty()) {
        (true, true) => String::new(),
        (false, true) => stdout.to_string(),
        (true, false) => stderr.to_string(),
        (false, false) => format!("{}\n{}", stdout.trim_end(), stderr.trim_end()),
    }
}

/// Elimina secuencias de color ANSI para mostrar logs limpios en la GUI.
pub fn strip_ansi_codes(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\x1b' && chars.peek() == Some(&'[') {
            chars.next();
            for next in chars.by_ref() {
                if ('@'..='~').contains(&next) {
                    break;
                }
            }
            continue;
        }
        out.push(c);
    }
    out
}

/// Clasifica el nivel de una línea de log proveniente de Basalt.
pub fn classify_log_level(line: &str, stream: LogStream) -> LogLevel {
    let lower = line.to_lowercase();
    if lower.contains("fatal")
        || lower.contains("traceback")
        || lower.contains("error:")
        || lower.contains("[error]")
        || lower.contains("fail:")
        || lower.contains("exception")
    {
        LogLevel::Error
    } else if lower.contains("warning:")
        || lower.contains("[warn]")
        || lower.contains("warn:")
        || lower.contains("deprecated")
    {
        LogLevel::Warn
    } else if lower.contains("[debug]") || lower.starts_with("debug:") {
        LogLevel::Debug
    } else if stream == LogStream::Stderr
        && !lower.contains("loading")
        && !lower.contains("ready")
        && !lower.contains("loaded")
        && !lower.contains("[server]")
        && !lower.contains("basalt ")
        && !lower.contains("0 error")
        && !lower.contains("no error")
        && !lower.contains("without error")
        && lower.contains("error")
    {
        LogLevel::Error
    } else {
        LogLevel::Info
    }
}

// =========================================================================
// Aislamiento y limpieza garantizada del árbol de procesos por plataforma
// =========================================================================

#[cfg(windows)]
fn configure_command_isolation(cmd: &mut Command) {
    // CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    cmd.creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);
}

#[cfg(unix)]
fn configure_command_isolation(cmd: &mut Command) {
    // Crea un grupo de procesos independiente para enviar SIGTERM/SIGKILL a todo el árbol.
    cmd.process_group(0);
}

#[cfg(windows)]
struct WinJobObject(usize);

#[cfg(windows)]
impl WinJobObject {
    fn terminate(&self) {
        use windows_sys::Win32::Foundation::HANDLE;
        use windows_sys::Win32::System::JobObjects::TerminateJobObject;
        // SAFETY: self.0 contiene un HANDLE válido creado con CreateJobObjectW.
        unsafe {
            TerminateJobObject(self.0 as HANDLE, 0);
        }
    }
}

#[cfg(windows)]
impl Drop for WinJobObject {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
        // SAFETY: self.0 se cierra exactamente una vez en Drop.
        unsafe {
            CloseHandle(self.0 as HANDLE);
        }
    }
}

#[cfg(windows)]
fn attach_windows_job(child: &Child) -> Result<WinJobObject, String> {
    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    let raw_handle = child
        .raw_handle()
        .ok_or_else(|| "el proceso no expone handle nativo".to_string())?;

    // SAFETY: se valida que el handle devuelto por CreateJobObjectW no sea nulo
    // antes de configurar límites y asignar el proceso hijo.
    unsafe {
        let job: HANDLE = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return Err("CreateJobObjectW devolvió null".to_string());
        }
        let guard = WinJobObject(job as usize);

        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

        let ok = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        );
        if ok == 0 {
            return Err("SetInformationJobObject falló".to_string());
        }

        let assigned = AssignProcessToJobObject(job, raw_handle as HANDLE);
        if assigned == 0 {
            return Err("AssignProcessToJobObject falló".to_string());
        }

        Ok(guard)
    }
}

async fn wait_for_child_exit(child_arc: &Arc<Mutex<Child>>, timeout: Duration) -> bool {
    tokio::time::timeout(timeout, async {
        loop {
            {
                let mut child = child_arc.lock().await;
                if matches!(child.try_wait(), Ok(Some(_)) | Err(_)) {
                    break;
                }
            }
            tokio::time::sleep(Duration::from_millis(120)).await;
        }
    })
    .await
    .is_ok()
}

async fn terminate_process_tree(entry: &RunningChild) {
    #[cfg(windows)]
    {
        // Intenta primero un cierre ordenado del árbol y espera brevemente.
        let mut soft = Command::new("taskkill");
        soft.args(["/T", "/PID", &entry.pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        configure_command_isolation(&mut soft);
        let _ = tokio::time::timeout(Duration::from_secs(2), soft.status()).await;

        if !wait_for_child_exit(&entry.child, GRACEFUL_STOP_TIMEOUT).await {
            if let Some(ref job) = entry.job {
                job.terminate();
            } else {
                let mut hard = Command::new("taskkill");
                hard.args(["/F", "/T", "/PID", &entry.pid.to_string()])
                    .stdout(Stdio::null())
                    .stderr(Stdio::null());
                configure_command_isolation(&mut hard);
                let _ = tokio::time::timeout(Duration::from_secs(3), hard.status()).await;
            }
            let mut child = entry.child.lock().await;
            let _ = child.kill().await;
        }
    }

    #[cfg(unix)]
    {
        let pgid = -(entry.pid as i32);
        // SAFETY: pgid apunta al grupo de procesos exclusivo creado con process_group(0).
        unsafe {
            libc::kill(pgid, libc::SIGTERM);
        }

        if !wait_for_child_exit(&entry.child, GRACEFUL_STOP_TIMEOUT).await {
            // SAFETY: fallback forzado si el grupo no atendió SIGTERM en el timeout.
            unsafe {
                libc::kill(pgid, libc::SIGKILL);
            }
            let mut child = entry.child.lock().await;
            let _ = child.kill().await;
        }
    }
}

fn terminate_process_tree_blocking(entry: &RunningChild) {
    #[cfg(windows)]
    {
        if let Some(ref job) = entry.job {
            job.terminate();
        } else {
            let mut hard = std::process::Command::new("taskkill");
            hard.args(["/F", "/T", "/PID", &entry.pid.to_string()])
                .stdout(Stdio::null())
                .stderr(Stdio::null());
            use std::os::windows::process::CommandExt;
            hard.creation_flags(0x0800_0000);
            let _ = hard.status();
        }
    }

    #[cfg(unix)]
    {
        let pgid = -(entry.pid as i32);
        // SAFETY: termina el grupo de procesos exclusivo en el cierre de la app.
        unsafe {
            libc::kill(pgid, libc::SIGTERM);
            std::thread::sleep(Duration::from_millis(800));
            libc::kill(pgid, libc::SIGKILL);
        }
    }
}

/// Comprueba si el nombre del ejecutable corresponde estrictamente al binario `basalt`.
pub fn is_basalt_engine_name(name: &str) -> bool {
    let base = name
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    base == "basalt.exe" || base == "basalt"
}

#[cfg(any(windows, test))]
pub fn parse_windows_processes_json(
    raw: &str,
    self_pid: u32,
    managed_pid: Option<u32>,
) -> Vec<BasaltProcessInfo> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
        return Vec::new();
    };
    let items: Vec<&Value> = match &val {
        Value::Array(arr) => arr.iter().collect(),
        obj @ Value::Object(_) => vec![obj],
        _ => return Vec::new(),
    };
    let mut out = Vec::new();
    for item in items {
        let Some(pid) = item
            .get("ProcessId")
            .and_then(Value::as_u64)
            .and_then(|v| u32::try_from(v).ok())
        else {
            continue;
        };
        if pid == self_pid {
            continue;
        }
        let name = item
            .get("Name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if !is_basalt_engine_name(&name) {
            continue;
        }
        let command_line = item
            .get("CommandLine")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned);
        out.push(BasaltProcessInfo {
            pid,
            name,
            command_line,
            managed: managed_pid == Some(pid),
        });
    }
    out
}

#[cfg(any(unix, test))]
pub fn parse_unix_ps_output(
    raw: &str,
    self_pid: u32,
    managed_pid: Option<u32>,
) -> Vec<BasaltProcessInfo> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Some(ws_pos) = trimmed.find(char::is_whitespace) else {
            continue;
        };
        let Ok(pid) = trimmed[..ws_pos].parse::<u32>() else {
            continue;
        };
        if pid == self_pid {
            continue;
        }
        let rest = trimmed[ws_pos..].trim_start();
        let mut parts = rest.split_whitespace();
        let Some(first_tok) = parts.next() else {
            continue;
        };
        let (comm, args) = if is_basalt_engine_name(first_tok) {
            (first_tok.to_string(), parts.collect::<Vec<_>>().join(" "))
        } else if let Some((exe_path, tail)) = extract_unix_basalt_path_with_spaces(rest) {
            (exe_path.to_string(), tail.to_string())
        } else {
            continue;
        };
        out.push(BasaltProcessInfo {
            pid,
            name: comm,
            command_line: (!args.is_empty()).then_some(args),
            managed: managed_pid == Some(pid),
        });
    }
    out
}

/// Extrae una ruta absoluta con espacios que termina exactamente en `/basalt` (p. ej. macOS `ps`).
#[cfg(any(unix, test))]
fn extract_unix_basalt_path_with_spaces(rest: &str) -> Option<(&str, &str)> {
    if !rest.starts_with('/') {
        return None;
    }
    let needle = "/basalt";
    let mut offset = 0;
    while let Some(rel) = rest[offset..].find(needle) {
        let end = offset + rel + needle.len();
        let boundary_ok =
            end == rest.len() || rest[end..].chars().next().is_some_and(char::is_whitespace);
        if boundary_ok {
            let exe = &rest[..end];
            if is_basalt_engine_name(exe) {
                return Some((exe, rest[end..].trim_start()));
            }
        }
        offset = end;
    }
    None
}

/// Lista los procesos del binario `basalt` activos en el sistema (excluye `basalt-desktop` y `basalt-probe`).
pub fn list_basalt_processes(managed_pid: Option<u32>) -> Vec<BasaltProcessInfo> {
    let self_pid = std::process::id();
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };
        let mut out = Vec::new();
        // SAFETY: CreateToolhelp32Snapshot y Process32*W se invocan con un struct inicializado y cierre garantizado.
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snapshot == INVALID_HANDLE_VALUE {
                return out;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            if Process32FirstW(snapshot, &mut entry) != 0 {
                loop {
                    let pid = entry.th32ProcessID;
                    if pid != self_pid {
                        let nul = entry
                            .szExeFile
                            .iter()
                            .position(|&c| c == 0)
                            .unwrap_or(entry.szExeFile.len());
                        let name = String::from_utf16_lossy(&entry.szExeFile[..nul]);
                        if is_basalt_engine_name(&name) {
                            out.push(BasaltProcessInfo {
                                pid,
                                name,
                                command_line: query_windows_process_image_path(pid),
                                managed: managed_pid == Some(pid),
                            });
                        }
                    }
                    if Process32NextW(snapshot, &mut entry) == 0 {
                        break;
                    }
                }
            }
            CloseHandle(snapshot);
        }
        out
    }

    #[cfg(unix)]
    {
        let Ok(output) = std::process::Command::new("ps")
            .args(["-eo", "pid=,comm=,args="])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output()
        else {
            return Vec::new();
        };
        let stdout = String::from_utf8_lossy(&output.stdout);
        parse_unix_ps_output(&stdout, self_pid, managed_pid)
    }
}

#[cfg(windows)]
fn query_windows_process_image_path(pid: u32) -> Option<String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    // SAFETY: handle abierto con permisos mínimos, buffer de tamaño explícito y cierre garantizado.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let mut buf = vec![0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len);
        CloseHandle(handle);
        if ok == 0 || len == 0 {
            return None;
        }
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    }
}

pub(crate) fn kill_process_tree_by_pid_blocking(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Intenta primero cierre ordenado antes de forzar /F para dar margen a guardar perfiles/totales.
        let mut soft = std::process::Command::new("taskkill");
        soft.args(["/T", "/PID", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(0x0800_0000);
        let _ = soft.status();
        std::thread::sleep(Duration::from_millis(600));
        let mut hard = std::process::Command::new("taskkill");
        hard.args(["/F", "/T", "/PID", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(0x0800_0000);
        let _ = hard.status();
    }

    #[cfg(unix)]
    {
        // SAFETY: si el PID verificado de `basalt` lidera su propio grupo de procesos,
        // señalizamos el grupo (-pgid) para limpiar hijos Python; si no, solo al PID.
        unsafe {
            let pgid = libc::getpgid(pid as i32);
            let target = if pgid == pid as i32 {
                -pgid
            } else {
                pid as i32
            };
            libc::kill(target, libc::SIGTERM);
            std::thread::sleep(Duration::from_millis(600));
            libc::kill(target, libc::SIGKILL);
        }
    }
}

fn terminate_other_basalt_processes_blocking() -> usize {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let procs = list_basalt_processes(None);
        let count = procs.len();
        if count == 0 {
            return 0;
        }
        let mut soft = std::process::Command::new("taskkill");
        soft.args(["/T", "/IM", "basalt.exe"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(0x0800_0000);
        let _ = soft.status();
        std::thread::sleep(Duration::from_millis(600));
        if !list_basalt_processes(None).is_empty() {
            let mut kill = std::process::Command::new("taskkill");
            kill.args(["/F", "/T", "/IM", "basalt.exe"])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(0x0800_0000);
            let _ = kill.status();
        }
        count
    }

    #[cfg(unix)]
    {
        let procs = list_basalt_processes(None);
        let count = procs.len();
        for p in procs {
            kill_process_tree_by_pid_blocking(p.pid);
        }
        count
    }
}

#[cfg(test)]
#[path = "process_manager_tests.rs"]
mod tests;
