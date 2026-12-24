use super::*;

#[test]
fn parse_sse_line_extracts_content_reasoning_and_done() {
    let reasoning = parse_sse_line(
        r#"data: {"choices":[{"delta":{"reasoning_content":"pensando..."},"finish_reason":null}]}"#,
    )
    .expect("reasoning válido");
    assert_eq!(reasoning.reasoning_delta.as_deref(), Some("pensando..."));
    assert!(reasoning.content_delta.is_none());

    let content = parse_sse_line(
        r#"data: {"choices":[{"delta":{"content":"Hola"},"finish_reason":"stop"}]}"#,
    )
    .expect("content válido");
    assert_eq!(content.content_delta.as_deref(), Some("Hola"));
    assert_eq!(content.finish_reason.as_deref(), Some("stop"));

    let done = parse_sse_line("data: [DONE]").expect("done válido");
    assert!(done.is_done);
    assert!(parse_sse_line(": keep-alive").is_none());
}

#[test]
fn parse_sse_line_extracts_usage_and_server_timings() {
    let raw = r#"data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":45,"prompt_tokens_details":{"cached_tokens":32}},"timings":{"prompt_n":88,"cache_n":32,"prompt_ms":110.5,"prompt_per_second":796.4,"predicted_n":45,"predicted_ms":500.0,"predicted_per_second":90.0}}"#;
    let parsed = parse_sse_line(raw).expect("usage/timings válido");
    assert_eq!(parsed.prompt_tokens, Some(88));
    assert_eq!(parsed.cached_tokens, Some(32));
    assert_eq!(parsed.completion_tokens, Some(45));
    assert_eq!(parsed.prompt_ms, Some(110.5));
    assert_eq!(parsed.prompt_per_second, Some(796.4));
    assert_eq!(parsed.predicted_ms, Some(500.0));
    assert_eq!(parsed.predicted_per_second, Some(90.0));
}

#[test]
fn build_chat_url_normalizes_wildcard_and_ipv6() {
    assert_eq!(
        build_chat_url("0.0.0.0", 8080),
        "http://127.0.0.1:8080/v1/chat/completions"
    );
    assert_eq!(
        build_chat_url("::", 9000),
        "http://[::1]:9000/v1/chat/completions"
    );
}

#[test]
fn build_request_body_includes_stream_options_and_optional_params() {
    let req = ChatStreamRequest {
        request_id: "r1".into(),
        host: "127.0.0.1".into(),
        port: 8080,
        api_key: None,
        model: "qwen4".into(),
        messages: vec![ChatMessageInput {
            role: "user".into(),
            content: "Hola".into(),
            images: Vec::new(),
            tool_calls: Vec::new(),
            tool_call_id: None,
            name: None,
        }],
        temperature: Some(0.6),
        top_p: None,
        max_tokens: Some(1024),
        reasoning_effort: Some("medium".into()),
        tools: None,
        tool_choice: None,
    };
    let body = build_request_body(&req);
    assert_eq!(body["stream"], true);
    assert_eq!(body["stream_options"]["include_usage"], true);
    assert_eq!(body["temperature"], 0.6);
    assert_eq!(body["max_tokens"], 1024);
    assert_eq!(body["reasoning_effort"], "medium");
    assert!(body.get("top_p").is_none());

    let vision_req = ChatStreamRequest {
        messages: vec![ChatMessageInput {
            role: "user".into(),
            content: "Describe esta imagen".into(),
            images: vec!["data:image/png;base64,iVBORw0KGgo=".into()],
            tool_calls: Vec::new(),
            tool_call_id: None,
            name: None,
        }],
        ..req
    };
    let vision_body = build_request_body(&vision_req);
    assert_eq!(vision_body["messages"][0]["content"][0]["type"], "text");
    assert_eq!(
        vision_body["messages"][0]["content"][1]["type"],
        "image_url"
    );
    assert_eq!(
        vision_body["messages"][0]["content"][1]["image_url"]["url"],
        "data:image/png;base64,iVBORw0KGgo="
    );
}

#[test]
fn parse_sse_line_extracts_tool_calls_deltas() {
    let start = parse_sse_line(
        r#"data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"read_file","arguments":""}}]},"finish_reason":null}]}"#,
    )
    .expect("tool start");
    assert_eq!(start.tool_call_deltas.len(), 1);
    assert_eq!(start.tool_call_deltas[0].id.as_deref(), Some("call_1"));
    assert_eq!(start.tool_call_deltas[0].name.as_deref(), Some("read_file"));

    let args = parse_sse_line(
        r#"data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\"path\":\"a.txt\"}"}}]},"finish_reason":"tool_calls"}]}"#,
    )
    .expect("tool args");
    assert_eq!(
        args.tool_call_deltas[0].arguments_delta.as_deref(),
        Some("{\"path\":\"a.txt\"}")
    );
    assert_eq!(args.finish_reason.as_deref(), Some("tool_calls"));
}

#[test]
fn merge_tool_call_deltas_accumulates_split_arguments() {
    let mut acc = Vec::new();
    merge_tool_call_deltas(
        &mut acc,
        &[ChatToolCallDelta {
            index: 0,
            id: Some("call_9".into()),
            name: Some("write_file".into()),
            arguments_delta: Some("{\"path\":".into()),
        }],
    );
    merge_tool_call_deltas(
        &mut acc,
        &[ChatToolCallDelta {
            index: 0,
            id: None,
            name: None,
            arguments_delta: Some("\"a.txt\"}".into()),
        }],
    );
    assert_eq!(acc.len(), 1);
    assert_eq!(acc[0].id, "call_9");
    assert_eq!(acc[0].name, "write_file");
    assert_eq!(acc[0].arguments, "{\"path\":\"a.txt\"}");
}

#[test]
fn sse_caps_tool_call_index_and_surfaces_mid_stream_error() {
    let huge_idx = parse_sse_line(
        r#"data: {"choices":[{"delta":{"tool_calls":[{"index":99999999,"id":"c1","function":{"name":"x","arguments":"{}"}}]}}]}"#,
    )
    .expect("chunk");
    assert!(huge_idx.tool_call_deltas.is_empty());

    let mut acc = Vec::new();
    merge_tool_call_deltas(
        &mut acc,
        &[ChatToolCallDelta {
            index: 10_000,
            id: Some("bad".into()),
            name: Some("boom".into()),
            arguments_delta: None,
        }],
    );
    assert!(acc.is_empty());

    let err_chunk =
        parse_sse_line(r#"data: {"error":{"message":"context length exceeded"}}"#).expect("err");
    assert_eq!(
        err_chunk.error_message.as_deref(),
        Some("context length exceeded")
    );
}
