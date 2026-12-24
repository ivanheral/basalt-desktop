use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use uuid::Uuid;

use crate::models::{
    now_epoch_ms, AppSettings, DetectedEnvironment, LocalModelEntry, ModelFileInfo, ProfileRecord,
};

const SETTINGS_FILE: &str = "settings.json";
const PROFILES_DIR: &str = "profiles";
const RUNTIME_DIR: &str = "runtime";
const RUNTIME_CONFIG_FILE: &str = "basalt_config.json";

/// Gestiona la persistencia local de ajustes, `basalt_config.json` v2 y perfiles.
#[derive(Debug, Clone)]
pub struct ConfigManager {
    base_dir: PathBuf,
}

impl ConfigManager {
    pub fn new(base_dir: PathBuf) -> Result<Self, String> {
        let manager = Self { base_dir };
        manager.ensure_layout()?;
        Ok(manager)
    }

    pub fn base_dir(&self) -> &Path {
        &self.base_dir
    }

    pub fn settings_path(&self) -> PathBuf {
        self.base_dir.join(SETTINGS_FILE)
    }

    pub fn profiles_dir(&self) -> PathBuf {
        self.base_dir.join(PROFILES_DIR)
    }

    pub fn runtime_config_path(&self) -> PathBuf {
        self.base_dir.join(RUNTIME_DIR).join(RUNTIME_CONFIG_FILE)
    }

    fn ensure_layout(&self) -> Result<(), String> {
        fs::create_dir_all(self.profiles_dir())
            .map_err(|e| format!("no se pudo crear el directorio de perfiles: {e}"))?;
        fs::create_dir_all(self.base_dir.join(RUNTIME_DIR))
            .map_err(|e| format!("no se pudo crear el directorio runtime: {e}"))?;
        Ok(())
    }

