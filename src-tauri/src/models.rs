use serde_json::Value;

use crate::ai::finish_trace;
use crate::trace::{Trace, TraceAttempt, TraceOutcome, TraceRequest};

pub fn models_url(preset: &str, base_url: &str) -> String {
    match preset {
        "opencode" => "https://opencode.ai/inference/v1/models".to_string(),
        "opencode-go" => "https://opencode.ai/inference/go/v1/models".to_string(),
        "google" => "https://generativelanguage.googleapis.com/v1beta/models".to_string(),
        "anthropic" => "https://api.anthropic.com/v1/models?limit=100".to_string(),
        _ => {
            let Ok(mut url) = reqwest::Url::parse(base_url) else {
                return format!("{}/models", base_url.trim_end_matches('/'));
            };
            if let Ok(mut segments) = url.path_segments_mut() {
                segments.pop_if_empty().push("models");
            }
            url.to_string()
        }
    }
}

pub fn status_code(status: u16) -> &'static str {
    match status {
        400 | 422 => "http_400",
        401 | 403 => "http_401",
        402 => "model_unavailable",
        300..=399 => "redirect",
        404 => "http_404",
        429 => "http_429",
        _ => "http_5xx",
    }
}

pub fn parse_models(body: &str) -> Result<Vec<String>, String> {
    let v: Value = serde_json::from_str(body).map_err(|_| "parse".to_string())?;
    let mut ids: Vec<String> = Vec::new();
    let mut found = false;
    if let Some(arr) = v.get("data").and_then(|d| d.as_array()) {
        found = true;
        for item in arr {
            if let Some(id) = item.get("id").and_then(|i| i.as_str()) {
                ids.push(id.to_string());
            } else if let Some(s) = item.as_str() {
                ids.push(s.to_string());
            }
        }
    } else if let Some(arr) = v.get("models").and_then(|d| d.as_array()) {
        found = true;
        for item in arr {
            if let Some(name) = item.get("name").and_then(|n| n.as_str()) {
                ids.push(name.strip_prefix("models/").unwrap_or(name).to_string());
            }
        }
    }
    if !found {
        return Err("parse".to_string());
    }
    ids.sort();
    ids.dedup();
    Ok(ids)
}

