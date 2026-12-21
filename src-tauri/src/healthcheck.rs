use std::time::Duration;

use serde_json::Value;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use crate::models::{HealthStatus, ServerStatus};

const DEFAULT_TIMEOUT: Duration = Duration::from_millis(1500);
const MAX_RESPONSE_BYTES: usize = 64 * 1024;

/// Consulta `GET /health` del servidor Basalt sin depender de OpenSSL/TLS externo.
pub async fn check_health(host: &str, port: u16, timeout: Option<Duration>) -> HealthStatus {
    let connect_host = normalize_connect_host(host);
    let addr = format_socket_addr(&connect_host, port);
    let host_header = format_host_header(&connect_host, port);
    let dur = timeout.unwrap_or(DEFAULT_TIMEOUT);

    let result = tokio::time::timeout(dur, fetch_health_http(&addr, &host_header)).await;
    match result {
        Ok(Ok((http_status, body))) => parse_health_response(http_status, &body),
        Ok(Err(err)) => unreachable_status(err),
        Err(_) => unreachable_status("tiempo de espera agotado al consultar /health".to_string()),
    }
}

fn normalize_connect_host(host: &str) -> String {
    let trimmed = host.trim().trim_matches(|c| c == '[' || c == ']');
    match trimmed {
        "" | "0.0.0.0" => "127.0.0.1".to_string(),
        "::" => "::1".to_string(),
        other => other.to_string(),
    }
}

fn format_socket_addr(host: &str, port: u16) -> String {
    if host.contains(':') {
        format!("[{host}]:{port}")
    } else {
        format!("{host}:{port}")
    }
}

fn format_host_header(host: &str, port: u16) -> String {
    if host.contains(':') {
        format!("[{host}]:{port}")
    } else {
        format!("{host}:{port}")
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

    let raw = String::from_utf8_lossy(&buf);
    split_http_response(&raw)
}

fn split_http_response(raw: &str) -> Result<(u16, String), String> {
    let (head, body_raw) = raw
        .split_once("\r\n\r\n")
        .or_else(|| raw.split_once("\n\n"))
        .ok_or_else(|| "respuesta HTTP incompleta".to_string())?;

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
        decode_chunked_body(body_raw)
    } else {
        body_raw.to_string()
    };

    Ok((http_status, body))
}

fn decode_chunked_body(input: &str) -> String {
    let mut out = String::new();
    let mut rest = input;
    while let Some((size_line, after_size)) = rest.split_once("\r\n") {
        let hex_size = size_line.split(';').next().unwrap_or("").trim();
        let Ok(size) = usize::from_str_radix(hex_size, 16) else {
            break;
        };
        if size == 0 {
            break;
        }
        if after_size.len() < size {
            out.push_str(after_size);
            break;
        }
        out.push_str(&after_size[..size]);
        rest = after_size[size..]
            .strip_prefix("\r\n")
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
    fn wildcard_hosts_map_to_loopback() {
        assert_eq!(normalize_connect_host("0.0.0.0"), "127.0.0.1");
        assert_eq!(normalize_connect_host("::"), "::1");
        assert_eq!(format_socket_addr("::1", 8080), "[::1]:8080");
    }
}