    pub fn load_settings(&self) -> Result<AppSettings, String> {
        let path = self.settings_path();
        if !path.exists() {
            return Ok(AppSettings::default());
        }
        let raw =
            fs::read_to_string(&path).map_err(|e| format!("no se pudo leer settings.json: {e}"))?;
        let clean = raw.strip_prefix('\u{FEFF}').unwrap_or(&raw);
        match serde_json::from_str::<AppSettings>(clean) {
            Ok(parsed) => Ok(parsed),
            Err(err) => {
                let backup = self.base_dir.join("settings.json.corrupt.bak");
                let _ = fs::copy(&path, &backup);
                eprintln!(
                    "advertencia: settings.json corrupto ({err}); copia en '{}' y se usan defaults",
                    backup.display()
                );
                Ok(AppSettings::default())
            }
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let content = serde_json::to_string_pretty(settings)
            .map_err(|e| format!("no se pudieron serializar los ajustes: {e}"))?;
        write_atomic(&self.settings_path(), content.as_bytes())
    }

    pub fn read_config_file(&self, path: &Path) -> Result<Value, String> {
        let raw = fs::read_to_string(path)
            .map_err(|e| format!("no se pudo leer '{}': {e}", path.display()))?;
        let without_bom = raw.strip_prefix('\u{FEFF}').unwrap_or(&raw);
        let cleaned = strip_json_line_comments(without_bom);
        let value: Value = serde_json::from_str(&cleaned)
            .map_err(|e| format!("JSON inválido en '{}': {e}", path.display()))?;
        validate_basic_config(&value)?;
        Ok(value)
    }

    pub fn write_config_file(&self, path: &Path, config: &Value) -> Result<(), String> {
        validate_basic_config(config)?;
        let content = serde_json::to_string_pretty(config)
            .map_err(|e| format!("no se pudo serializar basalt_config.json: {e}"))?;
        write_atomic(path, content.as_bytes())
    }

    /// Escanea archivos `.basalt` en una o varias carpetas, sin duplicados.
    pub fn list_models_in_dirs(&self, dirs: &[PathBuf]) -> Result<Vec<ModelFileInfo>, String> {
        let mut models = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dir in dirs {
            if !dir.is_dir() {
                continue;
            }
            let mut batch = Vec::new();
            collect_basalt_models(dir, 0, 2, &mut batch)?;
            for m in batch {
                let key = path_dedup_key(&m.path);
                if seen.insert(key) {
                    models.push(m);
                }
            }
        }
        models.sort_by_key(|a| a.file_name.to_lowercase());
        Ok(models)
    }

    /// Lista modelos completos (`.basalt`) e incompletos (`.part` / `.basalt.part`) dentro de `dirs`.
    pub fn list_local_model_entries_in_dirs(
        &self,
        dirs: &[PathBuf],
    ) -> Result<Vec<LocalModelEntry>, String> {
        let mut items = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dir in dirs {
            if !dir.is_dir() {
                continue;
            }
            let mut batch = Vec::new();
            collect_local_model_entries(dir, 0, 2, &mut batch)?;
            for item in batch {
                let key = path_dedup_key(&item.path);
                if seen.insert(key) {
                    items.push(item);
                }
            }
        }
        items.sort_by_key(|a| (!a.complete, a.file_name.to_lowercase()));
        Ok(items)
    }

    /// Crea perfiles iniciales si todavía no existe ninguno.
    pub fn ensure_default_profiles(&self) -> Result<(), String> {
        if !self.list_profiles()?.is_empty() {
            return Ok(());
        }
        for profile in default_profiles() {
            self.save_profile(profile)?;
        }
        Ok(())
    }

    pub fn list_profiles(&self) -> Result<Vec<ProfileRecord>, String> {
        let dir = self.profiles_dir();
        if !dir.exists() {
            return Ok(Vec::new());
        }
        let mut profiles = Vec::new();
        let entries = fs::read_dir(&dir)
            .map_err(|e| format!("no se pudo leer el directorio de perfiles: {e}"))?;
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) != Some("json") {
                continue;
            }
            let Ok(raw) = fs::read_to_string(&path) else {
                continue;
            };
            match serde_json::from_str::<ProfileRecord>(&raw) {
                Ok(profile) => profiles.push(profile),
                Err(err) => {
                    eprintln!("advertencia: perfil ignorado '{}' ({err})", path.display());
                }
            }
        }
        profiles.sort_by_key(|a| {
            (
                std::cmp::Reverse(a.favorite),
                std::cmp::Reverse(a.updated_at_ms),
            )
        });
        Ok(profiles)
    }

    pub fn save_profile(&self, mut profile: ProfileRecord) -> Result<ProfileRecord, String> {
        if profile.name.trim().is_empty() {
            return Err("el nombre del perfil no puede estar vacío".to_string());
        }
        validate_basic_config(&profile.config)?;

        let id = if profile.id.trim().is_empty() {
            let slug = slugify_id(&profile.name);
            if self.profile_path(&slug)?.exists() {
                format!("{slug}-{}", &Uuid::new_v4().simple().to_string()[..8])
            } else {
                slug
            }
        } else {
            sanitize_profile_id(&profile.id)?
        };
        let now = now_epoch_ms();
        let path = self.profile_path(&id)?;
        if path.exists() {
            if let Ok(existing_raw) = fs::read_to_string(&path) {
                if let Ok(existing) = serde_json::from_str::<ProfileRecord>(&existing_raw) {
                    profile.created_at_ms = existing.created_at_ms;
                }
            }
        } else if profile.created_at_ms == 0 {
            profile.created_at_ms = now;
        }
        profile.id = id;
        profile.name = profile.name.trim().to_string();
        profile.updated_at_ms = now;

        let content = serde_json::to_string_pretty(&profile)
            .map_err(|e| format!("no se pudo serializar el perfil: {e}"))?;
        write_atomic(&path, content.as_bytes())?;
        Ok(profile)
    }

    pub fn duplicate_profile(
        &self,
        source_id: &str,
        new_name: Option<String>,
    ) -> Result<ProfileRecord, String> {
        let source = self.load_profile(source_id)?;
        let now = now_epoch_ms();
        let name = new_name
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| format!("{} (copia)", source.name));
        let copy = ProfileRecord {
            id: format!(
                "{}-{}",
                slugify_id(&name),
                &Uuid::new_v4().simple().to_string()[..12]
            ),
            name,
            description: source.description,
            favorite: false,
            executable: source.executable,
            python_path: source.python_path,
            created_at_ms: now,
            updated_at_ms: now,
            config: source.config,
            extra_args: source.extra_args,
        };
        self.save_profile(copy)
    }

    pub fn rename_profile(&self, id: &str, new_name: &str) -> Result<ProfileRecord, String> {
        let trimmed = new_name.trim();
        if trimmed.is_empty() {
            return Err("el nuevo nombre no puede estar vacío".to_string());
        }
        let mut profile = self.load_profile(id)?;
        profile.name = trimmed.to_string();
        profile.updated_at_ms = now_epoch_ms();
        let content = serde_json::to_string_pretty(&profile)
            .map_err(|e| format!("no se pudo serializar el perfil: {e}"))?;
        write_atomic(&self.profile_path(id)?, content.as_bytes())?;
        Ok(profile)
    }

    pub fn delete_profile(&self, id: &str) -> Result<(), String> {
        let path = self.profile_path(id)?;
        if !path.exists() {
            return Err(format!("el perfil '{id}' no existe"));
        }
        fs::remove_file(&path).map_err(|e| format!("no se pudo eliminar el perfil '{id}': {e}"))
    }

    /// Importa tanto un archivo de perfil (`ProfileRecord`) como un `basalt_config.json` v2 directo.
    pub fn import_profile_from_file(&self, path: &Path) -> Result<ProfileRecord, String> {
        let raw = fs::read_to_string(path)
            .map_err(|e| format!("no se pudo leer '{}': {e}", path.display()))?;
        let without_bom = raw.strip_prefix('\u{FEFF}').unwrap_or(&raw);
        let cleaned = strip_json_line_comments(without_bom);
        let value: Value = serde_json::from_str(&cleaned)
            .map_err(|e| format!("el archivo no contiene JSON válido: {e}"))?;

        let now = now_epoch_ms();
        let profile = if value.get("config").is_some() && value.get("name").is_some() {
            let mut parsed: ProfileRecord = serde_json::from_value(value)
                .map_err(|e| format!("formato de perfil inválido: {e}"))?;
            // Genera nuevo ID si ya existe para no sobrescribir accidentalmente un perfil local.
            let candidate_id =
                sanitize_profile_id(&parsed.id).unwrap_or_else(|_| slugify_id(&parsed.name));
            parsed.id = if self.profile_path(&candidate_id)?.exists() {
                format!(
                    "{candidate_id}-{}",
                    &Uuid::new_v4().simple().to_string()[..12]
                )
            } else {
                candidate_id
            };
            parsed.created_at_ms = now;
            parsed.updated_at_ms = now;
            parsed
        } else {
            validate_basic_config(&value)?;
            let fallback_name = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Perfil importado")
                .to_string();
            ProfileRecord {
                id: format!(
                    "{}-{}",
                    slugify_id(&fallback_name),
                    &Uuid::new_v4().simple().to_string()[..12]
                ),
                name: fallback_name,
                description: format!("Importado desde {}", path.display()),
                favorite: false,
                executable: None,
                python_path: None,
                created_at_ms: now,
                updated_at_ms: now,
                config: value,
                extra_args: Vec::new(),
            }
        };

        self.save_profile(profile)
    }

    pub fn export_profile_to_file(
        &self,
        profile: &ProfileRecord,
        path: &Path,
    ) -> Result<(), String> {
        let content = serde_json::to_string_pretty(profile)
            .map_err(|e| format!("no se pudo serializar el perfil: {e}"))?;
        write_atomic(path, content.as_bytes())
    }

    fn load_profile(&self, id: &str) -> Result<ProfileRecord, String> {
        let path = self.profile_path(id)?;
        let raw = fs::read_to_string(&path).map_err(|_| format!("el perfil '{id}' no existe"))?;
        serde_json::from_str(&raw).map_err(|e| format!("perfil '{id}' corrupto: {e}"))
    }

    fn profile_path(&self, id: &str) -> Result<PathBuf, String> {
        let safe = sanitize_profile_id(id)?;
        Ok(self.profiles_dir().join(format!("{safe}.json")))
    }
}

