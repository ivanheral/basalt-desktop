use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;

use crate::platform::{format_host_port, normalize_connect_host, APP_USER_AGENT};

pub const EVENT_CHAT: &str = "basalt://chat-event";
const MAX_SSE_BUFFER_BYTES: usize = 4 * 1024 * 1024;

/// Mensaje de conversación enviado al endpoint OpenAI-compatible de Basalt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessageInput {
    pub role: String,
    pub content: String,
    #[serde(default)]
    pub images: Vec<String>,
}

/// Petición de chat en streaming desde el frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamRequest {
    pub request_id: String,
    pub host: String,
    pub port: u16,
    #[serde(default)]
    pub api_key: Option<String>,
    pub model: String,
    pub messages: Vec<ChatMessageInput>,
    #[serde(default)]
    pub temperature: Option<f64>,
    #[serde(default)]
    pub top_p: Option<f64>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub reasoning_effort: Option<String>,
}

/// Métricas de rendimiento (prefill / TTFT, decode tok/s y tokens).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMetrics {
    pub prefill_ms: Option<f64>,
    pub decode_ms: Option<f64>,
    pub total_ms: f64,
    pub prompt_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
    pub cached_tokens: Option<u64>,
    pub prefill_tok_per_sec: Option<f64>,
    pub decode_tok_per_sec: Option<f64>,
    pub estimated_tokens: u64,
    pub from_server_timings: bool,
    pub finish_reason: Option<String>,
}

/// Evento incremental emitido por streaming hacia la interfaz.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamEvent {
    pub request_id: String,
    /// `started`, `delta`, `done`, `cancelled` o `error`.
    pub kind: String,
    pub content_delta: Option<String>,
    pub reasoning_delta: Option<String>,
    pub metrics: ChatMetrics,
    pub error: Option<String>,
}

/// Datos extraídos de una línea `data: ...` SSE de `/v1/chat/completions`.
#[derive(Debug, Default, PartialEq)]
pub struct SseParsedChunk {
    pub is_done: bool,
    pub content_delta: Option<String>,
    pub reasoning_delta: Option<String>,
    pub finish_reason: Option<String>,
    pub prompt_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
    pub cached_tokens: Option<u64>,
    pub prompt_ms: Option<f64>,
    pub prompt_per_second: Option<f64>,
    pub predicted_ms: Option<f64>,
    pub predicted_per_second: Option<f64>,
}

/// Gestor compartido de peticiones de chat en streaming con cancelación inmediata.
#[derive(Clone)]
pub struct ChatManager {
    client: Client,
    active: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
}

impl Default for ChatManager {
    fn default() -> Self {
        Self::new()
    }
}

impl ChatManager {
    pub fn new() -> Self {
        let client = Client::builder()
            .user_agent(APP_USER_AGENT)
            .connect_timeout(Duration::from_secs(15))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
            active: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn cancel(&self, request_id: &str) -> bool {
        let guard = self.active.lock().await;
        if let Some(flag) = guard.get(request_id) {
            flag.store(true, Ordering::SeqCst);
            true
        } else {
            false
        }
    }

    pub async fn stream_chat(
        &self,
        app: AppHandle,
        req: ChatStreamRequest,
    ) -> Result<ChatMetrics, String> {
        let request_id = req.request_id.trim().to_string();
        if request_id.is_empty() {
            return Err("request_id vacío".to_string());
        }
        if req.messages.is_empty() {
            return Err("no hay mensajes para enviar".to_string());
        }

        let cancel_flag = Arc::new(AtomicBool::new(false));
        {
            let mut guard = self.active.lock().await;
            if guard.contains_key(&request_id) {
                return Err("ya existe una petición activa con ese identificador".to_string());
            }
            guard.insert(request_id.clone(), Arc::clone(&cancel_flag));
        }

        let result = run_chat_stream(&self.client, &app, &request_id, &req, &cancel_flag).await;
        self.active.lock().await.remove(&request_id);
        result
    }
}

fn build_chat_url(host: &str, port: u16) -> String {
    let normalized = normalize_connect_host(host);
    format!(
        "http://{}/v1/chat/completions",
        format_host_port(&normalized, port)
    )
}

fn build_request_body(req: &ChatStreamRequest) -> Value {
    let messages: Vec<Value> = req
        .messages
        .iter()
        .map(|m| {
            let valid_images: Vec<&String> = m
                .images
                .iter()
                .filter(|u| u.starts_with("data:image/"))
                .collect();
            if valid_images.is_empty() {
                json!({ "role": m.role, "content": m.content })
            } else {
                let mut parts = Vec::with_capacity(valid_images.len() + 1);
                if !m.content.is_empty() {
                    parts.push(json!({ "type": "text", "text": m.content }));
                }
                for url in valid_images {
                    parts.push(json!({
                        "type": "image_url",
                        "image_url": { "url": url }
                    }));
                }
                json!({ "role": m.role, "content": parts })
            }
        })
        .collect();

    let mut body = serde_json::Map::new();
    body.insert("model".into(), json!(req.model));
    body.insert("messages".into(), Value::Array(messages));
    body.insert("stream".into(), json!(true));
    body.insert("stream_options".into(), json!({ "include_usage": true }));

    if let Some(temp) = req.temperature {
        body.insert("temperature".into(), json!(temp));
    }
    if let Some(top_p) = req.top_p {
        body.insert("top_p".into(), json!(top_p));
    }
    if let Some(max_tokens) = req.max_tokens.filter(|v| *v > 0) {
        body.insert("max_tokens".into(), json!(max_tokens));
    }
    if let Some(effort) = req
        .reasoning_effort
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        body.insert("reasoning_effort".into(), json!(effort));
    }

