use super::*;

#[test]
fn parse_nvidia_smi_gpus_parses_single_and_multi_gpu() {
    let sample = "\
0, NVIDIA GeForce RTX 5090, 32607, 610.57.04, 12.0
1, NVIDIA GeForce RTX 4090, 24564, 610.57.04, 8.9
";
    let gpus = parse_nvidia_smi_gpus(sample);
    assert_eq!(gpus.len(), 2);
    assert_eq!(gpus[0].name, "NVIDIA GeForce RTX 5090");
    assert_eq!(gpus[0].vram_mib, Some(32607));
    assert!(gpus[0].blackwell_compatible);
    assert_eq!(gpus[0].arch_label.as_deref(), Some("Blackwell (sm_120)"));
    assert!(!gpus[1].blackwell_compatible);
    assert_eq!(gpus[1].arch_label.as_deref(), Some("Ada Lovelace (sm_89)"));
}

#[test]
fn parse_nvidia_smi_handles_na_fields() {
    let sample = "0, NVIDIA GB10, [N/A], 610.10, 12.1\n";
    let gpus = parse_nvidia_smi_gpus(sample);
    assert_eq!(gpus.len(), 1);
    assert_eq!(gpus[0].vram_mib, None);
    assert!(gpus[0].blackwell_compatible);
}

#[test]
fn parse_nvidia_smi_cuda_version_extracts_header() {
    let header = "| NVIDIA-SMI 610.57.04    Driver Version: 610.57.04    CUDA Version: 13.3 |";
    assert_eq!(
        parse_nvidia_smi_cuda_version(header).as_deref(),
        Some("13.3")
    );

    let umd_header =
        "| NVIDIA-SMI 621.47                 KMD Version: 621.47        CUDA UMD Version: 13.5     |";
    assert_eq!(
        parse_nvidia_smi_cuda_version(umd_header).as_deref(),
        Some("13.5")
    );
}

#[test]
fn parse_python_and_nvcc_versions() {
    assert_eq!(
        parse_python_version("Python 3.12.4\n"),
        Some(("3.12.4".to_string(), 3, 12))
    );
    assert_eq!(parse_python_version("Python was not found"), None);
    assert_eq!(
        parse_nvcc_version("Cuda compilation tools, release 13.3, V13.3.10\n").as_deref(),
        Some("13.3")
    );
}

#[test]
fn recommend_profile_matches_gpu_and_vram() {
    let gpus = parse_nvidia_smi_gpus("0, RTX 5090, 32607, 610.57, 12.0");
    assert_eq!(recommend_profile(&gpus, 32607).0, "coding-128k");

    let small = parse_nvidia_smi_gpus("0, RTX 5070, 12227, 610.57, 12.0");
    assert_eq!(recommend_profile(&small, 12227).0, "bajo-vram");

    let multi =
        parse_nvidia_smi_gpus("0, RTX 5090, 32607, 610.57, 12.0\n1, RTX 5090, 32607, 610.57, 12.0");
    assert_eq!(recommend_profile(&multi, 65214).0, "multi-gpu");
}

#[test]
fn prepare_install_workspace_creates_expected_layout_and_blocks_traversal() {
    let base = std::env::temp_dir().join(format!("basalt-ws-test-{}", uuid::Uuid::new_v4()));
    let res = prepare_install_workspace(&base.to_string_lossy()).expect("workspace creado");
    assert!(Path::new(&res.models_dir).is_dir());
    assert!(Path::new(&res.configs_dir).is_dir());
    assert_eq!(res.created_dirs.len(), 3);

    assert!(prepare_install_workspace("relative/path").is_err());
    assert!(prepare_install_workspace(&format!("{}/../escape", base.display())).is_err());

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn parse_nvidia_smi_live_telemetry_parses_all_fields() {
    let sample = "0, NVIDIA GeForce RTX 5090, 00000000:01:00.0, 92, 22000, 32607, 67, 450.5, 575.0, 2805, 14001, 5, 5, 16\n";
    let gpus = parse_nvidia_smi_live_telemetry(sample);
    assert_eq!(gpus.len(), 1);
    let g = &gpus[0];
    assert_eq!(g.index, Some(0));
    assert_eq!(g.name.as_deref(), Some("NVIDIA GeForce RTX 5090"));
    assert_eq!(g.util_pct, Some(92.0));
    assert_eq!(g.used_mib, Some(22000));
    assert_eq!(g.total_mib, Some(32607));
    assert_eq!(g.temp_c, Some(67.0));
    assert_eq!(g.power_w, Some(450.5));
    assert_eq!(g.power_limit_w, Some(575.0));
    assert_eq!(g.sm_clock_mhz, Some(2805));
    assert_eq!(g.mem_clock_mhz, Some(14001));
    assert_eq!(g.pcie_gen, Some(5));
    assert_eq!(g.pcie_width, Some(16));
    assert_eq!(g.source.as_deref(), Some("nvidia-smi"));
}

#[test]
fn parse_macos_vm_stat_available_mib_reads_pages() {
    let sample = "\
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               10240.
Pages active:                            400000.
Pages inactive:                           20480.
Pages speculative:                         2048.
";
    // (10240 + 20480 + 2048) * 16384 / 1048576 = 512 MiB
    assert_eq!(parse_macos_vm_stat_available_mib(sample), Some(512));
}

#[test]
fn resolve_prereq_command_rejects_unknown_ids() {
    assert!(resolve_prereq_command("arbitrary; rm -rf /", None).is_err());
    assert!(resolve_prereq_command("driver", None).is_err());
}

#[test]
fn cancel_prerequisite_install_returns_false_when_idle() {
    INSTALL_ACTIVE.store(false, Ordering::SeqCst);
    assert!(!cancel_prerequisite_install());
}

#[test]
fn parse_macos_system_profiler_gpus_distinguishes_apple_and_intel() {
    let sample = r#"{
  "SPDisplaysDataType": [
    { "sppci_model": "Apple M4 Max", "spdisplays_vendor": "sppci_vendor_Apple", "spdisplays_vram_shared": "64 GB" },
    { "sppci_model": "AMD Radeon Pro 5500M", "spdisplays_vendor": "AMD", "spdisplays_vram": "8 GB" }
  ]
}"#;
    let gpus = parse_macos_system_profiler_gpus(sample, "aarch64");
    assert_eq!(gpus.len(), 2);
    assert_eq!(gpus[0].vendor, "apple");
    assert_eq!(gpus[0].vram_mib, Some(65536));
    assert!(gpus[0]
        .arch_label
        .as_deref()
        .unwrap_or("")
        .contains("Apple Silicon"));
    assert_eq!(gpus[1].vendor, "amd");
    assert_eq!(gpus[1].vram_mib, Some(8192));
    assert!(!gpus[1]
        .arch_label
        .as_deref()
        .unwrap_or("")
        .contains("Apple Silicon"));
}