/// Intenta detectar ejecutables, modelos `.basalt` y configuraciones en el sistema del usuario.
pub fn detect_environment(current: &AppSettings) -> DetectedEnvironment {
    let mut detected = DetectedEnvironment::default();

    let basalt_name = if cfg!(windows) {
        "basalt.exe"
    } else {
        "basalt"
    };
    let probe_name = if cfg!(windows) {
        "basalt-probe.exe"
    } else {
        "basalt-probe"
    };

    let mut executables = Vec::new();
    let mut seen_exe = std::collections::HashSet::new();
    let mut push_exe = |p: PathBuf| {
        if p.is_file() {
            let s = p.to_string_lossy().into_owned();
            if seen_exe.insert(path_dedup_key(&s)) {
                executables.push(s);
            }
        }
    };

    if !current.basalt_executable.trim().is_empty() {
        push_exe(PathBuf::from(current.basalt_executable.trim()));
    }
    if let Some(found) = find_in_path(basalt_name) {
        push_exe(found);
    }
    for found in find_all_common_basalt_executables(basalt_name) {
        push_exe(found);
    }

    detected.basalt_executable = executables.first().cloned();
    detected.basalt_executables = executables;

    // Descubre raíces Basalt (~/basalt*, padres de binarios encontrados, etc.)
    let install_roots = collect_basalt_roots(&detected.basalt_executables);
    let mut models_dirs = Vec::new();
    let mut seen_dirs = std::collections::HashSet::new();
    let mut push_dir = |p: PathBuf| {
        if p.is_dir() {
            let s = p.to_string_lossy().into_owned();
            if seen_dirs.insert(path_dedup_key(&s)) {
                models_dirs.push(s);
            }
        }
    };

    if !current.models_dir.trim().is_empty() {
        push_dir(PathBuf::from(current.models_dir.trim()));
    }

    for root in &install_roots {
        let models_candidate = root.join("models");
        if models_candidate.is_dir() {
            push_dir(models_candidate);
        }
        if detected.python_path.is_none() {
            let venv_python = if cfg!(windows) {
                root.join(".venv").join("Scripts").join("python.exe")
            } else {
                let py = root.join(".venv").join("bin").join("python");
                if is_executable_file(&py) {
                    py
                } else {
                    let py3 = root.join(".venv").join("bin").join("python3");
                    if is_executable_file(&py3) {
                        py3
                    } else {
                        root.join("venv").join("bin").join("python")
                    }
                }
            };
            if is_executable_file(&venv_python) {
                detected.python_path = Some(venv_python.to_string_lossy().into_owned());
            }
        }
    }

    // Prioriza carpetas que realmente contienen al menos un `.basalt`.
    let mut discovered_models = Vec::new();
    let mut seen_models = std::collections::HashSet::new();
    let mut dirs_with_models = Vec::new();
    for dir_str in &models_dirs {
        let dir_path = Path::new(dir_str);
        let mut batch = Vec::new();
        let _ = collect_basalt_models(dir_path, 0, 2, &mut batch);
        if !batch.is_empty() {
            dirs_with_models.push(dir_str.clone());
        }
        for model in batch {
            if seen_models.insert(path_dedup_key(&model.path)) {
                discovered_models.push(model);
            }
        }
    }
    discovered_models.sort_by_key(|m| m.file_name.to_lowercase());

    detected.models_dir = dirs_with_models
        .first()
        .cloned()
        .or_else(|| models_dirs.first().cloned());
    detected.models_dirs = if dirs_with_models.is_empty() {
        models_dirs
    } else {
        dirs_with_models
    };
    detected.discovered_models = discovered_models;

    for exe in &detected.basalt_executables {
        if let Some(bin_dir) = Path::new(exe).parent() {
            let sibling_probe = bin_dir.join(probe_name);
            if is_executable_file(&sibling_probe) {
                detected.probe_executable = Some(sibling_probe.to_string_lossy().into_owned());
                break;
            }
        }
    }
    if detected.probe_executable.is_none() {
        if let Some(found) = find_in_path(probe_name) {
            detected.probe_executable = Some(found.to_string_lossy().into_owned());
        }
    }

    if detected.python_path.is_none() {
        for candidate in if cfg!(windows) {
            ["python.exe", "python3.exe"].as_slice()
        } else {
            ["python3", "python"].as_slice()
        } {
            for found in find_all_in_path(candidate) {
                if !is_windows_store_python_stub(&found) {
                    detected.python_path = Some(found.to_string_lossy().into_owned());
                    break;
                }
            }
            if detected.python_path.is_some() {
                break;
            }
        }
    }

    detected
}

