use std::sync::OnceLock;
use std::time::Duration;

use reqwest::Client;
use serde_json::Value;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use crate::models::{
    ConcurrencyTelemetry, GpuTelemetry, HealthStatus, LastTimings, LoadedModelInfo, RamTelemetry,
    ServerStatus, ServerTelemetry,
};
use crate::platform::{build_http_client, format_host_port, normalize_connect_host};

const DEFAULT_TIMEOUT: Duration = Duration::from_millis(1500);
const MAX_RESPONSE_BYTES: usize = 64 * 1024;

fn shared_http_client() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    CLIENT.get_or_init(|| build_http_client(None))
}

/// Consulta `GET /health` del servidor Basalt sin depender de OpenSSL/TLS externo.
pub async fn check_health(host: &str, port: u16, timeout: Option<Duration>) -> HealthStatus {
    let connect_host = normalize_connect_host(host);
    let addr = format_host_port(&connect_host, port);
    let host_header = addr.clone();
    let dur = timeout.unwrap_or(DEFAULT_TIMEOUT);

    let result = tokio::time::timeout(dur, fetch_health_http(&addr, &host_header)).await;
    match result {
        Ok(Ok((http_status, body))) => parse_health_response(http_status, &body),
        Ok(Err(err)) => unreachable_status(err),
        Err(_) => unreachable_status("tiempo de espera agotado al consultar /health".to_string()),
    }
}

async fn fetch_health_http(addr: &str, host_header: &str) -> Result<(u16, String), String> {
    let mut stream = TcpStream::connect(addr)
        .await
        .map_err(|e| format!("no se pudo conectar a {addr}: {e}"))?;

    let req = format!(
        "GET /health HTTP/1.1\r\nHost: {host_header}\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
    );
    stream
        .write_all(req.as_bytes())
        .await
        .map_err(|e| format!("error al enviar petición /health: {e}"))?;

    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 2048];
    loop {
        let read = stream
            .read(&mut chunk)
            .await
            .map_err(|e| format!("error al leer respuesta /health: {e}"))?;
        if read == 0 {
            break;
        }
        if buf.len() + read > MAX_RESPONSE_BYTES {
            return Err("respuesta /health demasiado grande".to_string());
        }
        buf.extend_from_slice(&chunk[..read]);
        if http_response_complete(&buf) {
            break;
        }
    }

    split_http_response_bytes(&buf)
}

#[cfg(test)]
fn split_http_response(raw: &str) -> Result<(u16, String), String> {
    split_http_response_bytes(raw.as_bytes())
}

fn find_header_end(raw: &[u8]) -> Option<(usize, usize)> {
    if let Some(pos) = raw.windows(4).position(|w| w == b"\r\n\r\n") {
        return Some((pos, pos + 4));
    }
    raw.windows(2)
        .position(|w| w == b"\n\n")
        .map(|pos| (pos, pos + 2))
}

fn split_http_response_bytes(raw: &[u8]) -> Result<(u16, String), String> {
    let (head_end, body_start) =
        find_header_end(raw).ok_or_else(|| "respuesta HTTP incompleta".to_string())?;
    let head = String::from_utf8_lossy(&raw[..head_end]);
    let body_raw = &raw[body_start..];

    let status_line = head
        .lines()
        .next()
        .ok_or_else(|| "falta línea de estado HTTP".to_string())?;
    let http_status = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or_else(|| format!("código HTTP inválido: {status_line}"))?;

    let is_chunked = head.lines().any(|line| {
        let lower = line.to_ascii_lowercase();
        lower.starts_with("transfer-encoding:") && lower.contains("chunked")
    });

    let body = if is_chunked {
        String::from_utf8_lossy(&decode_chunked_body_bytes(body_raw)?).into_owned()
    } else {
        String::from_utf8_lossy(body_raw).into_owned()
    };

    Ok((http_status, body))
}

fn decode_chunked_body_bytes(input: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len());
    let mut rest = input;
    while let Some(crlf_pos) = rest.windows(2).position(|w| w == b"\r\n") {
        let size_line = String::from_utf8_lossy(&rest[..crlf_pos]);
        let hex_size = size_line.split(';').next().unwrap_or("").trim();
        let size = usize::from_str_radix(hex_size, 16)
            .map_err(|_| format!("tamaño de chunk HTTP inválido: '{hex_size}'"))?;
        if size == 0 {
            return Ok(out);
        }
        let after_size = &rest[crlf_pos + 2..];
        if after_size.len() < size {
            return Err("respuesta HTTP chunked truncada".to_string());
        }
        out.extend_from_slice(&after_size[..size]);
        rest = after_size[size..]
            .strip_prefix(b"\r\n")
            .ok_or_else(|| "chunk HTTP sin terminador CRLF".to_string())?;
    }
    Err("respuesta HTTP chunked incompleta".to_string())
}

