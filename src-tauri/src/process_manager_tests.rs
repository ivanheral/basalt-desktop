use super::*;

#[test]
fn split_cli_args_handles_quotes_and_escapes() {
    let parsed =
        split_cli_args(r#"--api-key "mi clave con espacios" --pool-workers 8 --tag 'a b'"#)
            .expect("debe parsear");
    assert_eq!(
        parsed,
        vec![
            "--api-key",
            "mi clave con espacios",
            "--pool-workers",
            "8",
            "--tag",
            "a b"
        ]
    );
    assert!(split_cli_args("--api-key \"sin cerrar").is_err());
}

#[test]
fn build_serve_args_avoids_duplicate_python_flag() {
    let cfg = Path::new("/tmp/basalt_config.json");
    let a = build_serve_args(
        cfg,
        Some("/venv/bin/python"),
        &["--spec".into(), "8".into()],
    );
    assert_eq!(
        a,
        vec![
            "serve",
            "--config",
            "/tmp/basalt_config.json",
            "--python",
            "/venv/bin/python",
            "--spec",
            "8"
        ]
    );

    let b = build_serve_args(
        cfg,
        Some("/venv/bin/python"),
        &["--python".into(), "/custom/python".into()],
    );
    assert_eq!(b.iter().filter(|x| *x == "--python").count(), 1);
}

#[test]
fn resolve_python_prefers_sibling_venv_for_other_build() {
    let base = std::env::temp_dir().join(format!(
        "basalt-venv-test-{}",
        uuid::Uuid::new_v4().simple()
    ));
    let exe_dir = base.join("glimmer").join("src-v010").join("bin");
    let exe = exe_dir.join(if cfg!(windows) {
        "basalt.exe"
    } else {
        "basalt"
    });
    let rel_py = if cfg!(windows) {
        Path::new(".venv").join("Scripts").join("python.exe")
    } else {
        Path::new(".venv").join("bin").join("python")
    };
    let sibling_py = base.join("glimmer").join("src").join(&rel_py);
    let global_py = base.join("main").join(&rel_py);

    std::fs::create_dir_all(&exe_dir).expect("exe dir");
    std::fs::write(&exe, b"bin").expect("exe");
    std::fs::create_dir_all(sibling_py.parent().unwrap()).expect("sibling dir");
    std::fs::write(&sibling_py, b"py").expect("sibling py");
    std::fs::create_dir_all(global_py.parent().unwrap()).expect("global dir");
    std::fs::write(&global_py, b"py").expect("global py");

    let resolved = resolve_python_for_executable(&exe, Some(&global_py.to_string_lossy()));
    assert_eq!(
        resolved.as_deref(),
        Some(sibling_py.to_string_lossy().as_ref())
    );

    // Si el python configurado ya pertenece al mismo árbol, se respeta.
    let kept = resolve_python_for_executable(&exe, Some(&sibling_py.to_string_lossy()));
    assert_eq!(kept.as_deref(), Some(sibling_py.to_string_lossy().as_ref()));

    // Sin .venv hermano ni propio, mantiene el global.
    let other_exe = base.join("other").join("bin").join("basalt");
    std::fs::create_dir_all(other_exe.parent().unwrap()).expect("other dir");
    let fallback = resolve_python_for_executable(&other_exe, Some(&global_py.to_string_lossy()));
    assert_eq!(
        fallback.as_deref(),
        Some(global_py.to_string_lossy().as_ref())
    );

    // Si src-v010 y ../src tienen uv.lock distintos, ignora ../src/.venv y respeta el python configurado
    // (incluso cuando un lock usa CRLF y el otro LF).
    std::fs::write(
        base.join("glimmer").join("src-v010").join("uv.lock"),
        b"pillow==13.0.0\r\n",
    )
    .expect("root lock");
    std::fs::write(
        base.join("glimmer").join("src").join("uv.lock"),
        b"pillow==12.3.0\n",
    )
    .expect("sib lock");
    std::fs::write(base.join("main").join("uv.lock"), b"pillow==13.0.0\n").expect("global lock");
    let kept_global = resolve_python_for_executable(&exe, Some(&global_py.to_string_lossy()));
    assert_eq!(
        kept_global.as_deref(),
        Some(global_py.to_string_lossy().as_ref())
    );

    let _ = std::fs::remove_dir_all(&base);
}

#[test]
fn validate_config_models_exist_rejects_missing_and_placeholder_paths() {
    let base = std::env::temp_dir().join(format!(
        "basalt-model-check-{}",
        uuid::Uuid::new_v4().simple()
    ));
    let cfg_path = base.join("basalt_config.json");
    let real_model = base.join("real.basalt");
    std::fs::create_dir_all(&base).expect("base dir");
    std::fs::write(&real_model, b"pack").expect("model");

    let missing_cfg = serde_json::json!({
        "version": 2,
        "models": [{ "model": "models/model.basalt" }]
    });
    let err = validate_config_models_exist(&missing_cfg, &cfg_path).unwrap_err();
    assert!(err.contains("no encontrado"));

    let ok_cfg = serde_json::json!({
        "version": 2,
        "models": [{ "model": "real.basalt" }]
    });
    assert!(validate_config_models_exist(&ok_cfg, &cfg_path).is_ok());

    let _ = std::fs::remove_dir_all(&base);
}

#[test]
fn parse_doctor_json_matches_schema_v1() {
    let raw = r#"{
  "schema": 1,
  "ok": true,
  "python": {"version": "3.12.4", "executable": "C:/py/python.exe"},
  "driver": {"name": "610.57.04", "cuda": "13.3"},
  "gpus": [{"index": 0, "name": "RTX 5090", "arch": "12.0", "vram_mib": 32607}],
  "cuda": {"cublas": {"found": true, "path": "cublas64_13.dll", "version": "13.6.0"}},
  "ram": {"total_mib": 65536, "available_mib": 48000},
  "disk": {"path": "models", "free_bytes": 100000, "total_bytes": 200000},
  "checks": [{"id": "driver", "status": "ok", "message": "NVIDIA driver OK"}]
}"#;
    let report = parse_doctor_output(raw, "", raw, Some(0));
    assert!(report.used_json);
    assert!(report.ok);
    assert_eq!(report.schema, Some(1));
    assert_eq!(report.gpus.len(), 1);
    assert_eq!(report.gpus[0].name, "RTX 5090");
    assert_eq!(report.gpus[0].vram_mib, Some(32607));
    assert_eq!(report.checks.len(), 1);
}