/// Detecta el stub vacío de Microsoft Store (`WindowsApps\python.exe`).
pub fn is_windows_store_python_stub(path: &Path) -> bool {
    cfg!(windows)
        && path
            .to_string_lossy()
            .to_ascii_lowercase()
            .contains("\\microsoft\\windowsapps\\")
}

/// Comprueba si `path` es un archivo existente y ejecutable (permiso `+x` en Unix).
pub fn is_executable_file(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::metadata(path).is_ok_and(|m| m.is_file() && (m.permissions().mode() & 0o111 != 0))
    }
    #[cfg(not(unix))]
    {
        path.is_file()
    }
}

/// Busca todas las coincidencias de un binario en la variable de entorno `PATH`.
pub fn find_all_in_path(binary_name: &str) -> Vec<PathBuf> {
    let Some(path_var) = std::env::var_os("PATH") else {
        return Vec::new();
    };
    std::env::split_paths(&path_var)
        .map(|dir| dir.join(binary_name))
        .filter(|candidate| is_executable_file(candidate))
        .collect()
}

/// Busca un binario en la variable de entorno `PATH`.
pub fn find_in_path(binary_name: &str) -> Option<PathBuf> {
    find_all_in_path(binary_name).into_iter().next()
}

fn find_all_common_basalt_executables(binary_name: &str) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for root in collect_candidate_home_roots() {
        for candidate in [root.join("bin").join(binary_name), root.join(binary_name)] {
            if is_executable_file(&candidate) {
                found.push(candidate);
            }
        }
        // Escanea subcarpetas de build/forks tipo `basalt-glimmer15/src-v010/bin/basalt.exe`.
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten() {
                let sub = entry.path();
                if !sub.is_dir() {
                    continue;
                }
                let name = entry.file_name().to_string_lossy().to_lowercase();
                if name == "models" || name == ".venv" || name == ".git" || name == "data" {
                    continue;
                }
                let nested_bin = sub.join("bin").join(binary_name);
                if is_executable_file(&nested_bin) {
                    found.push(nested_bin);
                }
            }
        }
    }
    found
}