fn find_content_length(head: &str) -> Option<usize> {
    head.lines().find_map(|line| {
        let (k, v) = line.split_once(':')?;
        k.trim()
            .eq_ignore_ascii_case("content-length")
            .then(|| v.trim().parse::<usize>().ok())
            .flatten()
    })
}

fn http_response_complete(buf: &[u8]) -> bool {
    let Some((_, body_start)) = find_header_end(buf) else {
        return false;
    };
    let head = String::from_utf8_lossy(&buf[..body_start]);
    let body = &buf[body_start..];
    if let Some(cl) = find_content_length(&head) {
        return body.len() >= cl;
    }
    let is_chunked = head.lines().any(|line| {
        let lower = line.to_ascii_lowercase();
        lower.starts_with("transfer-encoding:") && lower.contains("chunked")
    });
    if is_chunked {
        return body.windows(5).any(|w| w == b"0\r\n\r\n") || body.starts_with(b"0\r\n\r\n");
    }
    false
}

/// Convierte una respuesta HTTP de `/health` de Basalt en `HealthStatus`.
pub fn parse_health_response(http_status: u16, body: &str) -> HealthStatus {
    let json: Option<Value> = serde_json::from_str(body.trim()).ok();

    let Some(val) = json else {
        let mapped = if http_status == 503 {
            ServerStatus::Loading
        } else {
            ServerStatus::Error
        };
        return HealthStatus {
            reachable: true,
            http_status: Some(http_status),
            status: mapped,
            service: None,
            loaded: None,
            loading: None,
            percent: None,
            progress: None,
            message: Some(if http_status == 200 {
                "HTTP 200 (respuesta no-JSON)".to_string()
            } else {
                format!("HTTP {http_status}")
            }),
            model: None,
            max_context: None,
            images: None,
            api_key_required: None,
            error: (mapped == ServerStatus::Error).then(|| body.trim().to_string()),
        };
    };

    let raw_status = val.get("status").and_then(Value::as_str);
    let loaded = val.get("loaded").and_then(Value::as_bool);
    let loading = val.get("loading").and_then(Value::as_bool);
    let percent = val.get("percent").and_then(Value::as_f64);
    let progress = val.get("progress").and_then(Value::as_f64);
    let message = val
        .get("message")
        .and_then(Value::as_str)
        .map(ToOwned::to_owned);

    let mapped_status = if raw_status == Some("starting") {
        ServerStatus::Starting
    } else if loading == Some(true) || raw_status == Some("loading") {
        ServerStatus::Loading
    } else if http_status == 200
        && (loaded == Some(true)
            || raw_status == Some("ok")
            || raw_status == Some("ready")
            || (loaded == Some(false) && loading == Some(false)))
    {
        ServerStatus::Ready
    } else if http_status == 503 {
        ServerStatus::Loading
    } else {
        ServerStatus::Error
    };

    HealthStatus {
        reachable: true,
        http_status: Some(http_status),
        status: mapped_status,
        service: val
            .get("service")
            .and_then(Value::as_str)
            .map(ToOwned::to_owned),
        loaded,
        loading,
        percent,
        progress,
        message,
        model: val
            .get("model")
            .and_then(Value::as_str)
            .map(ToOwned::to_owned),
        max_context: val.get("max_context").and_then(Value::as_u64),
        images: val.get("images").and_then(Value::as_bool),
        api_key_required: val.get("api_key").and_then(Value::as_bool),
        error: None,
    }
}

/// Alias sintéticos añadidos por forks de Basalt en `router.models()`.
const SYNTHETIC_ALIAS_IDS: &[&str] = &[
    "qwen3.8-27b",
    "qwen3.8-27b-coder",
    "qwen3.8-27b-quasar-nvfp4",
    "Qwen3.8-27B-QUASAR-NVFP4",
    "qwen3.8-flash-next-coder-iq1_m",
    "coder-iq1_m",
    "qwen3.8-flash-next",
    "Qwen3.8-Flash-Next",
    "qwen2.5-coder-32b",
    "claude-3-5-sonnet-20241022",
    "claude-3-7-sonnet-20250219",
    "claude-3-5-haiku-20241022",
    "default",
];