    Value::Object(body)
}

async fn run_chat_stream(
    client: &Client,
    app: &AppHandle,
    request_id: &str,
    req: &ChatStreamRequest,
    cancel_flag: &AtomicBool,
) -> Result<ChatMetrics, String> {
    let url = build_chat_url(&req.host, req.port);
    let body = build_request_body(req);
    let started_at = Instant::now();
    let mut metrics = ChatMetrics::default();

    emit_event(app, request_id, "started", None, None, &metrics, None);

    let mut http_req = client
        .post(&url)
        .header(CONTENT_TYPE, "application/json")
        .header("Accept", "text/event-stream")
        .json(&body);

    if let Some(key) = req
        .api_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        http_req = http_req.header(AUTHORIZATION, format!("Bearer {key}"));
    }

    let response = match http_req.send().await {
        Ok(r) => r,
        Err(e) => {
            metrics.total_ms = started_at.elapsed().as_secs_f64() * 1000.0;
            let msg = format!("No se pudo conectar con Basalt ({url}): {e}");
            emit_event(
                app,
                request_id,
                "error",
                None,
                None,
                &metrics,
                Some(msg.clone()),
            );
            return Err(msg);
        }
    };

    if !response.status().is_success() {
        let status = response.status();
        let raw_err = response.text().await.unwrap_or_default();
        let detail = extract_error_message(&raw_err)
            .unwrap_or_else(|| raw_err.trim().chars().take(240).collect());
        metrics.total_ms = started_at.elapsed().as_secs_f64() * 1000.0;
        let msg = if detail.is_empty() {
            format!("El servidor respondió HTTP {status}")
        } else {
            format!("HTTP {status}: {detail}")
        };
        emit_event(
            app,
            request_id,
            "error",
            None,
            None,
            &metrics,
            Some(msg.clone()),
        );
        return Err(msg);
    }

    let mut first_token_at: Option<Instant> = None;
    let mut last_emit = Instant::now();
    let mut byte_buf: Vec<u8> = Vec::with_capacity(4096);
    let mut stream = response.bytes_stream();
    let mut server_saw_done = false;

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            finalize_metrics(&mut metrics, started_at, first_token_at);
            emit_event(app, request_id, "cancelled", None, None, &metrics, None);
            return Ok(metrics);
        }

        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                finalize_metrics(&mut metrics, started_at, first_token_at);
                let msg = format!("Conexión SSE interrumpida: {e}");
                emit_event(
                    app,
                    request_id,
                    "error",
                    None,
                    None,
                    &metrics,
                    Some(msg.clone()),
                );
                return Err(msg);
            }
        };

        byte_buf.extend_from_slice(&chunk);
        if byte_buf.len() > MAX_SSE_BUFFER_BYTES {
            finalize_metrics(&mut metrics, started_at, first_token_at);
            let msg = "respuesta SSE demasiado grande sin delimitador de línea".to_string();
            emit_event(
                app,
                request_id,
                "error",
                None,
                None,
                &metrics,
                Some(msg.clone()),
            );
            return Err(msg);
        }

        while let Some(nl_pos) = byte_buf.iter().position(|b| *b == b'\n') {
            let line_bytes: Vec<u8> = byte_buf.drain(..=nl_pos).collect();
            let line = String::from_utf8_lossy(&line_bytes);
            let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
            if let Some(parsed) = parse_sse_line(trimmed) {
                if parsed.is_done {
                    server_saw_done = true;
                    break;
                }
                let has_text = parsed
                    .content_delta
                    .as_deref()
                    .is_some_and(|s| !s.is_empty())
                    || parsed
                        .reasoning_delta
                        .as_deref()
                        .is_some_and(|s| !s.is_empty());

                if has_text {
                    if first_token_at.is_none() {
                        let now = Instant::now();
                        first_token_at = Some(now);
                        metrics.prefill_ms =
                            Some(now.duration_since(started_at).as_secs_f64() * 1000.0);
                    }
                    metrics.estimated_tokens = metrics.estimated_tokens.saturating_add(1);
                }

                apply_parsed_stats(&mut metrics, &parsed);
                update_derived_rates(&mut metrics, started_at, first_token_at);

                if has_text
                    || parsed.finish_reason.is_some()
                    || last_emit.elapsed() >= Duration::from_millis(80)
                {
                    emit_event(
                        app,
                        request_id,
                        "delta",
                        parsed.content_delta,
                        parsed.reasoning_delta,
                        &metrics,
                        None,
                    );
                    last_emit = Instant::now();
                }
            }
        }

        if server_saw_done {
            break;
        }
    }

    // Procesar última línea residual sin salto de línea final.
    if !server_saw_done && !byte_buf.is_empty() {
        let line = String::from_utf8_lossy(&byte_buf);
        if let Some(parsed) = parse_sse_line(line.trim()) {
            if !parsed.is_done {
                apply_parsed_stats(&mut metrics, &parsed);
                if parsed
                    .content_delta
                    .as_deref()
                    .is_some_and(|s| !s.is_empty())
                    || parsed
                        .reasoning_delta
                        .as_deref()
                        .is_some_and(|s| !s.is_empty())
                {
                    if first_token_at.is_none() {
                        first_token_at = Some(Instant::now());
                    }
                    metrics.estimated_tokens = metrics.estimated_tokens.saturating_add(1);
                    emit_event(
                        app,
                        request_id,
                        "delta",
                        parsed.content_delta,
                        parsed.reasoning_delta,
                        &metrics,
                        None,
                    );
                }
            }
        }
    }

    finalize_metrics(&mut metrics, started_at, first_token_at);
    emit_event(app, request_id, "done", None, None, &metrics, None);
    Ok(metrics)
}