/// Clave de deduplicación de rutas: insensible a mayúsculas en Windows y sensible en Unix.
pub fn path_dedup_key(raw: &str) -> String {
    if cfg!(windows) {
        raw.to_lowercase()
    } else {
        raw.to_string()
    }
}

/// Devuelve el directorio home del usuario de forma multiplataforma.
pub fn home_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("USERPROFILE")
            .or_else(|| std::env::var_os("HOME"))
            .map(PathBuf::from)
    }
    #[cfg(not(windows))]
    {
        std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(PathBuf::from)
    }
}

pub(crate) fn collect_candidate_home_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Some(home_path) = home_dir() {
        roots.push(home_path.join("basalt"));
        roots.push(home_path.join(".local"));
        if let Ok(entries) = fs::read_dir(&home_path) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_lowercase();
                if name.starts_with("basalt")
                    && !matches!(name.as_str(), "basalt-gui" | "basalt-desktop")
                    && entry.path().is_dir()
                {
                    roots.push(entry.path());
                }
            }
        }
    }
    #[cfg(windows)]
    {
        roots.push(PathBuf::from(r"C:\basalt"));
    }
    #[cfg(unix)]
    {
        roots.push(PathBuf::from("/usr/local"));
        roots.push(PathBuf::from("/opt/basalt"));
        roots.push(PathBuf::from("/opt/homebrew"));
        roots.push(PathBuf::from("/home/linuxbrew/.linuxbrew"));
    }
    roots
}

