use super::*;

fn temp_manager(label: &str) -> ConfigManager {
    let dir = std::env::temp_dir().join(format!("basalt-desktop-test-{label}-{}", Uuid::new_v4()));
    ConfigManager::new(dir).expect("crear temp manager")
}

#[test]
fn strip_comments_preserves_urls_inside_strings() {
    let raw = r#"{
  // comentario completo
  "url": "http://127.0.0.1:8080", // comentario final
  "version": 2
}"#;
    let cleaned = strip_json_line_comments(raw);
    let parsed: Value = serde_json::from_str(&cleaned).expect("json válido");
    assert_eq!(parsed["url"], "http://127.0.0.1:8080");
    assert_eq!(parsed["version"], 2);
}

#[test]
fn validate_rejects_api_key_in_json() {
    let cfg = json!({
        "version": 2,
        "models": [{ "model": "models/a.basalt" }],
        "server": { "api-key": "secret" }
    });
    assert!(validate_basic_config(&cfg).is_err());
}

#[test]
fn sanitize_profile_id_blocks_path_traversal() {
    assert!(sanitize_profile_id("../etc/passwd").is_err());
    assert!(sanitize_profile_id("a\\b").is_err());
    assert_eq!(sanitize_profile_id("coding-128k").unwrap(), "coding-128k");
}

#[test]
fn profile_crud_and_import_raw_config() {
    let mgr = temp_manager("profiles");
    mgr.ensure_default_profiles().unwrap();
    assert_eq!(mgr.list_profiles().unwrap().len(), 3);

    let dup = mgr
        .duplicate_profile("coding-128k", Some("Mi Preset".into()))
        .unwrap();
    assert_eq!(dup.name, "Mi Preset");

    let renamed = mgr.rename_profile(&dup.id, "Preset Renombrado").unwrap();
    assert_eq!(renamed.name, "Preset Renombrado");

    let raw_cfg_path = mgr.base_dir().join("raw.json");
    let raw_cfg = json!({
        "version": 2,
        "models": [{ "model": "models/qwen.basalt" }]
    });
    mgr.write_config_file(&raw_cfg_path, &raw_cfg).unwrap();
    let imported = mgr.import_profile_from_file(&raw_cfg_path).unwrap();
    assert_eq!(imported.name, "raw");

    mgr.delete_profile(&dup.id).unwrap();
    mgr.delete_profile(&imported.id).unwrap();
    assert_eq!(mgr.list_profiles().unwrap().len(), 3);

    // Crear dos perfiles nuevos con el mismo nombre no debe sobrescribir el primero.
    let first = mgr
        .save_profile(ProfileRecord {
            id: String::new(),
            name: "Mismo Nombre".into(),
            description: "Uno".into(),
            favorite: false,
            executable: None,
            python_path: None,
            created_at_ms: 0,
            updated_at_ms: 0,
            config: raw_cfg.clone(),
            extra_args: Vec::new(),
        })
        .unwrap();
    let second = mgr
        .save_profile(ProfileRecord {
            id: String::new(),
            name: "Mismo Nombre".into(),
            description: "Dos".into(),
            favorite: false,
            executable: None,
            python_path: None,
            created_at_ms: 0,
            updated_at_ms: 0,
            config: raw_cfg,
            extra_args: Vec::new(),
        })
        .unwrap();
    assert_ne!(first.id, second.id);
    assert_eq!(mgr.list_profiles().unwrap().len(), 5);

    let _ = fs::remove_dir_all(mgr.base_dir());
}

#[test]
fn list_models_in_dirs_merges_and_deduplicates() {
    let mgr = temp_manager("multimodels");
    let dir_a = mgr.base_dir().join("install-a").join("models");
    let dir_b = mgr.base_dir().join("install-b").join("models");
    fs::create_dir_all(&dir_a).unwrap();
    fs::create_dir_all(&dir_b).unwrap();
    fs::write(dir_a.join("Qwen4.basalt"), b"qwen").unwrap();
    fs::write(dir_b.join("Muse.basalt"), b"muse").unwrap();

    let models = mgr
        .list_models_in_dirs(&[dir_a.clone(), dir_b, dir_a])
        .expect("listado ok");
    assert_eq!(models.len(), 2);
    assert_eq!(models[0].file_name, "Muse.basalt");
    assert_eq!(models[1].file_name, "Qwen4.basalt");

    let _ = fs::remove_dir_all(mgr.base_dir());
}

#[test]
fn list_local_model_entries_and_delete_safely() {
    let mgr = temp_manager("localentries");
    let models_dir = mgr.base_dir().join("models");
    let outside_dir = mgr.base_dir().join("outside");
    fs::create_dir_all(&models_dir).unwrap();
    fs::create_dir_all(&outside_dir).unwrap();

    let complete_file = models_dir.join("Alpha.basalt");
    let partial_file = models_dir.join("Beta.basalt.part");
    let other_file = models_dir.join("notes.txt");
    let outside_file = outside_dir.join("Secret.basalt");
    fs::write(&complete_file, b"ok").unwrap();
    fs::write(&partial_file, b"partial").unwrap();
    fs::write(&other_file, b"ignore").unwrap();
    fs::write(&outside_file, b"outside").unwrap();

    let items = mgr
        .list_local_model_entries_in_dirs(std::slice::from_ref(&models_dir))
        .expect("list ok");
    assert_eq!(items.len(), 2);
    assert!(items[0].complete);
    assert_eq!(items[0].file_name, "Alpha.basalt");
    assert!(!items[1].complete);
    assert_eq!(items[1].file_name, "Beta.basalt.part");

    // Bloquea rutas fuera de allowed_dirs y extensiones no válidas.
    assert!(delete_local_model_file(&outside_file, std::slice::from_ref(&models_dir)).is_err());
    assert!(delete_local_model_file(&other_file, std::slice::from_ref(&models_dir)).is_err());

    // Permite eliminar tanto completos como parciales dentro de models_dir.
    delete_local_model_file(&partial_file, std::slice::from_ref(&models_dir))
        .expect("delete partial");
    delete_local_model_file(&complete_file, std::slice::from_ref(&models_dir))
        .expect("delete complete");
    assert!(!partial_file.exists());
    assert!(!complete_file.exists());

    let _ = fs::remove_dir_all(mgr.base_dir());
}

#[test]
fn sanitize_profile_id_blocks_reserved_windows_names_and_secrets_redacted() {
    assert!(sanitize_profile_id("CON").is_err());
    assert!(sanitize_profile_id("nul").is_err());
    assert!(sanitize_profile_id("COM1").is_err());
    assert!(sanitize_profile_id("my-profile_1").is_ok());

    assert_eq!(strip_partial_model_name("Model.Basalt.Part"), "Model");
    assert_eq!(strip_partial_model_name("Model.part.tmp"), "Model.part");

    let redacted = crate::platform::redact_cli_secrets(&[
        "serve".into(),
        "--api-key".into(),
        "super-secret".into(),
        "--token=abc123".into(),
    ]);
    assert_eq!(redacted, vec!["serve", "--api-key", "***", "--token=***"]);
}