fn emit_event(
    app: &AppHandle,
    request_id: &str,
    kind: &str,
    content_delta: Option<String>,
    reasoning_delta: Option<String>,
    metrics: &ChatMetrics,
    error: Option<String>,
) {
    let payload = ChatStreamEvent {
        request_id: request_id.to_string(),
        kind: kind.to_string(),
        content_delta,
        reasoning_delta,
        metrics: metrics.clone(),
        error,
    };
    let _ = app.emit(EVENT_CHAT, &payload);
}

fn apply_parsed_stats(metrics: &mut ChatMetrics, parsed: &SseParsedChunk) {
    if let Some(ref reason) = parsed.finish_reason {
        metrics.finish_reason = Some(reason.clone());
    }
    if parsed.prompt_tokens.is_some() {
        metrics.prompt_tokens = parsed.prompt_tokens;
    }
    if parsed.completion_tokens.is_some() {
        metrics.completion_tokens = parsed.completion_tokens;
    }
    if parsed.cached_tokens.is_some() {
        metrics.cached_tokens = parsed.cached_tokens;
    }
    if let Some(pm) = parsed.prompt_ms {
        metrics.prefill_ms = Some(pm);
        metrics.from_server_timings = true;
    }
    if let Some(pps) = parsed.prompt_per_second {
        metrics.prefill_tok_per_sec = Some(pps);
        metrics.from_server_timings = true;
    }
    if let Some(dm) = parsed.predicted_ms {
        metrics.decode_ms = Some(dm);
        metrics.from_server_timings = true;
    }
    if let Some(dps) = parsed.predicted_per_second {
        metrics.decode_tok_per_sec = Some(dps);
        metrics.from_server_timings = true;
    }
}