fn collect_basalt_roots(executables: &[String]) -> Vec<PathBuf> {
    let mut roots = collect_candidate_home_roots();
    for exe in executables {
        if let Some(bin_dir) = Path::new(exe).parent() {
            if let Some(parent) = bin_dir.parent() {
                roots.push(parent.to_path_buf());
                if let Some(grandparent) = parent.parent() {
                    let name = grandparent
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_lowercase();
                    if name.starts_with("basalt")
                        && !matches!(name.as_str(), "basalt-gui" | "basalt-desktop")
                    {
                        roots.push(grandparent.to_path_buf());
                    }
                }
            }
        }
    }
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for root in roots {
        if !root.is_dir() {
            continue;
        }
        let key = path_dedup_key(&root.to_string_lossy());
        if seen.insert(key) {
            out.push(root);
        }
    }
    out
}

/// Escribe un archivo de forma atómica creando primero un `.tmp` en el mismo directorio.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("no se pudo crear '{}': {e}", parent.display()))?;
    }
    let tmp_name = format!(
        ".{}.{}.tmp",
        path.file_name().and_then(|n| n.to_str()).unwrap_or("file"),
        Uuid::new_v4().simple()
    );
    let tmp_path = path.with_file_name(tmp_name);
    {
        let mut file = fs::File::create(&tmp_path)
            .map_err(|e| format!("no se pudo crear el temporal '{}': {e}", tmp_path.display()))?;
        file.write_all(bytes)
            .map_err(|e| format!("no se pudo escribir en '{}': {e}", tmp_path.display()))?;
        file.sync_all()
            .map_err(|e| format!("no se pudo sincronizar '{}': {e}", tmp_path.display()))?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(existing_meta) = fs::metadata(path) {
            let mode = existing_meta.permissions().mode() & 0o777;
            let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(mode));
        }
    }
    if let Err(e) = crate::platform::replace_file_atomic(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("no se pudo guardar '{}': {e}", path.display()));
    }
    Ok(())
}

/// Valida que un objeto sea un `basalt_config.json` estructuralmente válido.
pub fn validate_basic_config(value: &Value) -> Result<(), String> {
    let obj = value
        .as_object()
        .ok_or_else(|| "la configuración debe ser un objeto JSON".to_string())?;
    if let Some(version) = obj.get("version") {
        if version.as_u64() != Some(2) {
            return Err("la versión de basalt_config.json debe ser 2".to_string());
        }
    }
    let models = obj
        .get("models")
        .and_then(Value::as_array)
        .ok_or_else(|| "la configuración debe incluir un array 'models'".to_string())?;
    if models.is_empty() {
        return Err("el array 'models' debe contener al menos un modelo".to_string());
    }
    // `api-key` no está permitido dentro del archivo JSON según las reglas de Basalt.
    if obj
        .get("server")
        .and_then(Value::as_object)
        .is_some_and(|s| s.contains_key("api-key") || s.contains_key("api-key-file"))
    {
        return Err(
            "api-key y api-key-file solo pueden pasarse como flags CLI, no en basalt_config.json"
                .to_string(),
        );
    }
    Ok(())
}

/// Elimina comentarios de línea `//` fuera de cadenas JSON (soportado por Basalt).
pub fn strip_json_line_comments(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    let mut in_string = false;
    let mut escaped = false;

    while let Some(c) = chars.next() {
        if in_string {
            out.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            continue;
        }
        if c == '"' {
            in_string = true;
            out.push(c);
            continue;
        }
        if c == '/' && chars.peek() == Some(&'/') {
            chars.next();
            for next in chars.by_ref() {
                if next == '\n' {
                    out.push('\n');
                    break;
                }
            }
            continue;
        }
        out.push(c);
    }
    out
}

fn strip_partial_model_name(file_name: &str) -> String {
    let lower = file_name.to_ascii_lowercase();
    let mut end = file_name.len();
    for suffix in [".part", ".tmp"] {
        if lower[..end].ends_with(suffix) {
            end -= suffix.len();
            break;
        }
    }
    if lower[..end].ends_with(".basalt") {
        end -= ".basalt".len();
    }
    file_name[..end].to_string()
}