pub async fn list_models(
    client: &reqwest::Client,
    preset: &str,
    base_url: &str,
    key: &str,
    trace: Option<&Trace>,
) -> Result<Vec<String>, String> {
    let url = models_url(preset, base_url);
    if !url.starts_with("http") {
        return Err("config".to_string());
    }
    let headers: Vec<(&'static str, String)> = match preset {
        "google" => vec![("x-goog-api-key", key.to_string())],
        "anthropic" => vec![
            ("x-api-key", key.to_string()),
            ("anthropic-version", "2023-06-01".to_string()),
        ],
        _ if key.is_empty() => Vec::new(),
        _ => vec![("authorization", format!("Bearer {key}"))],
    };
    let trace = trace.filter(|trace| trace.is_enabled());
    let traced: Option<(&Trace, TraceAttempt)> = trace.and_then(|trace| {
        trace
            .begin(TraceRequest {
                kind: "models",
                preset: preset.to_string(),
                model: String::new(),
                api: "models".to_string(),
                method: "GET",
                url: url.clone(),
                headers: headers
                    .iter()
                    .map(|(name, value)| ((*name).to_string(), value.clone()))
                    .collect(),
                body: None,
                secret: Some(key.to_string()),
            })
            .map(|attempt| (trace, attempt))
    });
    let mut req = client.get(&url);
    for (name, value) in &headers {
        req = req.header(*name, value.as_str());
    }
    let resp = match req.send().await {
        Ok(resp) => resp,
        Err(_) => {
            finish_trace(
                traced,
                TraceOutcome {
                    status: None,
                    response_body: None,
                    error: Some("network".to_string()),
                    truncated: false,
                },
            );
            return Err("network".to_string());
        }
    };
    let status = resp.status();
    if !status.is_success() {
        let code = status_code(status.as_u16());
        if traced.is_some() {
            let body = resp.text().await.unwrap_or_default();
            finish_trace(
                traced,
                TraceOutcome {
                    status: Some(status.as_u16()),
                    response_body: Some(body),
                    error: Some(code.to_string()),
                    truncated: false,
                },
            );
        }
        return Err(code.to_string());
    }
    let body = match resp.text().await {
        Ok(body) => body,
        Err(_) => {
            finish_trace(
                traced,
                TraceOutcome {
                    status: Some(status.as_u16()),
                    response_body: None,
                    error: Some("network".to_string()),
                    truncated: false,
                },
            );
            return Err("network".to_string());
        }
    };
    match parse_models(&body) {
        Ok(models) => {
            finish_trace(
                traced,
                TraceOutcome {
                    status: Some(status.as_u16()),
                    response_body: Some(body),
                    error: None,
                    truncated: false,
                },
            );
            Ok(models)
        }
        Err(code) => {
            finish_trace(
                traced,
                TraceOutcome {
                    status: Some(status.as_u16()),
                    response_body: Some(body),
                    error: Some(code.clone()),
                    truncated: false,
                },
            );
            Err(code)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_per_preset() {
        assert_eq!(
            models_url("opencode", "https://x/openai/v1"),
            "https://opencode.ai/inference/v1/models"
        );
        assert_eq!(
            models_url("openai", "https://api.openai.com/v1"),
            "https://api.openai.com/v1/models"
        );
        assert_eq!(
            models_url("google", "https://generativelanguage.googleapis.com/v1beta/openai"),
            "https://generativelanguage.googleapis.com/v1beta/models"
        );
        assert_eq!(
            models_url("anthropic", "https://api.anthropic.com/v1"),
            "https://api.anthropic.com/v1/models?limit=100"
        );
        assert_eq!(models_url("custom", "http://localhost:8000/v1/"), "http://localhost:8000/v1/models");
        assert_eq!(
            models_url("custom", "http://127.0.0.1:11434/v1"),
            "http://127.0.0.1:11434/v1/models"
        );
        assert_eq!(
            models_url("custom", "http://127.0.0.1:1234/v1"),
            "http://127.0.0.1:1234/v1/models"
        );
    }

    #[test]
    fn parses_openai_shape_sorted_and_deduped() {
        let body = r#"{"object":"list","data":[{"id":"gpt-4o"},{"id":"gpt-4o-mini"},{"id":"gpt-4o"}]}"#;
        assert_eq!(parse_models(body).unwrap(), vec!["gpt-4o", "gpt-4o-mini"]);
    }

    #[test]
    fn parses_google_shape_and_strips_prefix() {
        let body = r#"{"models":[{"name":"models/gemini-2.5-flash"},{"name":"models/gemini-2.5-pro"}]}"#;
        assert_eq!(parse_models(body).unwrap(), vec!["gemini-2.5-flash", "gemini-2.5-pro"]);
    }

    #[test]
    fn parses_string_array() {
        let body = r#"{"data":["claude-sonnet-4-5"]}"#;
        assert_eq!(parse_models(body).unwrap(), vec!["claude-sonnet-4-5"]);
    }

    #[test]
    fn unknown_shape_is_parse_error() {
        assert_eq!(parse_models(r#"{"ok":true}"#).unwrap_err(), "parse");
        assert_eq!(parse_models("not json").unwrap_err(), "parse");
    }

    #[test]
    fn empty_list_is_ok() {
        assert_eq!(parse_models(r#"{"data":[]}"#).unwrap(), Vec::<String>::new());
    }

    #[test]
    fn model_list_status_maps_400_and_402() {
        assert_eq!(status_code(400), "http_400");
        assert_eq!(status_code(402), "model_unavailable");
        assert_eq!(status_code(429), "http_429");
        assert_eq!(status_code(302), "redirect");
    }

    #[test]
    fn custom_query_base_keeps_the_query() {
        assert_eq!(
            models_url("custom", "https://proxy.example/v1?key=1"),
            "https://proxy.example/v1/models?key=1"
        );
    }

    fn mock_models_server(
        status: u16,
        body: &str,
    ) -> (String, std::sync::Arc<std::sync::Mutex<String>>) {
        use std::io::{BufRead, BufReader, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let body = body.to_string();
        let captured = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
        let seen = captured.clone();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request = String::new();
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                    request.push_str(&line);
                    break;
                }
                request.push_str(&line);
            }
            *seen.lock().unwrap() = request;
            let reason = if status == 200 { "OK" } else { "Error" };
            let head = format!(
                "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            stream.write_all(head.as_bytes()).unwrap();
            stream.write_all(body.as_bytes()).unwrap();
            stream.flush().unwrap();
        });
        (format!("http://{addr}/v1"), captured)
    }

    fn run_list_models(base_url: &str) -> Result<Vec<String>, String> {
        run_list_models_trace(base_url, "custom", "", None)
    }

    fn run_list_models_trace(
        base_url: &str,
        preset: &str,
        key: &str,
        trace: Option<&crate::trace::Trace>,
    ) -> Result<Vec<String>, String> {
        tauri::async_runtime::block_on(async {
            let client = reqwest::Client::builder().no_proxy().build().unwrap();
            list_models(&client, preset, base_url, key, trace).await
        })
    }

    #[test]
    fn local_models_list_succeeds_without_key() {
        let (base, captured) = mock_models_server(
            200,
            r#"{"object":"list","data":[{"id":"qwen2.5vl"},{"id":"llava"}]}"#,
        );
        assert_eq!(run_list_models(&base).unwrap(), vec!["llava", "qwen2.5vl"]);
        let request = captured.lock().unwrap().clone();
        assert!(request.starts_with("GET /v1/models"), "{request}");
        assert!(!request.to_ascii_lowercase().contains("authorization:"), "{request}");
    }

    #[test]
    fn local_models_list_maps_404() {
        let (base, captured) = mock_models_server(404, r#"{"error":"not found"}"#);
        assert_eq!(run_list_models(&base).unwrap_err(), "http_404");
        let request = captured.lock().unwrap().clone();
        assert!(request.starts_with("GET /v1/models"), "{request}");
    }

    #[test]
    fn list_models_success_is_traced_and_redacts_key_and_query() {
        let key = "SENTINEL-MODELS-KEY-1234567890";
        let response = r#"{"object":"list","data":[{"id":"qwen2.5vl"},{"id":"llava"}]}"#;
        let (base, captured) = mock_models_server(200, response);
        let base_with_query = format!("{base}?api-version=1");
        let trace = crate::trace::Trace::new();
        trace.set_options(true, false, 30);
        assert_eq!(
            run_list_models_trace(&base_with_query, "custom", key, Some(&trace)).unwrap(),
            vec!["llava", "qwen2.5vl"]
        );
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 1);
        let entry = &snap.entries[0];
        assert_eq!(entry.kind, "models");
        assert_eq!(entry.method, "GET");
        assert_eq!(entry.preset, "custom");
        assert_eq!(entry.model, "");
        assert_eq!(entry.api, "models");
        assert!(entry.url.ends_with("/v1/models"), "{}", entry.url);
        assert!(!entry.url.contains('?'), "{}", entry.url);
        assert_eq!(entry.status, Some(200));
        assert!(entry.error.is_none());
        assert_eq!(entry.response_body.as_deref(), Some(response));
        assert!(entry.request_body.is_none());
        assert!(!entry.request_truncated);
        assert!(!entry.response_truncated);
        let authorization = entry
            .request_headers
            .iter()
            .find(|h| h.name.eq_ignore_ascii_case("authorization"))
            .map(|h| h.value.as_str());
        assert_eq!(authorization, Some("<redacted>"));
        let serialized = serde_json::to_string(&snap).unwrap();
        assert!(!serialized.contains(key), "{serialized}");
        let request = captured.lock().unwrap().clone();
        assert!(request.starts_with("GET /v1/models?api-version=1 "), "{request}");
        assert!(request.contains(&format!("Bearer {key}")), "{request}");
    }

    #[test]
    fn list_models_http_error_is_traced_with_body() {
        let body = r#"{"error":"not found"}"#;
        let (base, _captured) = mock_models_server(404, body);
        let trace = crate::trace::Trace::new();
        trace.set_options(true, false, 30);
        assert_eq!(
            run_list_models_trace(&base, "custom", "", Some(&trace)).unwrap_err(),
            "http_404"
        );
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 1);
        let entry = &snap.entries[0];
        assert_eq!(entry.kind, "models");
        assert_eq!(entry.method, "GET");
        assert_eq!(entry.status, Some(404));
        assert_eq!(entry.error.as_deref(), Some("http_404"));
        assert_eq!(entry.response_body.as_deref(), Some(body));
    }

    #[test]
    fn list_models_error_skips_body_read_when_trace_disabled() {
        use std::io::{BufRead, BufReader, Write};
        use std::sync::mpsc;
        use std::time::Duration;

        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let (headers_tx, headers_rx) = mpsc::channel::<()>();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                    break;
                }
            }
            let head = "HTTP/1.1 404 Error\r\nContent-Type: application/json\r\nContent-Length: 100\r\nConnection: close\r\n\r\n";
            stream.write_all(head.as_bytes()).unwrap();
            stream.flush().unwrap();
            let _ = headers_tx.send(());
            let _ = release_rx.recv_timeout(Duration::from_secs(5));
        });
        let base = format!("http://{addr}/v1");
        let (result_tx, result_rx) = mpsc::channel();
        std::thread::spawn(move || {
            let _ = result_tx.send(run_list_models(&base));
        });
        headers_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("server should send error headers");
        let result = result_rx.recv_timeout(Duration::from_millis(500));
        let _ = release_tx.send(());
        assert_eq!(
            result
                .expect("trace-off HTTP error should not wait for the error body")
                .unwrap_err(),
            "http_404"
        );
    }

    #[test]
    fn list_models_disabled_trace_makes_no_entries() {
        let (base, _captured) = mock_models_server(200, r#"{"data":[]}"#);
        let trace = crate::trace::Trace::new();
        assert!(run_list_models_trace(&base, "custom", "", Some(&trace))
            .unwrap()
            .is_empty());
        assert!(trace.snapshot().entries.is_empty());
    }
}