fn update_derived_rates(
    metrics: &mut ChatMetrics,
    started_at: Instant,
    first_token_at: Option<Instant>,
) {
    let now = Instant::now();
    metrics.total_ms = now.duration_since(started_at).as_secs_f64() * 1000.0;

    if let Some(ft) = first_token_at {
        let client_prefill_ms = ft.duration_since(started_at).as_secs_f64() * 1000.0;
        let client_decode_ms = now.duration_since(ft).as_secs_f64() * 1000.0;

        if !metrics.from_server_timings {
            metrics.prefill_ms = Some(client_prefill_ms);
            metrics.decode_ms = Some(client_decode_ms);
        }

        if metrics.prefill_tok_per_sec.is_none() {
            if let (Some(pt), Some(pm)) = (metrics.prompt_tokens, metrics.prefill_ms) {
                if pt > 0 && pm > 0.0 {
                    metrics.prefill_tok_per_sec = Some((pt as f64) / (pm / 1000.0));
                }
            }
        }

        if !metrics.from_server_timings || metrics.decode_tok_per_sec.is_none() {
            let tok_count = metrics
                .completion_tokens
                .filter(|v| *v > 0)
                .unwrap_or(metrics.estimated_tokens);
            let decode_ms = metrics.decode_ms.unwrap_or(client_decode_ms);
            if tok_count > 0 && decode_ms > 5.0 {
                metrics.decode_tok_per_sec = Some((tok_count as f64) / (decode_ms / 1000.0));
            }
        }
    }
}

fn finalize_metrics(
    metrics: &mut ChatMetrics,
    started_at: Instant,
    first_token_at: Option<Instant>,
) {
    update_derived_rates(metrics, started_at, first_token_at);
}

fn extract_error_message(raw: &str) -> Option<String> {
    let val: Value = serde_json::from_str(raw.trim()).ok()?;
    val.get("error")
        .and_then(|e| e.get("message").or(Some(e)))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
        .or_else(|| {
            val.get("detail")
                .and_then(Value::as_str)
                .map(ToOwned::to_owned)
        })
}

/// Parsea una línea SSE (`data: ...`) devolviendo texto, reasoning, usage y timings.
pub fn parse_sse_line(line: &str) -> Option<SseParsedChunk> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with(':') {
        return None;
    }
    let payload = trimmed.strip_prefix("data:").map(str::trim)?;
    if payload == "[DONE]" {
        return Some(SseParsedChunk {
            is_done: true,
            ..Default::default()
        });
    }

    let val: Value = serde_json::from_str(payload).ok()?;
    let mut chunk = SseParsedChunk::default();

    if let Some(choice) = val
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|a| a.first())
    {
        if let Some(delta) = choice.get("delta") {
            chunk.content_delta = delta
                .get("content")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned);
            chunk.reasoning_delta = delta
                .get("reasoning_content")
                .or_else(|| delta.get("reasoning"))
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned);
        }
        chunk.finish_reason = choice
            .get("finish_reason")
            .and_then(Value::as_str)
            .map(ToOwned::to_owned);
    }

    if let Some(usage) = val.get("usage") {
        chunk.prompt_tokens = usage.get("prompt_tokens").and_then(Value::as_u64);
        chunk.completion_tokens = usage.get("completion_tokens").and_then(Value::as_u64);
        chunk.cached_tokens = usage
            .get("prompt_tokens_details")
            .and_then(|d| d.get("cached_tokens"))
            .and_then(Value::as_u64)
            .or_else(|| usage.get("cached_tokens").and_then(Value::as_u64));
    }

    if let Some(timings) = val.get("timings") {
        if let Some(pn) = timings.get("prompt_n").and_then(Value::as_u64) {
            chunk.prompt_tokens = Some(pn);
        }
        if let Some(cn) = timings.get("cache_n").and_then(Value::as_u64) {
            chunk.cached_tokens = Some(cn);
        }
        if let Some(dn) = timings.get("predicted_n").and_then(Value::as_u64) {
            chunk.completion_tokens = Some(dn);
        }
        chunk.prompt_ms = timings.get("prompt_ms").and_then(Value::as_f64);
        chunk.prompt_per_second = timings.get("prompt_per_second").and_then(Value::as_f64);
        chunk.predicted_ms = timings.get("predicted_ms").and_then(Value::as_f64);
        chunk.predicted_per_second = timings.get("predicted_per_second").and_then(Value::as_f64);
    }

    Some(chunk)
}

#[cfg(test)]
#[path = "chat_manager_tests.rs"]
mod tests;