fn collect_basalt_models(
    dir: &Path,
    depth: usize,
    max_depth: usize,
    out: &mut Vec<ModelFileInfo>,
) -> Result<(), String> {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(e) if depth > 0 => {
            eprintln!("advertencia: omitiendo '{}': {e}", dir.display());
            return Ok(());
        }
        Err(e) => return Err(format!("no se pudo listar '{}': {e}", dir.display())),
    };
    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if ft.is_dir() && depth < max_depth {
            collect_basalt_models(&path, depth + 1, max_depth, out)?;
        } else if ft.is_file()
            && path
                .extension()
                .and_then(|s| s.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("basalt"))
        {
            let file_name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default()
                .to_string();
            let name = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&file_name)
                .to_string();
            out.push(ModelFileInfo {
                name,
                file_name,
                path: path.to_string_lossy().into_owned(),
                size_bytes: meta.len(),
            });
        }
    }
    Ok(())
}

fn collect_local_model_entries(
    dir: &Path,
    depth: usize,
    max_depth: usize,
    out: &mut Vec<LocalModelEntry>,
) -> Result<(), String> {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(e) if depth > 0 => {
            eprintln!("advertencia: omitiendo '{}': {e}", dir.display());
            return Ok(());
        }
        Err(e) => return Err(format!("no se pudo listar '{}': {e}", dir.display())),
    };
    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if ft.is_dir() && depth < max_depth {
            collect_local_model_entries(&path, depth + 1, max_depth, out)?;
        } else if ft.is_file() {
            let file_name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default()
                .to_string();
            let lower = file_name.to_lowercase();
            let complete = lower.ends_with(".basalt");
            let partial = lower.ends_with(".part") || lower.ends_with(".tmp");
            if !complete && !partial {
                continue;
            }
            let name = if complete {
                path.file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&file_name)
                    .to_string()
            } else {
                strip_partial_model_name(&file_name)
            };
            let modified_at_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64);
            out.push(LocalModelEntry {
                name,
                file_name,
                path: path.to_string_lossy().into_owned(),
                size_bytes: meta.len(),
                complete,
                modified_at_ms,
            });
        }
    }
    Ok(())
}

/// Valida que `path` sea un archivo regular `.basalt`/`.part`/`.tmp` dentro de `allowed_dirs`
/// y devuelve su ruta canónica sin eliminarla.
pub fn validate_local_model_target(
    path: &Path,
    allowed_dirs: &[PathBuf],
) -> Result<PathBuf, String> {
    let sym_meta = match fs::symlink_metadata(path) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Err(format!("el archivo '{}' no existe", path.display()));
        }
        Err(e) => return Err(format!("no se pudo inspeccionar '{}': {e}", path.display())),
    };
    if sym_meta.file_type().is_symlink() {
        return Err("no se permite eliminar enlaces simbólicos por seguridad".to_string());
    }
    if !sym_meta.is_file() {
        return Err("solo se permite eliminar archivos individuales de modelo".to_string());
    }
    let lower_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if !(lower_name.ends_with(".basalt")
        || lower_name.ends_with(".part")
        || lower_name.ends_with(".tmp"))
    {
        return Err(
            "solo se permite eliminar archivos de modelo (.basalt) o parciales (.part / .tmp)"
                .to_string(),
        );
    }

    let canon_target = fs::canonicalize(path)
        .map_err(|e| format!("no se pudo resolver la ruta real '{}': {e}", path.display()))?;
    let mut inside_allowed = false;
    for dir in allowed_dirs {
        if !dir.is_dir() {
            continue;
        }
        if let Ok(canon_dir) = fs::canonicalize(dir) {
            if canon_target.starts_with(&canon_dir) {
                inside_allowed = true;
                break;
            }
        }
    }
    if !inside_allowed {
        return Err("el archivo está fuera de las carpetas de modelos configuradas".to_string());
    }
    Ok(canon_target)
}

/// Elimina de forma segura un archivo de modelo `.basalt` o descarga incompleta (`.part`/`.tmp`)
/// verificando que esté dentro de una de las carpetas de modelos permitidas.
pub fn delete_local_model_file(path: &Path, allowed_dirs: &[PathBuf]) -> Result<(), String> {
    let canon_target = validate_local_model_target(path, allowed_dirs)?;
    fs::remove_file(&canon_target)
        .map_err(|e| format!("no se pudo eliminar '{}': {e}", path.display()))
}

