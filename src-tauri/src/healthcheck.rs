use std::time::Duration;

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
        String::from_utf8_lossy(&decode_chunked_body_bytes(body_raw)).into_owned()
    } else {
        String::from_utf8_lossy(body_raw).into_owned()
    };

    Ok((http_status, body))
}

fn decode_chunked_body_bytes(input: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(input.len());
    let mut rest = input;
    while let Some(crlf_pos) = rest.windows(2).position(|w| w == b"\r\n") {
        let size_line = String::from_utf8_lossy(&rest[..crlf_pos]);
        let hex_size = size_line.split(';').next().unwrap_or("").trim();
        let Ok(size) = usize::from_str_radix(hex_size, 16) else {
            break;
        };
        if size == 0 {
            break;
        }
        let after_size = &rest[crlf_pos + 2..];
        if after_size.len() < size {
            out.extend_from_slice(after_size);
            break;
        }
        out.extend_from_slice(&after_size[..size]);
        rest = after_size[size..]
            .strip_prefix(b"\r\n")
            .unwrap_or(&after_size[size..]);
    }
    out
}

/// Convierte una respuesta HTTP de `/health` de Basalt en `HealthStatus`.
pub fn parse_health_response(http_status: u16, body: &str) -> HealthStatus {
    let json: Option<Value> = serde_json::from_str(body.trim()).ok();

    let Some(val) = json else {
        let mapped = if http_status == 200 {
            ServerStatus::Ready
        } else if http_status == 503 {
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
            message: Some(format!("HTTP {http_status}")),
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
    } else if http_status == 200 && (loaded == Some(true) || raw_status == Some("ok")) {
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
    let client = build_http_client(Some(timeout.unwrap_or(Duration::from_millis(2000))));
    let mut req = client.get(&url);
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

/// Extrae métricas en vivo (GPU, RAM, concurrencia, uptime) de `GET /v1/status`.
pub fn parse_v1_telemetry(val: &Value) -> Option<ServerTelemetry> {
    let uptime_s = val.get("uptime_s").and_then(Value::as_u64);
    let machine = val.get("machine");
    let gpu = machine.and_then(|m| m.get("gpu")).and_then(|g| {
        g.is_object().then(|| GpuTelemetry {
            name: g.get("name").and_then(Value::as_str).map(ToOwned::to_owned),
            used_mib: g.get("used_mib").and_then(Value::as_u64),
            total_mib: g.get("total_mib").and_then(Value::as_u64),
            util_pct: g.get("util_pct").and_then(Value::as_f64),
            temp_c: g.get("temp_c").and_then(Value::as_f64),
            power_w: g.get("power_w").and_then(Value::as_f64),
        })
    });
    let ram = machine.and_then(|m| m.get("ram")).and_then(|r| {
        r.is_object().then(|| RamTelemetry {
            used_gib: r.get("used_gib").and_then(Value::as_f64),
            total_gib: r.get("total_gib").and_then(Value::as_f64),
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
            ram,
            concurrency,
            last_timings,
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
    let client = build_http_client(Some(timeout.unwrap_or(Duration::from_secs(15))));
    let trimmed = model_id.trim();
    let payload = if trimmed.is_empty() {
        serde_json::json!({})
    } else {
        serde_json::json!({ "model": trimmed })
    };
    let mut req = client.post(&url).json(&payload);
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
}