/// Consulta `GET /v1/status` y devuelve modelos (sin alias sintéticos) y telemetría en vivo.
pub async fn fetch_v1_status(
    host: &str,
    port: u16,
    api_key: Option<&str>,
    timeout: Option<Duration>,
) -> Result<(Vec<LoadedModelInfo>, Option<ServerTelemetry>), String> {
    let connect_host = normalize_connect_host(host);
    let url = format!("http://{}/v1/status", format_host_port(&connect_host, port));
    let req_timeout = timeout.unwrap_or(Duration::from_millis(1200));
    let mut req = shared_http_client().get(&url).timeout(req_timeout);
    if let Some(key) = api_key.map(str::trim).filter(|k| !k.is_empty()) {
        req = req.bearer_auth(key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("no se pudo consultar /v1/status: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("GET /v1/status devolvió HTTP {}", status.as_u16()));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("respuesta inválida de /v1/status: {e}"))?;
    Ok((parse_v1_status_models(&body), parse_v1_telemetry(&body)))
}

/// Consulta `GET /metrics` de Basalt (hardware completo multi-GPU, PCIe, relojes, CPU, RAM y live tok/s).
pub async fn fetch_metrics_telemetry(
    host: &str,
    port: u16,
    api_key: Option<&str>,
    timeout: Option<Duration>,
) -> Result<Option<ServerTelemetry>, String> {
    let connect_host = normalize_connect_host(host);
    let url = format!("http://{}/metrics", format_host_port(&connect_host, port));
    let req_timeout = timeout.unwrap_or(Duration::from_millis(1200));
    let mut req = shared_http_client().get(&url).timeout(req_timeout);
    if let Some(key) = api_key.map(str::trim).filter(|k| !k.is_empty()) {
        req = req.bearer_auth(key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("no se pudo consultar /metrics: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!(
            "GET /metrics devolvió HTTP {}",
            resp.status().as_u16()
        ));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("respuesta inválida de /metrics: {e}"))?;
    Ok(parse_metrics_telemetry(&body))
}

fn bytes_to_mib(v: Option<&Value>) -> Option<u64> {
    v.and_then(Value::as_f64)
        .filter(|n| n.is_finite() && *n >= 0.0)
        .map(|n| (n / (1024.0 * 1024.0)).round() as u64)
}

fn bytes_to_gib(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64)
        .filter(|n| n.is_finite() && *n >= 0.0)
        .map(|n| (n / (1024.0 * 1024.0 * 1024.0) * 10.0).round() / 10.0)
}

/// Parsea `GET /metrics` de Basalt devolviendo métricas completas de GPU/CPU/RAM/disco y tok/s en vivo.
pub fn parse_metrics_telemetry(val: &Value) -> Option<ServerTelemetry> {
    let hw = val.get("hardware");
    let hw_static = val.get("hardware_static");
    let live = val.get("live");

    let mut static_names: std::collections::HashMap<u32, (Option<String>, Option<String>)> =
        std::collections::HashMap::new();
    if let Some(arr) = hw_static
        .and_then(|s| s.get("gpus"))
        .and_then(Value::as_array)
    {
        for item in arr {
            if let Some(idx) = item.get("index").and_then(Value::as_u64).map(|n| n as u32) {
                let name = item
                    .get("name")
                    .and_then(Value::as_str)
                    .map(ToOwned::to_owned);
                let bus = item
                    .get("bus")
                    .and_then(Value::as_str)
                    .map(ToOwned::to_owned);
                static_names.insert(idx, (name, bus));
            }
        }
    }

    let mut gpus = Vec::new();
    if let Some(arr) = hw.and_then(|h| h.get("gpus")).and_then(Value::as_array) {
        for g in arr {
            let index = g.get("index").and_then(Value::as_u64).map(|n| n as u32);
            let (static_name, static_bus) = index
                .and_then(|i| static_names.get(&i).cloned())
                .unwrap_or((None, None));
            let vram_parts = g.get("vram_parts");
            let throttle = g
                .get("throttle")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned);
            gpus.push(GpuTelemetry {
                index,
                name: static_name
                    .or_else(|| g.get("name").and_then(Value::as_str).map(ToOwned::to_owned)),
                bus: static_bus,
                used_mib: bytes_to_mib(g.get("mem_used")),
                total_mib: bytes_to_mib(g.get("mem_total")),
                peak_mib: bytes_to_mib(g.get("mem_used_peak")),
                util_pct: g.get("util").and_then(Value::as_f64),
                temp_c: g.get("temp").and_then(Value::as_f64),
                power_w: g.get("power").and_then(Value::as_f64),
                power_limit_w: g.get("power_limit").and_then(Value::as_f64),
                pcie_gen: g.get("pcie_gen").and_then(Value::as_u64).map(|n| n as u32),
                pcie_gen_max: g
                    .get("pcie_gen_max")
                    .and_then(Value::as_u64)
                    .map(|n| n as u32),
                pcie_width: g
                    .get("pcie_width")
                    .and_then(Value::as_u64)
                    .map(|n| n as u32),
                pcie_rx_mb: g.get("pcie_rx_mb").and_then(Value::as_f64),
                pcie_tx_mb: g.get("pcie_tx_mb").and_then(Value::as_f64),
                sm_clock_mhz: g.get("sm_clock").and_then(Value::as_u64).map(|n| n as u32),
                mem_clock_mhz: g.get("mem_clock").and_then(Value::as_u64).map(|n| n as u32),
                throttle,
                expert_slots: g.get("expert_slots").and_then(Value::as_u64),
                h2d_gbps: g.get("h2d_gbps").and_then(Value::as_f64),
                vram_experts_mib: bytes_to_mib(vram_parts.and_then(|p| p.get("experts"))),
                vram_kv_mib: bytes_to_mib(vram_parts.and_then(|p| p.get("kv"))),
                vram_other_mib: bytes_to_mib(vram_parts.and_then(|p| p.get("other"))),
                source: Some("metrics".to_string()),
            });
        }
    }

    let ram = hw.and_then(|h| {
        let used_gib = bytes_to_gib(h.get("ram_used"));
        let total_gib = bytes_to_gib(h.get("ram_total"));
        let parts = h.get("ram_parts");
        let experts_gib = bytes_to_gib(parts.and_then(|p| p.get("experts")));
        let page_cache_gib = bytes_to_gib(parts.and_then(|p| p.get("page_cache")));
        (used_gib.is_some() || total_gib.is_some()).then_some(RamTelemetry {
            used_gib,
            total_gib,
            experts_gib,
            page_cache_gib,
        })
    });

    let cpu_pct = hw.and_then(|h| h.get("cpu")).and_then(Value::as_f64);
    let disk_read_mb = hw
        .and_then(|h| h.get("disk_read_mb"))
        .and_then(Value::as_f64);
    let driver = hw_static
        .and_then(|s| s.get("driver"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned);
    let cuda = hw_static
        .and_then(|s| s.get("cuda"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned);
    let live_state = live
        .and_then(|l| l.get("state"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned);
    let live_tok_s = live.and_then(|l| l.get("tok_s")).and_then(Value::as_f64);
    let live_prefill_tok_s = live
        .and_then(|l| l.get("prefill_tok_s_mean"))
        .and_then(Value::as_f64);
    let concurrency = live.and_then(|l| {
        let running = l
            .get("slots")
            .and_then(|s| s.get("active"))
            .and_then(Value::as_u64);
        let queued = l.get("queued").and_then(Value::as_u64);
        (running.is_some() || queued.is_some()).then_some(ConcurrencyTelemetry { running, queued })
    });

    if gpus.is_empty()
        && ram.is_none()
        && cpu_pct.is_none()
        && disk_read_mb.is_none()
        && live_state.is_none()
    {
        return None;
    }

    let gpu = gpus.first().cloned();
    Some(ServerTelemetry {
        uptime_s: None,
        gpu,
        gpus,
        ram,
        cpu_pct,
        disk_read_mb,
        driver,
        cuda,
        live_state,
        live_tok_s,
        live_prefill_tok_s,
        concurrency,
        last_timings: None,
    })
}

/// Combina la telemetría de `/v1/status` con los datos ricos de `/metrics` y/o fallback `nvidia-smi`.
pub fn merge_telemetry(
    status_tel: Option<ServerTelemetry>,
    metrics_tel: Option<ServerTelemetry>,
    fallback_gpus: Vec<GpuTelemetry>,
) -> Option<ServerTelemetry> {
    if status_tel.is_none() && metrics_tel.is_none() && fallback_gpus.is_empty() {
        return None;
    }
    let st = status_tel.unwrap_or_default();
    let mt = metrics_tel.unwrap_or_default();

    let used_fallback_directly = mt.gpus.is_empty() && !fallback_gpus.is_empty();
    let mut gpus = if !mt.gpus.is_empty() {
        mt.gpus
    } else if !fallback_gpus.is_empty() {
        fallback_gpus.clone()
    } else if let Some(g) = st.gpu.clone() {
        vec![g]
    } else {
        Vec::new()
    };

    // Si /metrics trajo GPUs pero faltan campos básicos que sí tiene fallback_gpus, completarlos.
    if !used_fallback_directly && !gpus.is_empty() && !fallback_gpus.is_empty() {
        for gpu in &mut gpus {
            let matching = fallback_gpus
                .iter()
                .find(|fg| fg.index.is_some() && fg.index == gpu.index)
                .or_else(|| {
                    (gpu.index.is_none())
                        .then(|| fallback_gpus.first())
                        .flatten()
                });
            if let Some(fg) = matching {
                if gpu.name.is_none() {
                    gpu.name = fg.name.clone();
                }
                if gpu.bus.is_none() {
                    gpu.bus = fg.bus.clone();
                }
                if gpu.used_mib.is_none() {
                    gpu.used_mib = fg.used_mib;
                }
                if gpu.total_mib.is_none() {
                    gpu.total_mib = fg.total_mib;
                }
                if gpu.util_pct.is_none() {
                    gpu.util_pct = fg.util_pct;
                }
                if gpu.temp_c.is_none() {
                    gpu.temp_c = fg.temp_c;
                }
                if gpu.power_w.is_none() {
                    gpu.power_w = fg.power_w;
                }
                if gpu.power_limit_w.is_none() {
                    gpu.power_limit_w = fg.power_limit_w;
                }
                if gpu.sm_clock_mhz.is_none() {
                    gpu.sm_clock_mhz = fg.sm_clock_mhz;
                }
                if gpu.mem_clock_mhz.is_none() {
                    gpu.mem_clock_mhz = fg.mem_clock_mhz;
                }
                if gpu.pcie_gen.is_none() {
                    gpu.pcie_gen = fg.pcie_gen;
                }
                if gpu.pcie_gen_max.is_none() {
                    gpu.pcie_gen_max = fg.pcie_gen_max;
                }
                if gpu.pcie_width.is_none() {
                    gpu.pcie_width = fg.pcie_width;
                }
            }
        }
    }

    let ram = match (mt.ram, st.ram) {
        (Some(m), Some(s)) => Some(RamTelemetry {
            used_gib: m.used_gib.or(s.used_gib),
            total_gib: m.total_gib.or(s.total_gib),
            experts_gib: m.experts_gib,
            page_cache_gib: m.page_cache_gib,
        }),
        (Some(m), None) => Some(m),
        (None, Some(s)) => Some(s),
        (None, None) => None,
    };

    let gpu = gpus.first().cloned().or(st.gpu);
    Some(ServerTelemetry {
        uptime_s: st.uptime_s,
        gpu,
        gpus,
        ram,
        cpu_pct: mt.cpu_pct,
        disk_read_mb: mt.disk_read_mb,
        driver: mt.driver,
        cuda: mt.cuda,
        live_state: mt.live_state,
        live_tok_s: mt.live_tok_s,
        live_prefill_tok_s: mt.live_prefill_tok_s,
        concurrency: st.concurrency.or(mt.concurrency),
        last_timings: st.last_timings,
    })
}

/// Indica si una lista de GPUs necesita completarse con `nvidia-smi`.
pub fn gpus_need_fallback(gpus: &[GpuTelemetry]) -> bool {
    if gpus.is_empty() {
        return true;
    }
    gpus.iter().any(|g| {
        g.total_mib.is_none()
            || g.temp_c.is_none()
            || g.power_w.is_none()
            || g.sm_clock_mhz.is_none()
            || g.pcie_gen.is_none()
    })
}

/// Extrae métricas en vivo (GPU, RAM, concurrencia, uptime) de `GET /v1/status`.
pub fn parse_v1_telemetry(val: &Value) -> Option<ServerTelemetry> {
    let uptime_s = val.get("uptime_s").and_then(Value::as_u64);
    let machine = val.get("machine");
    let gpu = machine.and_then(|m| m.get("gpu")).and_then(|g| {
        g.is_object().then(|| GpuTelemetry {
            index: Some(0),
            name: g.get("name").and_then(Value::as_str).map(ToOwned::to_owned),
            used_mib: g.get("used_mib").and_then(Value::as_u64),
            total_mib: g.get("total_mib").and_then(Value::as_u64),
            util_pct: g.get("util_pct").and_then(Value::as_f64),
            temp_c: g.get("temp_c").and_then(Value::as_f64),
            power_w: g.get("power_w").and_then(Value::as_f64),
            source: Some("v1/status".to_string()),
            ..Default::default()
        })
    });
    let gpus = gpu.clone().into_iter().collect::<Vec<_>>();
    let ram = machine.and_then(|m| m.get("ram")).and_then(|r| {
        r.is_object().then(|| RamTelemetry {
            used_gib: r.get("used_gib").and_then(Value::as_f64),
            total_gib: r.get("total_gib").and_then(Value::as_f64),
            experts_gib: None,
            page_cache_gib: None,
        })
    });
    let concurrency = val.get("concurrency").and_then(|c| {
        c.is_object().then(|| ConcurrencyTelemetry {
            running: c.get("running").and_then(Value::as_u64),
            queued: c.get("queued").and_then(Value::as_u64),
        })
    });
    let last_timings = val.get("last_timings").and_then(|t| {
        t.is_object().then(|| LastTimings {
            at: t.get("at").and_then(Value::as_u64),
            prompt_n: t.get("prompt_n").and_then(Value::as_u64),
            prompt_per_second: t.get("prompt_per_second").and_then(Value::as_f64),
            predicted_n: t.get("predicted_n").and_then(Value::as_u64),
            predicted_per_second: t.get("predicted_per_second").and_then(Value::as_f64),
            cache_n: t.get("cache_n").and_then(Value::as_u64),
        })
    });
    if uptime_s.is_none()
        && gpu.is_none()
        && ram.is_none()
        && concurrency.is_none()
        && last_timings.is_none()
    {
        None
    } else {
        Some(ServerTelemetry {
            uptime_s,
            gpu,
            gpus,
            ram,
            concurrency,
            last_timings,
            ..Default::default()
        })
    }
}

/// Descarga un modelo concreto en caliente vía `POST /v1/unload`.
pub async fn unload_model(
    host: &str,
    port: u16,
    model_id: &str,
    api_key: Option<&str>,
    timeout: Option<Duration>,
) -> Result<String, String> {
    let connect_host = normalize_connect_host(host);
    let url = format!("http://{}/v1/unload", format_host_port(&connect_host, port));
    let client = shared_http_client();
    let trimmed = model_id.trim();
    let payload = if trimmed.is_empty() {
        serde_json::json!({})
    } else {
        serde_json::json!({ "model": trimmed })
    };
    let mut req = client
        .post(&url)
        .timeout(timeout.unwrap_or(Duration::from_secs(15)))
        .json(&payload);
    if let Some(key) = api_key.map(str::trim).filter(|k| !k.is_empty()) {
        req = req.bearer_auth(key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("no se pudo enviar /v1/unload: {e}"))?;
    let code = resp.status().as_u16();
    let text = resp.text().await.unwrap_or_default();
    if code == 200 {
        let parsed = serde_json::from_str::<Value>(&text).ok();
        return Ok(parsed
            .as_ref()
            .and_then(|v| v.get("status").and_then(Value::as_str))
            .unwrap_or("unloaded")
            .to_string());
    }
    if code == 409 {
        return Err("hay una petición en curso o en cola; inténtalo al terminar".to_string());
    }
    if code == 404 {
        return Err(format!(
            "el modelo '{trimmed}' no está disponible en el servidor"
        ));
    }
    let detail = serde_json::from_str::<Value>(&text)
        .ok()
        .and_then(|v| {
            v.get("error")
                .and_then(|e| e.get("message"))
                .and_then(Value::as_str)
                .map(ToOwned::to_owned)
        })
        .unwrap_or_else(|| format!("HTTP {code}"));
    Err(format!("no se pudo descargar el modelo: {detail}"))
}

/// Parsea `models` (o el campo `model` de primer nivel) de `GET /v1/status`.
pub fn parse_v1_status_models(val: &Value) -> Vec<LoadedModelInfo> {
    let mut out = Vec::new();
    let mut seen_clones: Vec<(Option<u64>, Option<u64>)> = Vec::new();

    if let Some(arr) = val.get("models").and_then(Value::as_array) {
        for item in arr {
            let Some(id) = item
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
            else {
                continue;
            };
            let created = item.get("created").and_then(Value::as_u64);
            let ctx = item
                .get("context_length")
                .and_then(Value::as_u64)
                .or_else(|| {
                    item.get("meta")
                        .and_then(|m| m.get("n_ctx"))
                        .and_then(Value::as_u64)
                });
            let clone_key = (created, ctx);
            if SYNTHETIC_ALIAS_IDS.contains(&id)
                && created.is_some()
                && seen_clones.contains(&clone_key)
            {
                continue;
            }
            if created.is_some() {
                seen_clones.push(clone_key);
            }
            let status = item
                .get("status")
                .and_then(|s| {
                    s.as_str()
                        .or_else(|| s.get("value").and_then(Value::as_str))
                })
                .unwrap_or("unloaded")
                .to_string();
            let asleep = item.get("asleep").and_then(Value::as_bool).unwrap_or(false);
            let running = item.get("running").and_then(Value::as_u64);
            out.push(LoadedModelInfo {
                id: id.to_string(),
                status,
                context_length: ctx,
                asleep,
                running,
            });
        }
    }

    if out.is_empty() {
        if let Some(id) = val
            .get("model")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let loading = val.get("loading").and_then(Value::as_bool).unwrap_or(false);
            let loaded = val.get("loaded").and_then(Value::as_bool).unwrap_or(false);
            let asleep = val.get("asleep").and_then(Value::as_bool).unwrap_or(false);
            let status = if loading {
                "loading"
            } else if loaded {
                "loaded"
            } else {
                "unloaded"
            };
            out.push(LoadedModelInfo {
                id: id.to_string(),
                status: status.to_string(),
                context_length: val.get("cache_max_tokens").and_then(Value::as_u64),
                asleep,
                running: val
                    .get("concurrency")
                    .and_then(|c| c.get("running"))
                    .and_then(Value::as_u64),
            });
        }
    }

    out
}

fn unreachable_status(err: String) -> HealthStatus {
    HealthStatus {
        reachable: false,
        http_status: None,
        status: ServerStatus::Stopped,
        service: None,
        loaded: None,
        loading: None,
        percent: None,
        progress: None,
        message: None,
        model: None,
        max_context: None,
        images: None,
        api_key_required: None,
        error: Some(err),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_health_loading_and_ready_states() {
        let starting = parse_health_response(
            503,
            r#"{"status":"starting","service":"basalt","api_key":false}"#,
        );
        assert_eq!(starting.status, ServerStatus::Starting);
        assert!(starting.reachable);

        let loading_200 = parse_health_response(
            200,
            r#"{"status":"ok","loaded":false,"loading":true,"percent":42.5,"service":"basalt"}"#,
        );
        assert_eq!(loading_200.status, ServerStatus::Loading);
        assert_eq!(loading_200.percent, Some(42.5));

        let loading_503 = parse_health_response(
            503,
            r#"{"status":"loading","loaded":false,"loading":true,"progress":0.75,"message":"loading the model's weights"}"#,
        );
        assert_eq!(loading_503.status, ServerStatus::Loading);
        assert_eq!(loading_503.progress, Some(0.75));

        let ready = parse_health_response(
            200,
            r#"{"status":"ok","loaded":true,"loading":false,"model":"qwen4","max_context":131072,"images":true,"api_key":true}"#,
        );
        assert_eq!(ready.status, ServerStatus::Ready);
        assert_eq!(ready.model.as_deref(), Some("qwen4"));
        assert_eq!(ready.max_context, Some(131072));
        assert_eq!(ready.api_key_required, Some(true));
    }

    #[test]
    fn split_http_handles_chunked_encoding() {
        let raw = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n10\r\n{\"status\":\"ok\", \r\n0f\r\n\"loaded\": true}\r\n0\r\n\r\n";
        let (code, body) = split_http_response(raw).expect("respuesta válida");
        assert_eq!(code, 200);
        assert_eq!(body, "{\"status\":\"ok\", \"loaded\": true}");
    }

    #[test]
    fn split_http_chunked_preserves_split_utf8_characters() {
        // Parte la secuencia UTF-8 de 'ó' (0xC3 0xB3) entre dos chunks HTTP.
        let mut raw =
            Vec::from(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n".as_slice());
        raw.extend_from_slice(b"b\r\n{\"msg\":\"le\xc3\r\n");
        raw.extend_from_slice(b"4\r\n\xb3n\"}\r\n0\r\n\r\n");
        let (code, body) = split_http_response_bytes(&raw).expect("utf-8 partido válido");
        assert_eq!(code, 200);
        assert_eq!(body, "{\"msg\":\"león\"}");
    }

    #[test]
    fn wildcard_hosts_map_to_loopback() {
        assert_eq!(normalize_connect_host("0.0.0.0"), "127.0.0.1");
        assert_eq!(normalize_connect_host("::"), "::1");
        assert_eq!(format_host_port("::1", 8080), "[::1]:8080");
    }

    #[test]
    fn parse_v1_status_models_deduplicates_synthetic_aliases_and_falls_back() {
        let with_clones = serde_json::json!({
            "model": "swift-qwen4",
            "models": [
                { "id": "swift-qwen4", "created": 100, "context_length": 131072, "status": { "value": "loaded" }, "asleep": false, "running": 1 },
                { "id": "claude-3-5-sonnet-20241022", "created": 100, "context_length": 131072, "status": { "value": "loaded" } },
                { "id": "default", "created": 100, "context_length": 131072, "status": { "value": "loaded" } },
                { "id": "muse-glimmer", "created": 200, "meta": { "n_ctx": 262144 }, "status": { "value": "unloaded" } }
            ]
        });
        let parsed = parse_v1_status_models(&with_clones);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].id, "swift-qwen4");
        assert_eq!(parsed[0].status, "loaded");
        assert_eq!(parsed[0].context_length, Some(131072));
        assert_eq!(parsed[0].running, Some(1));
        assert_eq!(parsed[1].id, "muse-glimmer");
        assert_eq!(parsed[1].context_length, Some(262144));

        let fallback = serde_json::json!({
            "model": "muse-glimmer",
            "loaded": true,
            "loading": false,
            "asleep": false,
            "cache_max_tokens": 262144,
            "concurrency": { "running": 0 }
        });
        let fb = parse_v1_status_models(&fallback);
        assert_eq!(fb.len(), 1);
        assert_eq!(fb[0].id, "muse-glimmer");
        assert_eq!(fb[0].status, "loaded");

        let with_tel = serde_json::json!({
            "uptime_s": 120,
            "concurrency": { "running": 2, "queued": 1 },
            "last_timings": { "at": 1797976754, "prompt_n": 256, "prompt_per_second": 2400.5, "predicted_n": 64, "predicted_per_second": 48.2, "cache_n": 128 },
            "machine": {
                "gpu": { "name": "RTX 5090", "used_mib": 19500, "total_mib": 32607, "util_pct": 88.5, "temp_c": 61, "power_w": 420 },
                "ram": { "used_gib": 14.2, "total_gib": 64.0 }
            }
        });
        let tel = parse_v1_telemetry(&with_tel).expect("telemetría presente");
        assert_eq!(tel.uptime_s, Some(120));
        assert_eq!(tel.gpu.as_ref().and_then(|g| g.used_mib), Some(19500));
        assert_eq!(tel.ram.as_ref().and_then(|r| r.total_gib), Some(64.0));
        assert_eq!(tel.concurrency.as_ref().and_then(|c| c.queued), Some(1));
        assert_eq!(
            tel.last_timings
                .as_ref()
                .and_then(|t| t.predicted_per_second),
            Some(48.2)
        );
        assert_eq!(tel.last_timings.as_ref().and_then(|t| t.cache_n), Some(128));
    }

    #[test]
    fn parse_metrics_telemetry_reads_all_gpu_fields_and_live_rates() {
        let payload = serde_json::json!({
            "live": {
                "state": "generating",
                "tok_s": 54.3,
                "prefill_tok_s_mean": 1820.5,
                "queued": 1,
                "slots": { "active": 2, "total": 4 }
            },
            "hardware_static": {
                "driver": "580.12",
                "cuda": "13.1",
                "gpus": [
                    { "index": 0, "name": "NVIDIA GeForce RTX 5090", "bus": "0000:01:00.0" },
                    { "index": 1, "name": "NVIDIA GeForce RTX 5090", "bus": "0000:02:00.0" }
                ]
            },
            "hardware": {
                "cpu": 34.5,
                "disk_read_mb": 128.4,
                "ram_used": 17_179_869_184_u64,
                "ram_total": 68_719_476_736_u64,
                "ram_parts": { "experts": 4_294_967_296_u64, "page_cache": 2_147_483_648_u64 },
                "gpus": [
                    {
                        "index": 0,
                        "util": 96.0,
                        "mem_used": 21_474_836_480_u64,
                        "mem_total": 34_359_738_368_u64,
                        "mem_used_peak": 25_769_803_776_u64,
                        "temp": 68.0,
                        "power": 465.2,
                        "power_limit": 575.0,
                        "pcie_gen": 5,
                        "pcie_gen_max": 5,
                        "pcie_width": 16,
                        "pcie_rx_mb": 1240.5,
                        "pcie_tx_mb": 420.1,
                        "sm_clock": 2820,
                        "mem_clock": 14001,
                        "throttle": "power cap",
                        "expert_slots": 512,
                        "h2d_gbps": 48.7,
                        "vram_parts": {
                            "experts": 10_737_418_240_u64,
                            "kv": 4_294_967_296_u64,
                            "other": 6_442_450_944_u64
                        }
                    }
                ]
            }
        });
        let tel = parse_metrics_telemetry(&payload).expect("metrics válidos");
        assert_eq!(tel.gpus.len(), 1);
        let g = &tel.gpus[0];
        assert_eq!(g.name.as_deref(), Some("NVIDIA GeForce RTX 5090"));
        assert_eq!(g.bus.as_deref(), Some("0000:01:00.0"));
        assert_eq!(g.used_mib, Some(20480));
        assert_eq!(g.peak_mib, Some(24576));
        assert_eq!(g.power_limit_w, Some(575.0));
        assert_eq!(g.pcie_gen, Some(5));
        assert_eq!(g.sm_clock_mhz, Some(2820));
        assert_eq!(g.throttle.as_deref(), Some("power cap"));
        assert_eq!(g.vram_experts_mib, Some(10240));
        assert_eq!(tel.cpu_pct, Some(34.5));
        assert_eq!(tel.live_tok_s, Some(54.3));
        assert_eq!(tel.cuda.as_deref(), Some("13.1"));
    }
}