/// Valida que el ID de perfil contenga solo caracteres seguros (evita path traversal y nombres reservados).
pub fn sanitize_profile_id(id: &str) -> Result<String, String> {
    let trimmed = id.trim();
    if trimmed.is_empty() || trimmed.len() > 80 {
        return Err("el id del perfil debe tener entre 1 y 80 caracteres".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(
            "el id del perfil solo puede contener letras ASCII, números, '-' y '_'".to_string(),
        );
    }
    let upper = trimmed.to_ascii_uppercase();
    if matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    ) {
        return Err("el id del perfil no puede ser un nombre reservado del sistema".to_string());
    }
    Ok(trimmed.to_string())
}

fn slugify_id(name: &str) -> String {
    let mut slug = String::new();
    let mut last_dash = false;
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            last_dash = false;
        } else if !last_dash && !slug.is_empty() {
            slug.push('-');
            last_dash = true;
        }
        if slug.len() >= 48 {
            break;
        }
    }
    let trimmed = slug.trim_matches('-');
    if trimmed.is_empty() {
        format!("perfil-{}", &Uuid::new_v4().simple().to_string()[..8])
    } else {
        trimmed.to_string()
    }
}

fn default_profiles() -> Vec<ProfileRecord> {
    let now = now_epoch_ms();
    vec![
        ProfileRecord {
            id: "coding-128k".to_string(),
            name: "Coding 128K".to_string(),
            description: "Contexto amplio (128K) con KV cache int8 y expertos residentes en RAM."
                .to_string(),
            favorite: false,
            executable: None,
            python_path: None,
            created_at_ms: now,
            updated_at_ms: now,
            config: json!({
                "version": 2,
                "models": [
                    {
                        "model": "models/model.basalt",
                        "alias": "basalt-coding",
                        "gpu": "0",
                        "kv": "int8",
                        "max-context": 131072,
                        "max-running": 1,
                        "spec": 8
                    }
                ],
                "engine": {
                    "resident-experts": true,
                    "expert-cache": "auto",
                    "vram-reserve-mib": 700,
                    "ram-reserve-mib": 2048,
                    "pool-affinity": "auto"
                },
                "server": {
                    "host": "127.0.0.1",
                    "port": 8080,
                    "open": false
                }
            }),
            extra_args: Vec::new(),
        },
        ProfileRecord {
            id: "bajo-vram".to_string(),
            name: "Bajo VRAM".to_string(),
            description: "Prioriza ahorro de VRAM usando KV nvfp4, contexto 32K y expertos mmap."
                .to_string(),
            favorite: false,
            executable: None,
            python_path: None,
            created_at_ms: now,
            updated_at_ms: now,
            config: json!({
                "version": 2,
                "models": [
                    {
                        "model": "models/model.basalt",
                        "alias": "basalt-low-vram",
                        "gpu": "0",
                        "kv": "nvfp4",
                        "max-context": 32768,
                        "max-running": 1
                    }
                ],
                "engine": {
                    "mmap-experts": true,
                    "expert-cache": "auto",
                    "vram-reserve-mib": 1024,
                    "ram-reserve-mib": 4096
                },
                "server": {
                    "host": "127.0.0.1",
                    "port": 8080,
                    "open": false
                }
            }),
            extra_args: Vec::new(),
        },
        ProfileRecord {
            id: "multi-gpu".to_string(),
            name: "Multi-GPU".to_string(),
            description: "Plantilla para dos tarjetas en modo peer con reparto de memoria."
                .to_string(),
            favorite: false,
            executable: None,
            python_path: None,
            created_at_ms: now,
            updated_at_ms: now,
            config: json!({
                "version": 2,
                "models": [
                    {
                        "model": "models/model.basalt",
                        "alias": "basalt-multi-gpu",
                        "gpu": "0,1",
                        "gpu-mode": "peer",
                        "kv": "int8",
                        "max-context": 65536,
                        "max-running": 2
                    }
                ],
                "engine": {
                    "resident-experts": true,
                    "peer-reserve-mib": 600,
                    "vram-reserve-mib": 700,
                    "ram-reserve-mib": 2048
                },
                "server": {
                    "host": "127.0.0.1",
                    "port": 8080,
                    "open": false
                }
            }),
            extra_args: Vec::new(),
        },
    ]
}

#[cfg(test)]
#[path = "config_manager_tests.rs"]
mod tests;
