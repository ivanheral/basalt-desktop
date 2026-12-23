use super::*;

#[test]
fn normalize_repo_id_accepts_slug_and_full_url() {
    assert_eq!(
        normalize_repo_id("jesdga/Qwen4-35B-A3B-Basalt").unwrap(),
        "jesdga/Qwen4-35B-A3B-Basalt"
    );
    assert_eq!(
        normalize_repo_id("https://huggingface.co/jesdga/Gemma-4-Basalt/tree/main").unwrap(),
        "jesdga/Gemma-4-Basalt"
    );
    assert!(normalize_repo_id("invalido").is_err());
    assert!(normalize_repo_id("../mal/repo").is_err());
}

#[test]
fn validate_repo_file_path_blocks_traversal() {
    assert_eq!(
        validate_repo_file_path("packs/Qwen4-NVFP4.basalt").unwrap(),
        "packs/Qwen4-NVFP4.basalt"
    );
    assert!(validate_repo_file_path("../secret.basalt").is_err());
    assert!(validate_repo_file_path("a/../b.basalt").is_err());
    #[cfg(windows)]
    assert!(validate_repo_file_path("C:evil.gguf").is_err());
}

#[test]
fn extract_base_model_from_tags_skips_prefixed_variants() {
    let tags = vec![
        "gguf".to_string(),
        "base_model:quantized:google/gemma-4-26B-A4B-it".to_string(),
        "base_model:google/gemma-4-26B-A4B-it".to_string(),
    ];
    assert_eq!(
        extract_base_model_from_tags(&tags).as_deref(),
        Some("google/gemma-4-26B-A4B-it")
    );
}

#[test]
fn build_hf_download_url_encodes_spaces_and_keeps_slashes() {
    let url = build_hf_download_url("jesdga/Test-Basalt", "sub dir/My Model.basalt");
    assert_eq!(
        url,
        "https://huggingface.co/jesdga/Test-Basalt/resolve/main/sub%20dir/My%20Model.basalt?download=true"
    );
}