#[test]
fn parse_doctor_fallback_text_detects_warn_and_fail() {
    let stderr = "driver ok\nwarning: less than 8 GiB RAM\nerror: cublas64_13.dll missing\n";
    let report = parse_doctor_output("", stderr, stderr, Some(1));
    assert!(!report.used_json);
    assert!(!report.ok);
    assert_eq!(report.checks[0].status, "ok");
    assert_eq!(report.checks[1].status, "warn");
    assert_eq!(report.checks[2].status, "fail");
}

#[test]
fn parse_probe_workers_supports_text_and_json() {
    assert_eq!(
        parse_probe_workers("best run: --pool-workers 12 (84 tok/s)"),
        Some(12)
    );
    assert_eq!(parse_probe_workers("pool-workers: 16"), Some(16));
    assert_eq!(
        parse_probe_workers(r#"{"suggested_pool_workers": 10}"#),
        Some(10)
    );
    assert_eq!(parse_probe_workers("sin sugerencia numérica"), None);
}

#[test]
fn strip_ansi_removes_escape_sequences() {
    assert_eq!(strip_ansi_codes("\x1b[32mready\x1b[0m"), "ready");
}

#[test]
fn classify_log_levels_correctly() {
    assert_eq!(
        classify_log_level("warning: low VRAM reserve", LogStream::Stderr),
        LogLevel::Warn
    );
    assert_eq!(
        classify_log_level("ERROR: failed to open model", LogStream::Stderr),
        LogLevel::Error
    );
    assert_eq!(
        classify_log_level("ready on 127.0.0.1:8080", LogStream::Stderr),
        LogLevel::Info
    );
    assert_eq!(
        classify_log_level("completed with 0 errors", LogStream::Stderr),
        LogLevel::Info
    );
}

#[test]
fn build_config_check_args_uses_positional_file() {
    let args = build_config_check_args("basalt_config.json", Some("/venv/bin/python"));
    assert_eq!(
        args,
        vec![
            "config",
            "check",
            "basalt_config.json",
            "--json",
            "--python",
            "/venv/bin/python"
        ]
    );
}

#[test]
fn is_basalt_engine_name_excludes_desktop_and_probe() {
    assert!(is_basalt_engine_name("basalt.exe"));
    assert!(is_basalt_engine_name("basalt"));
    assert!(is_basalt_engine_name("/usr/local/bin/basalt"));
    assert!(is_basalt_engine_name(r"C:\basalt\bin\BASALT.EXE"));
    assert!(!is_basalt_engine_name("basalt-desktop.exe"));
    assert!(!is_basalt_engine_name("basalt-desktop"));
    assert!(!is_basalt_engine_name("basalt-probe.exe"));
    assert!(!is_basalt_engine_name("python.exe"));
}

#[test]
fn parse_windows_processes_json_handles_array_and_single_object() {
    let arr = r#"[
        {"ProcessId": 100, "Name": "basalt.exe", "CommandLine": "basalt.exe serve --config a.json"},
        {"ProcessId": 200, "Name": "basalt-desktop.exe", "CommandLine": "basalt-desktop.exe"},
        {"ProcessId": 300, "Name": "basalt.exe", "CommandLine": "self"}
    ]"#;
    let parsed = parse_windows_processes_json(arr, 300, Some(100));
    assert_eq!(parsed.len(), 1);
    assert_eq!(parsed[0].pid, 100);
    assert!(parsed[0].managed);

    let single = r#"{"ProcessId": 456, "Name": "basalt.exe", "CommandLine": null}"#;
    let one = parse_windows_processes_json(single, 300, None);
    assert_eq!(one.len(), 1);
    assert_eq!(one[0].pid, 456);
    assert!(!one[0].managed);
    assert_eq!(one[0].command_line, None);
}

#[test]
fn parse_unix_ps_output_filters_exact_basalt_binary() {
    let raw = "\
101 basalt /opt/basalt/bin/basalt serve --config c.json
102 basalt-desktop /usr/bin/basalt-desktop
103 basalt /opt/basalt/bin/basalt --serve
";
    let parsed = parse_unix_ps_output(raw, 103, Some(101));
    assert_eq!(parsed.len(), 1);
    assert_eq!(parsed[0].pid, 101);
    assert!(parsed[0].managed);
}

#[test]
fn parse_unix_ps_output_handles_macos_paths_with_spaces() {
    let raw = "\
201 /Users/John Doe/basalt/bin/basalt /Users/John Doe/basalt/bin/basalt serve --config c.json
202 /Users/John Doe/basalt-desktop /Users/John Doe/basalt-desktop
";
    let parsed = parse_unix_ps_output(raw, 999, None);
    assert_eq!(parsed.len(), 1);
    assert_eq!(parsed[0].pid, 201);
    assert_eq!(parsed[0].name, "/Users/John Doe/basalt/bin/basalt");
}
