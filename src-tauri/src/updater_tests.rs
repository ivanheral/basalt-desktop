use super::*;

#[test]
fn parse_and_compare_semver_handles_prefixes_and_hashes() {
    assert_eq!(
        extract_version_string("basalt 0.10.2 (abc1234)").as_deref(),
        Some("0.10.2")
    );
    assert_eq!(parse_semver("v0.11.0-rc1"), Some((0, 11, 0)));
    assert!(is_newer_version("0.10.2", "v0.10.3"));
    assert!(is_newer_version("0.10.2", "0.11.0"));
    assert!(!is_newer_version("0.10.2", "0.10.2"));
    assert!(!is_newer_version("0.11.0", "0.10.9"));
}

#[test]
fn select_release_asset_matches_os_and_arch() {
    let assets = vec![
        GithubAsset {
            name: "basalt-v0.11.0-linux-x64.tar.gz".into(),
            browser_download_url: "https://github.com/jesdga95/basalt/releases/download/v0.11.0/basalt-v0.11.0-linux-x64.tar.gz".into(),
            size: 100,
            digest: None,
        },
        GithubAsset {
            name: "basalt-v0.11.0-windows-x64.zip".into(),
            browser_download_url: "https://github.com/jesdga95/basalt/releases/download/v0.11.0/basalt-v0.11.0-windows-x64.zip".into(),
            size: 200,
            digest: None,
        },
        GithubAsset {
            name: "basalt-v0.11.0-windows-arm64.zip".into(),
            browser_download_url: "https://github.com/jesdga95/basalt/releases/download/v0.11.0/basalt-v0.11.0-windows-arm64.zip".into(),
            size: 200,
            digest: None,
        },
    ];

    assert_eq!(
        select_release_asset(&assets, "windows", "x86_64")
            .unwrap()
            .name,
        "basalt-v0.11.0-windows-x64.zip"
    );
    assert_eq!(
        select_release_asset(&assets, "windows", "aarch64")
            .unwrap()
            .name,
        "basalt-v0.11.0-windows-arm64.zip"
    );
    assert_eq!(
        select_release_asset(&assets, "linux", "x86_64")
            .unwrap()
            .name,
        "basalt-v0.11.0-linux-x64.tar.gz"
    );
    assert!(select_release_asset(&assets, "macos", "aarch64").is_none());
}

#[test]
fn install_preserves_user_models_and_configs() {
    let base = std::env::temp_dir().join(format!("basalt-upd-test-{}", Uuid::new_v4()));
    let staged = base.join("staged");
    let root = base.join("install");
    fs::create_dir_all(staged.join("bin")).unwrap();
    fs::create_dir_all(staged.join("models")).unwrap();
    fs::create_dir_all(staged.join(".git")).unwrap();
    fs::write(staged.join("bin").join("basalt.exe"), b"NEW").unwrap();
    fs::write(staged.join("models").join("fake.basalt"), b"OVERWRITE").unwrap();
    fs::write(staged.join(".git").join("HEAD"), b"OVERWRITE").unwrap();
    fs::write(staged.join("basalt_config.json"), b"{}").unwrap();

    fs::create_dir_all(root.join("bin")).unwrap();
    fs::create_dir_all(root.join("models")).unwrap();
    fs::create_dir_all(root.join(".git")).unwrap();
    fs::write(root.join("bin").join("basalt.exe"), b"OLD").unwrap();
    fs::write(root.join("models").join("mine.basalt"), b"KEEP").unwrap();
    fs::write(root.join(".git").join("HEAD"), b"ref: refs/heads/main").unwrap();
    fs::write(root.join("basalt_config.json"), b"{\"keep\":true}").unwrap();

    install_from_staged(&staged, &root).expect("instalación ok");
    assert_eq!(
        fs::read(root.join("bin").join("basalt.exe")).unwrap(),
        b"NEW"
    );
    assert_eq!(
        fs::read(root.join("models").join("mine.basalt")).unwrap(),
        b"KEEP"
    );
    assert!(!root.join("models").join("fake.basalt").exists());
    assert_eq!(
        fs::read_to_string(root.join(".git").join("HEAD")).unwrap(),
        "ref: refs/heads/main"
    );
    assert_eq!(
        fs::read_to_string(root.join("basalt_config.json")).unwrap(),
        "{\"keep\":true}"
    );

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn resolve_install_root_handles_bin_and_flat_layouts() {
    assert_eq!(
        resolve_install_root(Path::new("/opt/basalt/bin/basalt")).unwrap(),
        PathBuf::from("/opt/basalt")
    );
    assert_eq!(
        resolve_install_root(Path::new("/opt/basalt/basalt")).unwrap(),
        PathBuf::from("/opt/basalt")
    );
}

#[test]
fn cmdline_matches_install_root_respects_path_boundaries() {
    assert!(cmdline_matches_install_root_os(
        r#""C:\basalt\bin\basalt.exe" serve --config a.json"#,
        r"c:\basalt",
        true
    ));
    assert!(!cmdline_matches_install_root_os(
        r#""C:\basalt-v2\bin\basalt.exe" serve --config a.json"#,
        r"c:\basalt",
        true
    ));
    assert!(cmdline_matches_install_root_os(
        "/opt/basalt/bin/basalt serve",
        "/opt/basalt",
        false
    ));
    assert!(!cmdline_matches_install_root_os(
        "/opt/Basalt/bin/basalt serve",
        "/opt/basalt",
        false
    ));
}

#[test]
fn semver_handles_prerelease_and_archive_listing_blocks_traversal() {
    assert!(is_newer_version("0.11.0-rc1", "0.11.0"));
    assert!(!is_newer_version("0.11.0", "0.11.0-rc1"));
    assert!(validate_archive_listing("bin/basalt.exe\nREADME.md\n").is_ok());
    assert!(validate_archive_listing("../evil.exe\n").is_err());
    assert!(validate_archive_listing("/etc/passwd\n").is_err());
    assert!(validate_archive_listing("C:\\Windows\\evil.dll\n").is_err());
}

#[test]
fn tar_verbose_validation_allows_internal_symlinks_only() {
    let ok = "lrwxrwxrwx 0/0 0 2026-01-01 00:00 lib/libcublas.so -> libcublas.so.13\n";
    assert!(validate_tar_verbose_listing(ok).is_ok());
    let abs = "lrwxrwxrwx 0/0 0 2026-01-01 00:00 bin/evil -> /bin/sh\n";
    assert!(validate_tar_verbose_listing(abs).is_err());
    let esc = "lrwxrwxrwx 0/0 0 2026-01-01 00:00 lib/evil -> ../../etc/passwd\n";
    assert!(validate_tar_verbose_listing(esc).is_err());
    let hard = "hrwxr-xr-x 0/0 0 2026-01-01 00:00 bin/a link to bin/b\n";
    assert!(validate_tar_verbose_listing(hard).is_err());
}
