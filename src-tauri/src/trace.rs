use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::Value;

pub const DEFAULT_MAX_ENTRIES: usize = 30;
pub const MAX_BODY_BYTES: usize = 64 * 1024;
pub const MAX_SCREENSHOT_BODY_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_SCREENSHOT_ENTRIES: usize = 5;
pub const MAX_TOTAL_BYTES: usize = 8 * 1024 * 1024;

const MIN_MAX_ENTRIES: usize = 5;
const MAX_MAX_ENTRIES: usize = 100;
const MAX_HEADER_VALUE_BYTES: usize = 1024;
const MAX_URL_BYTES: usize = 4096;
const MAX_META_BYTES: usize = 1024;
const ENTRY_OVERHEAD_BYTES: usize = 256;
const REDACTED: &str = "<redacted>";
const IMAGE_OMITTED: &str = "<image omitted>";
const BEARER_REDACTED: &str = "Bearer <redacted>";
const MAX_ESCAPE_LAYERS: usize = 4;
const MAX_NESTED_JSON_DEPTH: usize = 4;

const ALLOWED_HEADERS: [&str; 8] = [
    "content-type",
    "accept",
    "anthropic-version",
    "user-agent",
    "authorization",
    "x-api-key",
    "x-goog-api-key",
    "x-opencode-session",
];
const SENSITIVE_HEADERS: [&str; 4] = [
    "authorization",
    "x-api-key",
    "x-goog-api-key",
    "x-opencode-session",
];

pub struct TraceOptions {
    pub enabled: bool,
    pub include_screenshots: bool,
    pub max_entries: usize,
}

pub struct TraceRequest {
    pub kind: &'static str,
    pub preset: String,
    pub model: String,
    pub api: String,
    pub method: &'static str,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Option<String>,
    pub secret: Option<String>,
}

pub struct TraceOutcome {
    pub status: Option<u16>,
    pub response_body: Option<String>,
    pub error: Option<String>,
    pub truncated: bool,
}

pub struct TraceAttempt {
    seq: u64,
    generation: u64,
    include_screenshots: bool,
    body_limit: usize,
    secret: Option<String>,
    started: Instant,
    entry: TraceEntry,
}

impl TraceAttempt {
    pub fn body_limit(&self) -> usize {
        self.body_limit
    }
}

#[derive(Clone, Serialize)]
pub struct TraceHeader {
    pub name: String,
    pub value: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TraceEntry {
    pub seq: u64,
    pub timestamp_ms: u64,
    pub kind: String,
    pub preset: String,
    pub model: String,
    pub api: String,
    pub method: String,
    pub url: String,
    pub request_headers: Vec<TraceHeader>,
    pub request_body: Option<String>,
    pub request_truncated: bool,
    pub status: Option<u16>,
    pub response_body: Option<String>,
    pub response_truncated: bool,
    pub error: Option<String>,
    pub duration_ms: u64,
    pub image_included: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TraceSnapshot {
    pub enabled: bool,
    pub include_screenshots: bool,
    pub max_entries: usize,
    pub total_bytes: usize,
    pub entries: Vec<TraceEntry>,
}

#[derive(Clone, Copy)]
struct Limits {
    max_entries: usize,
    total_bytes: usize,
    body_bytes: usize,
    screenshot_body_bytes: usize,
    screenshot_entries: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            max_entries: MAX_MAX_ENTRIES,
            total_bytes: MAX_TOTAL_BYTES,
            body_bytes: MAX_BODY_BYTES,
            screenshot_body_bytes: MAX_SCREENSHOT_BODY_BYTES,
            screenshot_entries: MAX_SCREENSHOT_ENTRIES,
        }
    }
}

struct TraceState {
    options: TraceOptions,
    generation: u64,
    next_seq: u64,
    entries: VecDeque<TraceEntry>,
    total_bytes: usize,
    limits: Limits,
}

impl TraceState {
    fn new(limits: Limits) -> Self {
        Self {
            options: TraceOptions {
                enabled: false,
                include_screenshots: false,
                max_entries: DEFAULT_MAX_ENTRIES.min(limits.max_entries),
            },
            generation: 0,
            next_seq: 1,
            entries: VecDeque::new(),
            total_bytes: 0,
            limits,
        }
    }
}

pub struct Trace {
    enabled: AtomicBool,
    state: Mutex<TraceState>,
}

impl Default for Trace {
    fn default() -> Self {
        Self::new()
    }
}

impl Trace {
    pub fn new() -> Self {
        Self::from_limits(Limits::default())
    }

    fn from_limits(limits: Limits) -> Self {
        Self {
            enabled: AtomicBool::new(false),
            state: Mutex::new(TraceState::new(limits)),
        }
    }

    #[cfg(test)]
    pub fn with_limits(
        max_entries: usize,
        total_bytes: usize,
        body_bytes: usize,
        screenshot_body_bytes: usize,
        screenshot_entries: usize,
    ) -> Self {
        Self::from_limits(Limits {
            max_entries,
            total_bytes,
            body_bytes,
            screenshot_body_bytes,
            screenshot_entries,
        })
    }

    fn lock(&self) -> MutexGuard<'_, TraceState> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::SeqCst)
    }

    pub fn set_options(&self, enabled: bool, include_screenshots: bool, max_entries: usize) {
        let mut state = self.lock();
        let max_entries = max_entries
            .clamp(MIN_MAX_ENTRIES, MAX_MAX_ENTRIES)
            .min(state.limits.max_entries);
        state.options.enabled = enabled;
        state.options.include_screenshots = include_screenshots;
        state.options.max_entries = max_entries;
        self.enabled.store(enabled, Ordering::SeqCst);
        if !enabled {
            state.entries.clear();
            state.total_bytes = 0;
            state.generation = state.generation.wrapping_add(1);
            return;
        }
        if !include_screenshots {
            let body_limit = state.limits.body_bytes;
            for entry in state.entries.iter_mut() {
                strip_images_and_retruncate(entry, body_limit);
            }
        }
        enforce_limits(&mut state);
    }

    pub fn clear(&self) {
        let mut state = self.lock();
        state.entries.clear();
        state.total_bytes = 0;
        state.generation = state.generation.wrapping_add(1);
    }

    pub fn snapshot(&self) -> TraceSnapshot {
        let state = self.lock();
        TraceSnapshot {
            enabled: state.options.enabled,
            include_screenshots: state.options.include_screenshots,
            max_entries: state.options.max_entries,
            total_bytes: state.total_bytes,
            entries: state.entries.iter().rev().cloned().collect(),
        }
    }

    pub fn begin(&self, request: TraceRequest) -> Option<TraceAttempt> {
        if !self.enabled.load(Ordering::SeqCst) {
            return None;
        }
        let (seq, generation, include_screenshots, limits) = {
            let mut state = self.lock();
            if !state.options.enabled {
                return None;
            }
            let seq = state.next_seq;
            state.next_seq = state.next_seq.wrapping_add(1);
            (
                seq,
                state.generation,
                state.options.include_screenshots,
                state.limits,
            )
        };
        let started = Instant::now();
        let timestamp_ms = now_ms();
        let body_limit = if include_screenshots {
            limits.screenshot_body_bytes
        } else {
            limits.body_bytes
        };
        let secret = normalize_secret(request.secret.as_deref()).map(str::to_string);
        let secret_ref = secret.as_deref();
        let url = sanitize_text(&redact_url(&request.url), secret_ref, MAX_URL_BYTES).0;
        let preset = sanitize_text(&request.preset, secret_ref, MAX_META_BYTES).0;
        let model = sanitize_text(&request.model, secret_ref, MAX_META_BYTES).0;
        let api = sanitize_text(&request.api, secret_ref, MAX_META_BYTES).0;
        let headers = redact_headers(&request.headers, secret_ref);
        let (request_body, request_truncated) = match request.body.as_deref() {
            Some(body) => {
                let (text, truncated) =
                    sanitize_body(body, secret_ref, include_screenshots, &limits);
                (Some(text), truncated)
            }
            None => (None, false),
        };
        let entry = TraceEntry {
            seq: 0,
            timestamp_ms,
            kind: request.kind.to_string(),
            preset,
            model,
            api,
            method: request.method.to_string(),
            url,
            request_headers: headers,
            request_body,
            request_truncated,
            status: None,
            response_body: None,
            response_truncated: false,
            error: None,
            duration_ms: 0,
            image_included: false,
        };
        Some(TraceAttempt {
            seq,
            generation,
            include_screenshots,
            body_limit,
            secret,
            started,
            entry,
        })
    }

    pub fn finish(&self, attempt: TraceAttempt, outcome: TraceOutcome) {
        let (include_screenshots, limits) = {
            let state = self.lock();
            if !state.options.enabled || state.generation != attempt.generation {
                return;
            }
            (state.options.include_screenshots, state.limits)
        };
        let TraceAttempt {
            seq,
            generation,
            include_screenshots: attempt_included,
            body_limit: _,
            secret,
            started,
            mut entry,
        } = attempt;
        let secret_ref = secret.as_deref();
        if !include_screenshots && attempt_included {
            if let Some(body) = entry.request_body.take() {
                let cleaned = scrub_images_body(&body, secret_ref);
                let (text, truncated) = truncate_text(&cleaned, limits.body_bytes);
                entry.request_body = Some(text);
                entry.request_truncated |= truncated;
            }
        }
        let (response_body, mut response_truncated) = match outcome.response_body.as_deref() {
            Some(body) => {
                let (text, truncated) =
                    sanitize_body(body, secret_ref, include_screenshots, &limits);
                (Some(text), truncated)
            }
            None => (None, false),
        };
        response_truncated |= outcome.truncated;
        let error = outcome
            .error
            .as_deref()
            .map(|err| sanitize_text(err, secret_ref, limits.body_bytes).0);
        entry.response_body = response_body;
        entry.response_truncated = response_truncated;
        entry.error = error;
        entry.status = outcome.status;
        entry.duration_ms = started
            .elapsed()
            .as_millis()
            .min(u64::MAX as u128) as u64;

        let mut state = self.lock();
        if !state.options.enabled || state.generation != generation {
            return;
        }
        if !state.options.include_screenshots && include_screenshots {
            strip_images_and_retruncate(&mut entry, limits.body_bytes);
        }
        entry.seq = seq;
        let keep_images = state.options.include_screenshots;
        entry.image_included = keep_images
            && (body_has_image(entry.request_body.as_deref())
                || body_has_image(entry.response_body.as_deref()));
        let bytes = entry_size(&entry);
        if bytes > state.limits.total_bytes {
            return;
        }
        let index = state
            .entries
            .iter()
            .position(|e| e.seq > entry.seq)
            .unwrap_or(state.entries.len());
        state.entries.insert(index, entry);
        state.total_bytes += bytes;
        enforce_limits(&mut state);
    }

    pub fn record(&self, request: TraceRequest, outcome: TraceOutcome) {
        if let Some(attempt) = self.begin(request) {
            self.finish(attempt, outcome);
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis().min(u64::MAX as u128) as u64)
        .unwrap_or(0)
}

fn enforce_limits(state: &mut TraceState) {
    while state.entries.len() > state.options.max_entries
        || state.total_bytes > state.limits.total_bytes
    {
        let Some(oldest) = state.entries.pop_front() else {
            break;
        };
        state.total_bytes = state.total_bytes.saturating_sub(entry_size(&oldest));
    }
    while state.entries.iter().filter(|e| e.image_included).count()
        > state.limits.screenshot_entries
    {
        let Some(index) = state.entries.iter().position(|e| e.image_included) else {
            break;
        };
        if let Some(removed) = state.entries.remove(index) {
            state.total_bytes = state.total_bytes.saturating_sub(entry_size(&removed));
        }
    }
    state.total_bytes = state.entries.iter().map(entry_size).sum();
}

fn entry_size(entry: &TraceEntry) -> usize {
    let mut size = ENTRY_OVERHEAD_BYTES
        + entry.kind.len()
        + entry.preset.len()
        + entry.model.len()
        + entry.api.len()
        + entry.method.len()
        + entry.url.len();
    for header in &entry.request_headers {
        size += header.name.len() + header.value.len();
    }
    if let Some(body) = &entry.request_body {
        size += body.len();
    }
    if let Some(body) = &entry.response_body {
        size += body.len();
    }
    if let Some(error) = &entry.error {
        size += error.len();
    }
    size
}

fn strip_images_and_retruncate(entry: &mut TraceEntry, body_limit: usize) {
    strip_entry_images(entry);
    retruncate_bodies(entry, body_limit);
}

fn retruncate_bodies(entry: &mut TraceEntry, limit: usize) {
    if let Some(body) = entry.request_body.take() {
        let (text, truncated) = truncate_text(&body, limit);
        entry.request_body = Some(text);
        entry.request_truncated |= truncated;
    }
    if let Some(body) = entry.response_body.take() {
        let (text, truncated) = truncate_text(&body, limit);
        entry.response_body = Some(text);
        entry.response_truncated |= truncated;
    }
}

pub fn strip_entry_images(entry: &mut TraceEntry) {
    fn scrub_field(value: &mut String) {
        let cleaned = scrub_images_body(value, None);
        if cleaned != *value {
            *value = cleaned;
        }
    }
    scrub_field(&mut entry.url);
    scrub_field(&mut entry.preset);
    scrub_field(&mut entry.model);
    scrub_field(&mut entry.api);
    for header in entry.request_headers.iter_mut() {
        scrub_field(&mut header.value);
    }
    if let Some(body) = entry.request_body.take() {
        entry.request_body = Some(scrub_images_body(&body, None));
    }
    if let Some(body) = entry.response_body.take() {
        entry.response_body = Some(scrub_images_body(&body, None));
    }
    if let Some(error) = entry.error.as_mut() {
        scrub_field(error);
    }
    entry.image_included = false;
}

fn skip_ws(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    i
}

fn scan_quoted_token(text: &str, quote_start: usize) -> Option<(usize, usize, usize, u8)> {
    let bytes = text.as_bytes();
    let quote = *bytes.get(quote_start)?;
    if quote != b'"' && quote != b'\'' {
        return None;
    }
    let mut i = quote_start + 1;
    let mut escaped = false;
    while i < bytes.len() {
        let b = bytes[i];
        if escaped {
            escaped = false;
            i += 1;
            continue;
        }
        if b == b'\\' {
            escaped = true;
            i += 1;
            continue;
        }
        if b == quote {
            return Some((quote_start + 1, i, i + 1, quote));
        }
        i += 1;
    }
    Some((quote_start + 1, bytes.len(), bytes.len(), quote))
}

fn skip_balanced_value(text: &str, start: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let open = *bytes.get(start)?;
    if open != b'{' && open != b'[' {
        return None;
    }
    let mut stack = vec![open];
    let mut i = start + 1;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'"' || b == b'\'' {
            let (_, _, token_end, _) = scan_quoted_token(text, i)?;
            i = token_end;
            continue;
        }
        if b == b'{' || b == b'[' {
            stack.push(b);
        } else if b == b'}' || b == b']' {
            let expected = if b == b'}' { b'{' } else { b'[' };
            if stack.last() == Some(&expected) {
                stack.pop();
            }
            if stack.is_empty() {
                return Some(i + 1);
            }
        }
        i += 1;
    }
    None
}

fn find_object_string_field_matching<F>(
    text: &str,
    open: usize,
    mut matches_field: F,
) -> Option<(usize, usize)>
where
    F: FnMut(&str, &str) -> bool,
{
    let bytes = text.as_bytes();
    let mut i = skip_ws(bytes, open.checked_add(1)?);
    while i < bytes.len() {
        match bytes[i] {
            b'}' => return None,
            b',' => {
                i = skip_ws(bytes, i + 1);
                continue;
            }
            b'"' | b'\'' => {}
            _ => return None,
        }
        let (key_start, key_end, key_token_end, _) = scan_quoted_token(text, i)?;
        let raw_key = &text[key_start..key_end];
        let key = if raw_key.len() <= 64 {
            if raw_key.as_bytes().contains(&b'\\') {
                decode_json_escapes(raw_key)
            } else {
                raw_key.to_string()
            }
        } else {
            String::new()
        };
        i = skip_ws(bytes, key_token_end);
        if bytes.get(i) != Some(&b':') {
            return None;
        }
        i = skip_ws(bytes, i + 1);
        match bytes.get(i).copied() {
            Some(b'"') | Some(b'\'') => {
                let (value_start, value_end, value_token_end, _) =
                    scan_quoted_token(text, i)?;
                if matches_field(&key, &text[value_start..value_end]) {
                    return Some((value_start, value_end));
                }
                i = skip_ws(bytes, value_token_end);
                if bytes.get(i) == Some(&b',') {
                    i = skip_ws(bytes, i + 1);
                    continue;
                }
                if bytes.get(i) == Some(&b'}') {
                    return None;
                }
                if i >= bytes.len() {
                    return None;
                }
            }
            Some(b'{') | Some(b'[') => {
                i = skip_balanced_value(text, i)?;
                i = skip_ws(bytes, i);
                if bytes.get(i) == Some(&b',') {
                    i = skip_ws(bytes, i + 1);
                }
            }
            Some(_) => {
                while i < bytes.len() && bytes[i] != b',' && bytes[i] != b'}' {
                    i += 1;
                }
                if bytes.get(i) == Some(&b',') {
                    i = skip_ws(bytes, i + 1);
                }
            }
            None => return None,
        }
    }
    None
}

fn find_object_string_field_span(
    text: &str,
    open: usize,
    field: &str,
) -> Option<(usize, usize)> {
    find_object_string_field_matching(text, open, |key, _| key == field)
}

fn decode_short_json_string(raw: &str) -> String {
    if raw.len() <= 128 && raw.as_bytes().contains(&b'\\') {
        decode_json_escapes(raw)
    } else {
        raw.to_string()
    }
}

fn object_has_image_media_type(text: &str, open: usize) -> bool {
    find_object_string_field_matching(text, open, |key, raw_value| {
        matches!(key, "media_type" | "mime_type" | "mimeType" | "mediaType")
            && decode_short_json_string(raw_value)
                .trim()
                .to_ascii_lowercase()
                .starts_with("image/")
    })
    .is_some()
}

fn image_payload_spans(text: &str) -> Vec<(usize, usize)> {
    let bytes = text.as_bytes();
    let mut spans: Vec<(usize, usize)> = Vec::new();
    let mut i = 0usize;
    while i < bytes.len() {
        if let Some(prefix_len) = data_uri_prefix_len(bytes, i) {
            let mut end = i + prefix_len;
            while end < bytes.len() && !is_data_uri_end(bytes[end]) {
                end += 1;
            }
            if end > i {
                spans.push((i, end));
                i = end;
                continue;
            }
        }
        i += 1;
    }
    let len = text.len();
    let mut i = 0usize;
    while i < len {
        let b = bytes[i];
        if b != b'"' && b != b'\'' {
            i += 1;
            continue;
        }
        let Some((content_start, content_end, token_end, _)) = scan_quoted_token(text, i) else {
            i += 1;
            continue;
        };
        let raw_key = &text[content_start..content_end];
        let key = if raw_key.len() <= 64 {
            if raw_key.as_bytes().contains(&b'\\') {
                decode_json_escapes(raw_key)
            } else {
                raw_key.to_string()
            }
        } else {
            String::new()
        };
        let mut j = skip_ws(bytes, token_end);
        if bytes.get(j) != Some(&b':') {
            i = token_end.max(i + 1);
            continue;
        }
        j = skip_ws(bytes, j + 1);
        if bytes.get(j) == Some(&b'{') {
            if matches!(key.as_str(), "source" | "inline_data" | "inlineData") {
                if object_has_image_media_type(text, j) {
                    if let Some(span) = find_object_string_field_span(text, j, "data") {
                        spans.push(span);
                    }
                }
            } else if key == "image_url" {
                if let Some((value_start, value_end)) =
                    find_object_string_field_span(text, j, "url")
                {
                    let raw = &text[value_start..value_end];
                    if raw.len() <= 64
                        && (data_uri_prefix_len(raw.as_bytes(), 0).is_some()
                            || raw.to_ascii_lowercase().starts_with("data:image/"))
                    {
                        spans.push((value_start, value_end));
                    }
                }
            }
        }
        i = token_end.max(i + 1);
    }
    spans.sort_unstable();
    let mut merged: Vec<(usize, usize)> = Vec::new();
    for (start, end) in spans {
        if start >= end {
            continue;
        }
        if let Some(last) = merged.last_mut() {
            if start <= last.1 {
                if end > last.1 {
                    last.1 = end;
                }
                continue;
            }
        }
        merged.push((start, end));
    }
    merged
}

fn redact_text_preserving_image_payloads(text: &str, secret: Option<&str>) -> String {
    let spans = image_payload_spans(text);
    if spans.is_empty() {
        return redact_text(text, secret);
    }
    let mut masked = String::with_capacity(text.len());
    let mut protected: Vec<(String, &str)> = Vec::with_capacity(spans.len());
    let mut last = 0usize;
    for (index, (start, end)) in spans.into_iter().enumerate() {
        if start < last || end > text.len() {
            continue;
        }
        masked.push_str(&text[last..start]);
        let mut id = index;
        let token = loop {
            // 7 ASCII bytes: shorter than the 8-byte minimum secret length.
            let candidate = format!("#{:05x}#", id & 0x000f_ffff);
            if !text.contains(&candidate) {
                break candidate;
            }
            id = id.wrapping_add(1);
        };
        masked.push_str(&token);
        protected.push((token, &text[start..end]));
        last = end;
    }
    masked.push_str(&text[last..]);
    let mut redacted = redact_text(&masked, secret);
    for (token, original) in protected {
        redacted = redacted.replace(&token, original);
    }
    redacted
}

fn sanitize_body(
    text: &str,
    secret: Option<&str>,
    include_screenshots: bool,
    limits: &Limits,
) -> (String, bool) {
    let cleaned = if include_screenshots {
        redact_text_preserving_image_payloads(text, secret)
    } else {
        let redacted = redact_text(text, secret);
        scrub_images_body(&redacted, secret)
    };
    let limit = if include_screenshots {
        limits.screenshot_body_bytes
    } else {
        limits.body_bytes
    };
    truncate_text(&cleaned, limit)
}

pub fn append_capped_bytes(target: &mut Vec<u8>, chunk: &[u8], limit: usize) -> bool {
    let remaining = limit.saturating_sub(target.len());
    if chunk.len() <= remaining {
        target.extend_from_slice(chunk);
        false
    } else {
        target.extend_from_slice(&chunk[..remaining]);
        true
    }
}

fn truncate_text(text: &str, limit: usize) -> (String, bool) {
    if text.len() <= limit {
        return (text.to_string(), false);
    }
    let mut buf = Vec::with_capacity(limit);
    let truncated = append_capped_bytes(&mut buf, text.as_bytes(), limit);
    match std::str::from_utf8(&buf) {
        Ok(valid) => (valid.to_string(), truncated),
        Err(err) => (
            String::from_utf8_lossy(&buf[..err.valid_up_to()]).into_owned(),
            truncated,
        ),
    }
}

pub fn sanitize_text(text: &str, secret: Option<&str>, limit: usize) -> (String, bool) {
    let redacted = redact_text(text, secret);
    let cleaned = scrub_images_body(&redacted, secret);
    truncate_text(&cleaned, limit)
}

fn normalize_secret(secret: Option<&str>) -> Option<&str> {
    secret.filter(|s| !s.is_empty() && s.len() >= 8)
}

fn redact_plain(text: &str, secret: Option<&str>) -> String {
    let base = match normalize_secret(secret) {
        Some(secret) if text.contains(secret) => text.replace(secret, REDACTED),
        _ => text.to_string(),
    };
    mask_patterns(&base)
}

fn redact_decoded_layers(raw: &str, secret: Option<&str>) -> Option<String> {
    let mut current = raw.to_string();
    let mut changed = false;
    for layer in 0..MAX_ESCAPE_LAYERS {
        let redacted = redact_plain(&current, secret);
        if redacted != current {
            current = redacted;
            changed = true;
        }
        if layer + 1 == MAX_ESCAPE_LAYERS || !current.as_bytes().contains(&b'\\') {
            break;
        }
        let decoded = decode_json_escapes(&current);
        if decoded == current {
            break;
        }
        current = decoded;
    }
    if changed {
        Some(current)
    } else {
        None
    }
}

fn redact_text(text: &str, secret: Option<&str>) -> String {
    let plain = redact_plain(text, secret);
    if !plain.as_bytes().contains(&b'\\') {
        return plain;
    }
    let scanned = redact_json_escaped_strings(&plain, secret);
    if !scanned.as_bytes().contains(&b'\\') {
        return scanned;
    }
    redact_decoded_layers(&scanned, secret).unwrap_or(scanned)
}

fn redact_json_escaped_strings(text: &str, secret: Option<&str>) -> String {
    let bytes = text.as_bytes();
    let mut out: Option<String> = None;
    let mut last = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'"' {
            let quote_start = i;
            let mut j = i + 1;
            let mut escaped = false;
            let mut terminated = false;
            while j < bytes.len() {
                let b = bytes[j];
                if escaped {
                    escaped = false;
                    j += 1;
                    continue;
                }
                if b == b'\\' {
                    escaped = true;
                    j += 1;
                    continue;
                }
                if b == b'"' {
                    terminated = true;
                    break;
                }
                j += 1;
            }
            let content_end = j;
            let token_end = if terminated { j + 1 } else { bytes.len() };
            let raw = &text[quote_start + 1..content_end];
            if raw.as_bytes().contains(&b'\\') {
                if let Some(redacted) = redact_decoded_layers(raw, secret) {
                    let encoded = encode_json_string_content(&redacted);
                    let buffer = out.get_or_insert_with(|| String::with_capacity(text.len()));
                    buffer.push_str(&text[last..quote_start]);
                    buffer.push('"');
                    buffer.push_str(&encoded);
                    if terminated {
                        buffer.push('"');
                    }
                    last = token_end;
                    i = token_end;
                    continue;
                }
            }
            i = token_end;
            continue;
        }
        let ch = text[i..].chars().next().unwrap();
        i += ch.len_utf8();
    }
    match out {
        Some(mut buffer) => {
            buffer.push_str(&text[last..]);
            buffer
        }
        None => text.to_string(),
    }
}

fn decode_json_escapes(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut chars = raw.chars();
    while let Some(ch) = chars.next() {
        if ch != '\\' {
            out.push(ch);
            continue;
        }
        match chars.next() {
            Some('"') => out.push('"'),
            Some('\\') => out.push('\\'),
            Some('/') => out.push('/'),
            Some('b') => out.push('\u{0008}'),
            Some('f') => out.push('\u{000c}'),
            Some('n') => out.push('\n'),
            Some('r') => out.push('\r'),
            Some('t') => out.push('\t'),
            Some('u') => {
                let mut hex = String::with_capacity(4);
                for _ in 0..4 {
                    match chars.next() {
                        Some(h) => hex.push(h),
                        None => break,
                    }
                }
                if hex.len() == 4 {
                    if let Ok(code) = u32::from_str_radix(&hex, 16) {
                        if (0xD800..=0xDBFF).contains(&code) {
                            let mut clone = chars.clone();
                            if clone.next() == Some('\\') && clone.next() == Some('u') {
                                let mut low_hex = String::with_capacity(4);
                                for _ in 0..4 {
                                    match clone.next() {
                                        Some(h) => low_hex.push(h),
                                        None => break,
                                    }
                                }
                                if low_hex.len() == 4 {
                                    if let Ok(low) = u32::from_str_radix(&low_hex, 16) {
                                        if (0xDC00..=0xDFFF).contains(&low) {
                                            let combined = 0x10000
                                                + ((code - 0xD800) << 10)
                                                + (low - 0xDC00);
                                            if let Some(c) = char::from_u32(combined) {
                                                out.push(c);
                                                chars = clone;
                                                continue;
                                            }
                                        }
                                    }
                                }
                            }
                            out.push('\u{FFFD}');
                        } else if let Some(c) = char::from_u32(code) {
                            out.push(c);
                        } else {
                            out.push('\u{FFFD}');
                        }
                        continue;
                    }
                }
                out.push('\\');
                out.push('u');
                out.push_str(&hex);
            }
            Some(other) => {
                out.push('\\');
                out.push(other);
            }
            None => out.push('\\'),
        }
    }
    out
}

fn encode_json_string_content(text: &str) -> String {
    let encoded = serde_json::to_string(text).unwrap_or_else(|_| "\"<redacted>\"".to_string());
    encoded[1..encoded.len() - 1].to_string()
}

pub fn redact_url(url: &str) -> String {
    let cut = url.find(['?', '#']).unwrap_or(url.len());
    url[..cut].to_string()
}

pub fn redact_headers(headers: &[(String, String)], secret: Option<&str>) -> Vec<TraceHeader> {
    let mut out = Vec::new();
    for (name, value) in headers {
        let trimmed = name.trim();
        let lower = trimmed.to_ascii_lowercase();
        if !ALLOWED_HEADERS.contains(&lower.as_str()) {
            continue;
        }
        let value = if SENSITIVE_HEADERS.contains(&lower.as_str()) {
            if value.trim().is_empty() {
                String::new()
            } else {
                REDACTED.to_string()
            }
        } else {
            sanitize_text(value, secret, MAX_HEADER_VALUE_BYTES).0
        };
        out.push(TraceHeader {
            name: trimmed.to_string(),
            value,
        });
    }
    out
}

fn starts_ci(bytes: &[u8], pos: usize, pat: &[u8]) -> bool {
    bytes.len() >= pos + pat.len() && bytes[pos..pos + pat.len()].eq_ignore_ascii_case(pat)
}

fn push_replacement(
    out: &mut Option<String>,
    text: &str,
    last: &mut usize,
    start: usize,
    end: usize,
    replacement: &str,
) {
    let buffer = out.get_or_insert_with(|| String::with_capacity(text.len()));
    buffer.push_str(&text[*last..start]);
    buffer.push_str(replacement);
    *last = end;
}

fn bearer_end(text: &str, start: usize) -> Option<usize> {
    let mut i = start + 6;
    let ws_start = i;
    while i < text.len() {
        let ch = text[i..].chars().next()?;
        if ch.is_whitespace() {
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    if i == ws_start || i >= text.len() {
        return None;
    }
    let token_start = i;
    while i < text.len() {
        let ch = text[i..].chars().next()?;
        if ch.is_whitespace() {
            break;
        }
        i += ch.len_utf8();
    }
    if i == token_start {
        None
    } else {
        Some(i)
    }
}

fn take_token(bytes: &[u8], start: usize) -> usize {
    let mut end = start;
    while end < bytes.len()
        && (bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_' || bytes[end] == b'-')
    {
        end += 1;
    }
    end
}

fn is_value_end(ch: char) -> bool {
    ch.is_whitespace()
        || matches!(ch, '&' | '"' | '\'' | ',' | ';' | ')' | ']' | '}' | '`')
}

fn key_value_match(text: &str, bytes: &[u8], i: usize) -> Option<(usize, usize)> {
    const NAMES: [&[u8]; 5] = [b"access_token", b"api_key", b"apikey", b"token", b"key"];
    for name in NAMES {
        if starts_ci(bytes, i, name) && bytes.get(i + name.len()) == Some(&b'=') {
            let value_start = i + name.len() + 1;
            let mut end = value_start;
            while end < text.len() {
                let ch = text[end..].chars().next()?;
                if is_value_end(ch) {
                    break;
                }
                end += ch.len_utf8();
            }
            if end > value_start {
                return Some((name.len(), end));
            }
            return None;
        }
    }
    None
}

fn mask_patterns(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out: Option<String> = None;
    let mut last = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        if starts_ci(bytes, i, b"Bearer") {
            if let Some(end) = bearer_end(text, i) {
                push_replacement(&mut out, text, &mut last, i, end, BEARER_REDACTED);
                i = end;
                continue;
            }
        }
        if starts_ci(bytes, i, b"sk-") {
            let end = take_token(bytes, i + 3);
            if end > i + 3 {
                push_replacement(&mut out, text, &mut last, i, end, REDACTED);
                i = end;
                continue;
            }
        }
        if starts_ci(bytes, i, b"AIza") {
            let end = take_token(bytes, i + 4);
            if end > i + 4 {
                push_replacement(&mut out, text, &mut last, i, end, REDACTED);
                i = end;
                continue;
            }
        }
        if let Some((name_len, end)) = key_value_match(text, bytes, i) {
            let value_start = i + name_len + 1;
            let buffer = out.get_or_insert_with(|| String::with_capacity(text.len()));
            buffer.push_str(&text[last..i]);
            buffer.push_str(&text[i..value_start]);
            buffer.push_str(REDACTED);
            last = end;
            i = end;
            continue;
        }
        let ch = text[i..].chars().next().unwrap();
        i += ch.len_utf8();
    }
    match out {
        Some(mut buffer) => {
            buffer.push_str(&text[last..]);
            buffer
        }
        None => text.to_string(),
    }
}

fn escape_matches_ascii(bytes: &[u8], pos: usize, expected: u8) -> Option<usize> {
    if pos >= bytes.len() {
        return None;
    }
    if bytes[pos] == b'\\' {
        if expected == b'/'
            && pos + 1 < bytes.len()
            && bytes[pos + 1] == b'/'
        {
            return Some(pos + 2);
        }
        if pos + 6 <= bytes.len()
            && bytes[pos + 1].eq_ignore_ascii_case(&b'u')
            && bytes[pos + 2..pos + 6]
                .iter()
                .all(|b| b.is_ascii_hexdigit())
        {
            if let Ok(hex) = std::str::from_utf8(&bytes[pos + 2..pos + 6]) {
                if let Ok(code) = u32::from_str_radix(hex, 16) {
                    if code <= 0x7f && (code as u8).eq_ignore_ascii_case(&expected) {
                        return Some(pos + 6);
                    }
                }
            }
        }
        return None;
    }
    if bytes[pos].eq_ignore_ascii_case(&expected) {
        Some(pos + 1)
    } else {
        None
    }
}

fn data_uri_prefix_len(bytes: &[u8], i: usize) -> Option<usize> {
    const PREFIX: &[u8] = b"data:image/";
    let mut pos = i;
    for expected in PREFIX.iter().copied() {
        pos = escape_matches_ascii(bytes, pos, expected)?;
    }
    Some(pos - i)
}

fn contains_data_uri(text: &str) -> bool {
    let bytes = text.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if data_uri_prefix_len(bytes, i).is_some() {
            return true;
        }
        i += 1;
    }
    false
}

fn is_data_uri_end(b: u8) -> bool {
    b.is_ascii_whitespace() || matches!(b, b'"' | b'\'' | b')' | b']' | b'}' | b'`')
}

fn mask_data_uris(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut out: Option<String> = None;
    let mut last = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        if let Some(prefix_len) = data_uri_prefix_len(bytes, i) {
            let mut end = i + prefix_len;
            while end < bytes.len() && !is_data_uri_end(bytes[end]) {
                end += 1;
            }
            let buffer = out.get_or_insert_with(|| String::with_capacity(text.len()));
            buffer.push_str(&text[last..i]);
            buffer.push_str(IMAGE_OMITTED);
            last = end;
            i = end;
        } else {
            i += 1;
        }
    }
    let mut buffer = out?;
    buffer.push_str(&text[last..]);
    Some(buffer)
}

pub fn omit_images_in_text(text: &str) -> String {
    mask_data_uris(text).unwrap_or_else(|| text.to_string())
}

fn sanitize_json_value(value: &mut Value, secret: Option<&str>, omit_images: bool) -> bool {
    sanitize_json_value_at(value, secret, omit_images, 0)
}

fn sanitize_json_value_at(
    value: &mut Value,
    secret: Option<&str>,
    omit_images: bool,
    embed_depth: usize,
) -> bool {
    match value {
        Value::String(text) => sanitize_string_at(text, secret, omit_images, embed_depth),
        Value::Array(items) => {
            let mut changed = false;
            for item in items {
                changed |= sanitize_json_value_at(item, secret, omit_images, embed_depth);
            }
            changed
        }
        Value::Object(map) => {
            let mut changed = false;
            if omit_images {
                for key in ["source", "inline_data", "inlineData"] {
                    if let Some(Value::Object(obj)) = map.get_mut(key) {
                        if let Some(Value::String(data)) = obj.get_mut("data") {
                            if !data.is_empty() && data != IMAGE_OMITTED {
                                *data = IMAGE_OMITTED.to_string();
                                changed = true;
                            }
                        }
                    }
                }
            }
            for child in map.values_mut() {
                changed |= sanitize_json_value_at(child, secret, omit_images, embed_depth);
            }
            changed
        }
        _ => false,
    }
}

fn sanitize_string_at(
    text: &mut String,
    secret: Option<&str>,
    omit_images: bool,
    embed_depth: usize,
) -> bool {
    let mut changed = false;
    let redacted = redact_text(text, secret);
    if redacted != *text {
        *text = redacted;
        changed = true;
    }
    if !omit_images {
        return changed;
    }
    if let Some(masked) = mask_data_uris(text) {
        *text = masked;
        changed = true;
    }
    let trimmed = text.trim();
    let is_container = trimmed.starts_with('{') || trimmed.starts_with('[');
    if embed_depth < MAX_NESTED_JSON_DEPTH && is_container {
        match serde_json::from_str::<Value>(text) {
            Ok(mut inner) => {
                if sanitize_json_value_at(&mut inner, secret, true, embed_depth + 1) {
                    if let Ok(serialized) = serde_json::to_string(&inner) {
                        *text = serialized;
                        changed = true;
                    }
                }
            }
            Err(_) => {
                if text_may_have_image(text) {
                    *text = IMAGE_OMITTED.to_string();
                    changed = true;
                }
            }
        }
    } else if text_may_have_image(text) {
        *text = IMAGE_OMITTED.to_string();
        changed = true;
    }
    changed
}

pub fn omit_images_from_json(value: &mut Value) {
    sanitize_json_value(value, None, true);
}

fn has_json_key(text: &str, key: &str) -> bool {
    let bytes = text.as_bytes();
    let key_bytes = key.as_bytes();
    if key_bytes.is_empty() || bytes.len() < key_bytes.len() + 2 {
        return false;
    }
    let mut needle = Vec::with_capacity(key_bytes.len() + 2);
    for quote in [b'"', b'\''] {
        needle.clear();
        needle.push(quote);
        needle.extend_from_slice(key_bytes);
        needle.push(quote);
        let mut i = 0usize;
        while i + needle.len() <= bytes.len() {
            if bytes[i..i + needle.len()] == needle[..] {
                let mut j = i + needle.len();
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j < bytes.len() && bytes[j] == b':' {
                    return true;
                }
            }
            i += 1;
        }
    }
    false
}

fn contains_ci_bytes(haystack: &[u8], needle: &[u8]) -> bool {
    !needle.is_empty()
        && haystack.len() >= needle.len()
        && haystack
            .windows(needle.len())
            .any(|window| window.eq_ignore_ascii_case(needle))
}

fn has_image_marker(text: &str) -> bool {
    if !text.contains('"') && !text.contains('\'') {
        return false;
    }
    const KEYS: [&str; 6] = [
        "source",
        "inline_data",
        "inlineData",
        "media_type",
        "image_url",
        "image",
    ];
    if KEYS.iter().any(|key| has_json_key(text, key)) {
        return true;
    }
    let bytes = text.as_bytes();
    contains_ci_bytes(bytes, b"\"base64\"") || contains_ci_bytes(bytes, b"'base64'")
}

fn has_nonempty_data_value_for_quote(text: &str, quote: u8) -> bool {
    let bytes = text.as_bytes();
    let needle = [quote, b'd', b'a', b't', b'a', quote];
    if bytes.len() < needle.len() {
        return false;
    }
    let mut i = 0usize;
    while i + needle.len() <= bytes.len() {
        if bytes[i..i + needle.len()] == needle[..] {
            let mut j = i + needle.len();
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && bytes[j] == b':' {
                j += 1;
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j < bytes.len() && (bytes[j] == b'"' || bytes[j] == b'\'') {
                    let value_quote = bytes[j];
                    let start = j + 1;
                    let mut k = start;
                    let mut escaped = false;
                    while k < bytes.len() {
                        let b = bytes[k];
                        if escaped {
                            escaped = false;
                            k += 1;
                            continue;
                        }
                        if b == b'\\' {
                            escaped = true;
                            k += 1;
                            continue;
                        }
                        if b == value_quote {
                            break;
                        }
                        k += 1;
                    }
                    let value = &text[start..k];
                    if !value.is_empty() && value != IMAGE_OMITTED {
                        return true;
                    }
                }
            }
        }
        i += 1;
    }
    false
}

fn has_nonempty_data_value(text: &str) -> bool {
    has_nonempty_data_value_for_quote(text, b'"')
        || has_nonempty_data_value_for_quote(text, b'\'')
}

fn variant_may_have_image(text: &str) -> bool {
    contains_data_uri(text) || has_image_marker(text) || has_nonempty_data_value(text)
}

fn text_may_have_image(text: &str) -> bool {
    if variant_may_have_image(text) {
        return true;
    }
    if !text.as_bytes().contains(&b'\\') {
        return false;
    }
    let mut current = text.to_string();
    for _ in 1..MAX_ESCAPE_LAYERS {
        let decoded = decode_json_escapes(&current);
        if decoded == current {
            break;
        }
        current = decoded;
        if variant_may_have_image(&current) {
            return true;
        }
        if !current.as_bytes().contains(&b'\\') {
            break;
        }
    }
    false
}

fn scrub_images_body(text: &str, secret: Option<&str>) -> String {
    let masked = omit_images_in_text(text);
    if let Ok(mut value) = serde_json::from_str::<Value>(&masked) {
        if sanitize_json_value(&mut value, secret, true) {
            if let Ok(serialized) = serde_json::to_string(&value) {
                return serialized;
            }
        }
        return masked;
    }
    if text_may_have_image(&masked) {
        return IMAGE_OMITTED.to_string();
    }
    match secret {
        Some(secret) => redact_text(&masked, Some(secret)),
        None => masked,
    }
}

fn value_has_image_at(value: &Value, embed_depth: usize) -> bool {
    match value {
        Value::String(text) => string_has_image(text, embed_depth),
        Value::Array(items) => items
            .iter()
            .any(|item| value_has_image_at(item, embed_depth)),
        Value::Object(map) => {
            for key in ["source", "inline_data", "inlineData"] {
                if let Some(Value::Object(obj)) = map.get(key) {
                    if let Some(Value::String(data)) = obj.get("data") {
                        if !data.is_empty() && data != IMAGE_OMITTED {
                            return true;
                        }
                    }
                }
            }
            map.values()
                .any(|child| value_has_image_at(child, embed_depth))
        }
        _ => false,
    }
}

fn string_has_image(text: &str, embed_depth: usize) -> bool {
    if contains_data_uri(text) {
        return true;
    }
    let trimmed = text.trim();
    if embed_depth < MAX_NESTED_JSON_DEPTH
        && (trimmed.starts_with('{') || trimmed.starts_with('['))
    {
        if let Ok(inner) = serde_json::from_str::<Value>(trimmed) {
            if value_has_image_at(&inner, embed_depth + 1) {
                return true;
            }
        }
    }
    text_may_have_image(text)
}

fn body_has_image(text: Option<&str>) -> bool {
    let Some(text) = text else {
        return false;
    };
    if contains_data_uri(text) {
        return true;
    }
    if let Ok(value) = serde_json::from_str::<Value>(text) {
        if value_has_image_at(&value, 0) {
            return true;
        }
    }
    text_may_have_image(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::thread;

    fn req(kind: &'static str, preset: &str, body: Option<String>) -> TraceRequest {
        TraceRequest {
            kind,
            preset: preset.to_string(),
            model: "model-1".to_string(),
            api: "chat".to_string(),
            method: "POST",
            url: "https://api.example.com/v1/chat?key=leak".to_string(),
            headers: vec![
                ("Content-Type".to_string(), "application/json".to_string()),
            ],
            body,
            secret: None,
        }
    }

    fn outcome(response: Option<String>) -> TraceOutcome {
        TraceOutcome {
            status: Some(200),
            response_body: response,
            error: None,
            truncated: false,
        }
    }

    fn header_value<'a>(headers: &'a [TraceHeader], name: &str) -> Option<&'a str> {
        headers
            .iter()
            .find(|h| h.name.eq_ignore_ascii_case(name))
            .map(|h| h.value.as_str())
    }

    #[test]
    fn disabled_begin_none_and_empty_snapshot() {
        let trace = Trace::new();
        let snap = trace.snapshot();
        assert!(!snap.enabled);
        assert!(!snap.include_screenshots);
        assert_eq!(snap.max_entries, DEFAULT_MAX_ENTRIES);
        assert_eq!(snap.max_entries, 30);
        assert!(snap.entries.is_empty());
        assert_eq!(snap.total_bytes, 0);

        assert!(trace.begin(req("generate", "custom", None)).is_none());
        trace.record(req("generate", "custom", Some("x".into())), outcome(Some("y".into())));
        assert!(trace.snapshot().entries.is_empty());
    }

    #[test]
    fn fields_serde_and_snapshot_shape() {
        assert_eq!(MAX_BODY_BYTES, 64 * 1024);
        assert_eq!(MAX_SCREENSHOT_BODY_BYTES, 2 * 1024 * 1024);
        assert_eq!(MAX_SCREENSHOT_ENTRIES, 5);
        assert_eq!(MAX_TOTAL_BYTES, 8 * 1024 * 1024);

        let trace = Trace::new();
        trace.set_options(true, false, 30);
        trace.record(
            TraceRequest {
                kind: "stream",
                preset: "custom".into(),
                model: "m-1".into(),
                api: "anthropic".into(),
                method: "POST",
                url: "https://api.example.com/v1/messages?beta=true#frag".into(),
                headers: vec![(
                    "Content-Type".into(),
                    "application/json".into(),
                )],
                body: Some("{\"a\":1}".into()),
                secret: None,
            },
            TraceOutcome {
                status: Some(201),
                response_body: Some("ok".into()),
                error: None,
                truncated: false,
            },
        );
        let snap = trace.snapshot();
        assert!(snap.enabled);
        assert!(!snap.include_screenshots);
        assert_eq!(snap.max_entries, 30);
        assert_eq!(snap.entries.len(), 1);
        let e = &snap.entries[0];
        assert_eq!(e.seq, 1);
        assert!(e.timestamp_ms > 0);
        assert_eq!(e.kind, "stream");
        assert_eq!(e.preset, "custom");
        assert_eq!(e.model, "m-1");
        assert_eq!(e.api, "anthropic");
        assert_eq!(e.method, "POST");
        assert_eq!(e.url, "https://api.example.com/v1/messages");
        assert_eq!(e.request_headers.len(), 1);
        assert_eq!(e.request_headers[0].name, "Content-Type");
        assert_eq!(e.request_headers[0].value, "application/json");
        assert_eq!(e.request_body.as_deref(), Some("{\"a\":1}"));
        assert!(!e.request_truncated);
        assert_eq!(e.status, Some(201));
        assert_eq!(e.response_body.as_deref(), Some("ok"));
        assert!(!e.response_truncated);
        assert!(e.error.is_none());
        assert!(!e.image_included);

        let json = serde_json::to_string(&snap).unwrap();
        for key in [
            "timestampMs",
            "requestHeaders",
            "requestBody",
            "requestTruncated",
            "responseBody",
            "responseTruncated",
            "durationMs",
            "imageIncluded",
            "includeScreenshots",
            "maxEntries",
            "totalBytes",
        ] {
            assert!(json.contains(&format!("\"{key}\"")), "missing {key} in {json}");
        }
        assert!(!json.contains("\"secret\""));
    }

    #[test]
    fn set_options_disable_and_clear_generation() {
        let trace = Trace::new();
        trace.set_options(true, false, 30);
        trace.record(req("generate", "custom", None), outcome(Some("ok".into())));
        assert_eq!(trace.snapshot().entries.len(), 1);

        let attempt = trace.begin(req("generate", "custom", None)).unwrap();
        trace.set_options(false, false, 30);
        assert!(!trace.snapshot().enabled);
        assert!(trace.snapshot().entries.is_empty());
        assert_eq!(trace.snapshot().total_bytes, 0);
        trace.finish(attempt, outcome(Some("late".into())));
        assert!(trace.snapshot().entries.is_empty());

        trace.set_options(true, false, 30);
        assert!(trace.snapshot().entries.is_empty());

        let attempt = trace.begin(req("generate", "custom", None)).unwrap();
        trace.clear();
        trace.set_options(true, false, 30);
        trace.finish(attempt, outcome(Some("late".into())));
        assert!(trace.snapshot().entries.is_empty());

        trace.record(req("generate", "custom", None), outcome(Some("ok".into())));
        trace.clear();
        let snap = trace.snapshot();
        assert!(snap.enabled);
        assert_eq!(snap.max_entries, 30);
        assert!(snap.entries.is_empty());
        assert_eq!(snap.total_bytes, 0);
    }

    #[test]
    fn max_entries_clamp_shrink_and_options_change_inflight() {
        let trace = Trace::new();
        trace.set_options(true, false, 1);
        assert_eq!(trace.snapshot().max_entries, 5);
        trace.set_options(true, false, 101);
        assert_eq!(trace.snapshot().max_entries, 100);
        trace.set_options(true, false, 10);
        for _ in 0..10 {
            trace.record(req("generate", "custom", None), outcome(None));
        }
        assert_eq!(trace.snapshot().entries.len(), 10);
        let before = trace.snapshot().total_bytes;
        trace.set_options(true, false, 5);
        let snap = trace.snapshot();
        assert_eq!(snap.max_entries, 5);
        assert_eq!(snap.entries.len(), 5);
        assert_eq!(
            snap.entries.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![10, 9, 8, 7, 6]
        );
        assert!(snap.total_bytes < before);

        let attempt = trace.begin(req("generate", "custom", None)).unwrap();
        trace.set_options(true, false, 5);
        trace.finish(attempt, outcome(None));
        assert_eq!(trace.snapshot().entries.len(), 5);
    }

    #[test]
    fn with_limits_max_entries_ceiling_and_oversized_entry_dropped() {
        let trace = Trace::with_limits(
            3,
            MAX_TOTAL_BYTES,
            MAX_BODY_BYTES,
            MAX_SCREENSHOT_BODY_BYTES,
            MAX_SCREENSHOT_ENTRIES,
        );
        trace.set_options(true, false, 30);
        assert_eq!(trace.snapshot().max_entries, 3);
        for _ in 0..5 {
            trace.record(req("generate", "custom", None), outcome(None));
        }
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 3);
        assert_eq!(
            snap.entries.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![5, 4, 3]
        );

        let tiny = Trace::with_limits(
            100,
            100,
            MAX_BODY_BYTES,
            MAX_SCREENSHOT_BODY_BYTES,
            MAX_SCREENSHOT_ENTRIES,
        );
        tiny.set_options(true, false, 30);
        tiny.record(req("generate", "custom", None), outcome(None));
        let snap = tiny.snapshot();
        assert!(snap.entries.is_empty());
        assert_eq!(snap.total_bytes, 0);
    }

    #[test]
    fn total_bytes_cap_evicts_oldest_and_accounting_matches() {
        let trace = Trace::with_limits(
            100,
            1500,
            MAX_BODY_BYTES,
            MAX_SCREENSHOT_BODY_BYTES,
            MAX_SCREENSHOT_ENTRIES,
        );
        trace.set_options(true, false, 30);
        for i in 0..5 {
            let body = format!("body-{i}-{}", "x".repeat(400));
            trace.record(
                req("models", "custom", Some(body)),
                outcome(Some("ok".into())),
            );
        }
        let snap = trace.snapshot();
        assert!(snap.total_bytes <= 1500);
        assert!(snap.total_bytes > 0);
        assert!(snap.entries.len() >= 1);
        assert!(snap.entries.len() < 5);
        assert!(snap.entries.iter().any(|e| {
            e.request_body
                .as_deref()
                .is_some_and(|b| b.starts_with("body-4-"))
        }));
        assert!(!snap.entries.iter().any(|e| {
            e.request_body
                .as_deref()
                .is_some_and(|b| b.starts_with("body-0-"))
        }));
        let sum: usize = snap.entries.iter().map(super::entry_size).sum();
        assert_eq!(snap.total_bytes, sum);
        assert!(snap.entries.windows(2).all(|w| w[0].seq > w[1].seq));
    }

    #[test]
    fn append_capped_bytes_and_utf8_truncation() {
        let mut buf = Vec::new();
        assert!(!append_capped_bytes(&mut buf, b"abc", 3));
        assert_eq!(buf, b"abc");
        assert!(append_capped_bytes(&mut buf, b"de", 3));
        assert_eq!(buf.len(), 3);

        let mut buf = Vec::new();
        assert!(append_capped_bytes(&mut buf, "가나".as_bytes(), 4));
        assert_eq!(buf.len(), 4);
        let lossy = String::from_utf8_lossy(&buf);
        assert!(lossy.starts_with('가'));

        let mut buf = Vec::new();
        assert!(!append_capped_bytes(&mut buf, "가".as_bytes(), 3));
        assert_eq!(buf.len(), 3);

        let (text, trunc) = sanitize_text("abcdef", None, 3);
        assert_eq!(text, "abc");
        assert!(trunc);
        let (text, trunc) = sanitize_text("abc", None, 3);
        assert_eq!(text, "abc");
        assert!(!trunc);

        let trace = Trace::with_limits(
            100,
            MAX_TOTAL_BYTES,
            20,
            50,
            MAX_SCREENSHOT_ENTRIES,
        );
        trace.set_options(true, false, 30);
        trace.record(
            req("generate", "custom", Some("가".repeat(20))),
            TraceOutcome {
                status: Some(200),
                response_body: Some("😀".repeat(20)),
                error: None,
                truncated: false,
            },
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert!(e.request_truncated);
        assert_eq!(e.request_body.as_deref(), Some("가".repeat(6).as_str()));
        assert!(e.response_truncated);
        assert_eq!(e.response_body.as_deref(), Some("😀".repeat(5).as_str()));

        let trace = Trace::with_limits(
            100,
            MAX_TOTAL_BYTES,
            20,
            50,
            MAX_SCREENSHOT_ENTRIES,
        );
        trace.set_options(true, true, 30);
        trace.record(
            req("generate", "custom", Some("b".repeat(100))),
            TraceOutcome {
                status: Some(200),
                response_body: Some("c".repeat(100)),
                error: None,
                truncated: true,
            },
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert!(e.request_truncated);
        assert_eq!(e.request_body.as_deref().map(str::len), Some(50));
        assert!(e.response_truncated);
        assert_eq!(e.response_body.as_deref().map(str::len), Some(50));
        assert!(!e.image_included);
    }

    #[test]
    fn url_redaction() {
        assert_eq!(
            redact_url("https://h/p?a=1&key=secret#frag"),
            "https://h/p"
        );
        assert_eq!(redact_url("https://h/p#frag?x=1"), "https://h/p");
        assert_eq!(redact_url("https://h/p"), "https://h/p");
    }

    #[test]
    fn header_redaction_allowlist_and_truncation() {
        let headers = redact_headers(
            &[
                ("Content-Type".to_string(), "application/json".to_string()),
                (
                    "Authorization".to_string(),
                    "Bearer sk-live-1234567890".to_string(),
                ),
                ("x-api-key".to_string(), "".to_string()),
                (
                    "X-Goog-Api-Key".to_string(),
                    "AIzaSecret1234567890".to_string(),
                ),
                ("x-opencode-session".to_string(), "session-xyz".to_string()),
                ("anthropic-version".to_string(), "2023-06-01".to_string()),
                ("Accept".to_string(), "text/event-stream".to_string()),
                ("User-Agent".to_string(), "Cue/1.0".to_string()),
                ("X-Drop".to_string(), "drop-me".to_string()),
            ],
            None,
        );
        assert_eq!(headers.len(), 8);
        assert_eq!(header_value(&headers, "authorization"), Some("<redacted>"));
        assert_eq!(header_value(&headers, "x-api-key"), Some(""));
        assert_eq!(
            header_value(&headers, "x-goog-api-key"),
            Some("<redacted>")
        );
        assert_eq!(
            header_value(&headers, "x-opencode-session"),
            Some("<redacted>")
        );
        assert_eq!(
            header_value(&headers, "content-type"),
            Some("application/json")
        );
        assert_eq!(
            header_value(&headers, "anthropic-version"),
            Some("2023-06-01")
        );
        assert_eq!(
            header_value(&headers, "accept"),
            Some("text/event-stream")
        );
        assert_eq!(header_value(&headers, "user-agent"), Some("Cue/1.0"));
        assert!(header_value(&headers, "x-drop").is_none());

        let long = format!("secret=12345678 Bearer abc {}", "z".repeat(3000));
        let headers = redact_headers(
            &[("User-Agent".to_string(), long)],
            Some("12345678"),
        );
        assert_eq!(headers.len(), 1);
        assert!(!headers[0].value.contains("12345678"));
        assert!(!headers[0].value.contains("abc"));
        assert!(headers[0].value.contains("<redacted>"));
        assert!(headers[0].value.len() <= MAX_HEADER_VALUE_BYTES);
    }

    #[test]
    fn secret_and_pattern_masking_in_body_and_error() {
        let (out, trunc) = sanitize_text(
            "Bearer tok_ABC-123 sk-proj-abc_123 AIzaSyABC-123 KEY=v1&api_key=v2&apikey=v3&token=v4&access_token=v5&refresh_token=v6 None",
            None,
            MAX_BODY_BYTES,
        );
        assert!(!trunc);
        for leaked in [
            "tok_ABC-123",
            "sk-proj-abc_123",
            "AIzaSyABC-123",
            "v1",
            "v2",
            "v3",
            "v4",
            "v5",
            "v6",
        ] {
            assert!(!out.contains(leaked), "leaked {leaked} in {out}");
        }
        assert!(out.contains("Bearer <redacted>"));
        assert!(out.contains("KEY=<redacted>"));
        assert!(out.contains("api_key=<redacted>"));
        assert!(out.contains("apikey=<redacted>"));
        assert!(out.contains("token=<redacted>"));
        assert!(out.contains("access_token=<redacted>"));
        assert!(out.contains("refresh_token=<redacted>"));
        assert!(out.contains("None"));

        let (out, _) = sanitize_text("bearer lowercase-token", None, 100);
        assert_eq!(out, "Bearer <redacted>");

        assert_eq!(sanitize_text("x 12345678 y", Some("12345678"), 100).0, "x <redacted> y");
        assert_eq!(sanitize_text("short value", Some("short"), 100).0, "short value");
        assert_eq!(sanitize_text("plain sk-abcdefgh", Some(""), 100).0, "plain <redacted>");
        assert_eq!(sanitize_text("hello world", Some(""), 100).0, "hello world");

        let secret = "SUPER-SECRET-SENTINEL-KEY-123456";
        let trace = Trace::new();
        trace.set_options(true, false, 30);
        trace.record(
            TraceRequest {
                kind: "generate",
                preset: "custom".into(),
                model: "model-1".into(),
                api: "chat".into(),
                method: "POST",
                url: "https://api.example.com/v1/chat?key=leakme&alt=sse#frag".into(),
                headers: vec![
                    ("Authorization".into(), "Bearer sk-in-header-12345".into()),
                    ("x-api-key".into(), "header-secret-value".into()),
                    ("x-goog-api-key".into(), "AIzaHeaderSecret".into()),
                    ("x-opencode-session".into(), "header-session".into()),
                    ("Content-Type".into(), "application/json".into()),
                    ("X-Custom".into(), "drop-this".into()),
                ],
                body: Some(format!(
                    "{{\"note\":\"{secret}\",\"visible\":\"visible-text\"}}"
                )),
                secret: Some(secret.to_string()),
            },
            TraceOutcome {
                status: Some(200),
                response_body: Some(format!(
                    "failure Bearer tok123 sk-abc123 AIzaXYZ987 api_key=myvalue123 exact={secret} keep=tail"
                )),
                error: Some(format!("error token=errval123 {secret}")),
                truncated: false,
            },
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert_eq!(e.url, "https://api.example.com/v1/chat");
        let rb = e.request_body.as_deref().unwrap();
        assert!(rb.contains("visible-text"));
        assert!(!rb.contains(secret));
        assert!(rb.contains("<redacted>"));
        let rsp = e.response_body.as_deref().unwrap();
        assert!(rsp.contains("keep=tail"));
        assert!(rsp.contains("Bearer <redacted>"));
        assert!(rsp.contains("api_key=<redacted>"));
        let err = e.error.as_deref().unwrap();
        assert!(err.contains("token=<redacted>"));
        assert!(!err.contains(secret));

        let json = serde_json::to_string(&snap).unwrap();
        for leaked in [
            secret,
            "leakme",
            "sk-in-header-12345",
            "header-secret-value",
            "AIzaHeaderSecret",
            "header-session",
            "drop-this",
            "tok123",
            "sk-abc123",
            "AIzaXYZ987",
            "myvalue123",
            "errval123",
        ] {
            assert!(!json.contains(leaked), "snapshot leaked {leaked}: {json}");
        }
        assert!(json.contains("<redacted>"));
    }

    #[test]
    fn omit_images_from_json_and_text() {
        let mut v = serde_json::json!({
            "content": [
                {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "QUJD"}},
                {"inline_data": {"mime_type": "image/png", "data": "R09P"}},
                {"inlineData": {"data": "Q0FN"}},
                {"image_url": {"url": "data:image/png;base64,WFla"}}
            ],
            "text": "hello"
        });
        omit_images_from_json(&mut v);
        let s = serde_json::to_string(&v).unwrap();
        for leaked in ["QUJD", "R09P", "Q0FN", "WFla", "data:image/"] {
            assert!(!s.contains(leaked), "leaked {leaked}: {s}");
        }
        assert!(s.contains("hello"));
        assert_eq!(s.matches("<image omitted>").count(), 4);

        let masked = omit_images_in_text("a data:image/png;base64,AAAA)b");
        assert_eq!(masked, "a <image omitted>)b");
        assert_eq!(omit_images_in_text(&masked), masked);
    }

    #[test]
    fn images_omitted_by_default_and_included_when_enabled() {
        let trace = Trace::new();
        trace.set_options(true, false, 30);
        let req_body = r#"{"messages":[{"content":[{"type":"image_url","image_url":{"url":"data:image/png;base64,QUJDREVGRw=="}},{"type":"text","text":"hello-after"}]}]}"#;
        let resp_body = r#"{"content":[{"type":"image","source":{"type":"base64","media_type":"image/png","data":"QUJDREVGRw=="}},{"inline_data":{"data":"R09PR0xFQkFTRTY0"}},{"inlineData":{"data":"Q0FNRUxEQVNF"}},{"type":"text","text":"show-me"}]}"#;
        trace.record(
            req("generate", "custom", Some(req_body.to_string())),
            outcome(Some(resp_body.to_string())),
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert!(!e.image_included);
        let rb = e.request_body.as_deref().unwrap();
        assert!(rb.contains("<image omitted>"));
        assert!(!rb.contains("data:image"));
        assert!(!rb.contains("QUJDREVGRw=="));
        assert!(rb.contains("hello-after"));
        let rsp = e.response_body.as_deref().unwrap();
        assert!(rsp.contains("<image omitted>"));
        for leaked in ["QUJDREVGRw==", "R09PR0xFQkFTRTY0", "Q0FNRUxEQVNF"] {
            assert!(!rsp.contains(leaked));
        }
        assert!(rsp.contains("show-me"));
        assert!(!e.request_truncated);
        assert!(!e.response_truncated);

        let trace = Trace::new();
        trace.set_options(true, true, 30);
        let rb = r#"{"image":"data:image/png;base64,QUJDREVGRw==","text":"keep"}"#;
        let rsp = r#"{"source":{"data":"QUJDREVGRw=="},"text":"ok"}"#;
        trace.record(
            req("generate", "custom", Some(rb.to_string())),
            outcome(Some(rsp.to_string())),
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert!(e.image_included);
        assert!(e
            .request_body
            .as_deref()
            .unwrap()
            .contains("data:image/png;base64,QUJDREVGRw=="));
        assert!(e
            .response_body
            .as_deref()
            .unwrap()
            .contains("QUJDREVGRw=="));
        assert!(!e.request_truncated);
        assert!(!e.response_truncated);

        trace.record(
            req("generate", "custom", Some("{\"text\":\"no image\"}".into())),
            outcome(Some("{\"ok\":true}".into())),
        );
        let snap = trace.snapshot();
        assert!(!snap.entries[0].image_included);

        trace.set_options(true, false, 30);
        let snap = trace.snapshot();
        assert!(snap.entries.iter().all(|e| !e.image_included));
        let cleaned = snap
            .entries
            .iter()
            .find(|e| {
                e.request_body
                    .as_deref()
                    .is_some_and(|b| b.contains("keep"))
            })
            .unwrap();
        let rb = cleaned.request_body.as_deref().unwrap();
        assert!(rb.contains("<image omitted>"));
        assert!(!rb.contains("data:image"));
        assert!(!rb.contains("QUJDREVGRw=="));
        let rsp = cleaned.response_body.as_deref().unwrap();
        assert!(rsp.contains("<image omitted>"));
        assert!(!rsp.contains("QUJDREVGRw=="));
    }

    #[test]
    fn screenshots_enabled_preserve_image_payloads_but_redact_other_text() {
        let base64 = "QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVphAIzaQUJD";
        assert_eq!(base64.len() % 4, 0);
        assert!(base64.contains("AIza"));
        let uri = format!("data:image/png;base64,{base64}");
        let secret = "SENTINEL-TRACE-KEY-1234567890";
        let request_body = serde_json::json!({
            "messages": [{
                "content": [
                    {"type": "text", "text": format!("note Bearer sk-live-abc123 token=tokval123 {secret}")},
                    {"type": "image_url", "image_url": {"url": uri}}
                ]
            }],
            "anthropic": {
                "type": "image",
                "source": {"type": "base64", "media_type": "image/png", "data": base64}
            },
            "google": {"inline_data": {"mime_type": "image/png", "data": base64}},
            "googleCamel": {"inlineData": {"mimeType": "image/png", "data": base64}}
        })
        .to_string();
        let response_body = serde_json::json!({
            "source": {"type": "base64", "media_type": "image/png", "data": base64},
            "inline_data": {"mime_type": "image/png", "data": base64},
            "image_url": {"url": uri},
            "error": "response sk-resp-abc123 AIzaResponseSecret token=resptok123"
        })
        .to_string();

        let trace = Trace::new();
        trace.set_options(true, true, 30);
        let mut request = req("generate", "custom", Some(request_body.clone()));
        request.secret = Some(secret.to_string());
        trace.record(request, outcome(Some(response_body.clone())));
        let snap = trace.snapshot();
        let entry = &snap.entries[0];
        assert!(entry.image_included);
        let rb = entry.request_body.as_deref().unwrap();
        assert!(rb.contains(&uri), "request image uri corrupted: {rb}");
        assert_eq!(rb.matches(base64).count(), 4, "request images corrupted: {rb}");
        assert!(!rb.contains(secret));
        assert!(!rb.contains("sk-live-abc123"));
        assert!(!rb.contains("tokval123"));
        assert!(rb.contains("<redacted>"));
        let rsp = entry.response_body.as_deref().unwrap();
        assert!(rsp.contains(&uri), "response image uri corrupted: {rsp}");
        assert_eq!(rsp.matches(base64).count(), 3, "response images corrupted: {rsp}");
        assert!(!rsp.contains("AIzaResponseSecret"));
        assert!(!rsp.contains("sk-resp-abc123"));
        assert!(!rsp.contains("resptok123"));
        assert!(rsp.contains("<redacted>"));
        let serialized = serde_json::to_string(&snap).unwrap();
        assert!(serialized.contains("data:image/png;base64,"));

        let default_trace = Trace::new();
        default_trace.set_options(true, false, 30);
        let mut default_request = req("generate", "custom", Some(request_body));
        default_request.secret = Some(secret.to_string());
        default_trace.record(default_request, outcome(Some(response_body)));
        let snap = default_trace.snapshot();
        let entry = &snap.entries[0];
        assert!(!entry.image_included);
        let rb = entry.request_body.as_deref().unwrap();
        assert!(rb.contains("<image omitted>"));
        assert!(!rb.contains(base64));
        assert!(!rb.contains(&uri));
        assert!(!rb.contains(secret));
        let rsp = entry.response_body.as_deref().unwrap();
        assert!(rsp.contains("<image omitted>"));
        assert!(!rsp.contains(base64));
        assert!(!rsp.contains(&uri));
    }

    #[test]
    fn screenshots_enabled_require_image_evidence_to_protect_data_fields() {
        let exact = "EXACT-SECRET-SENTINEL-123456";
        let image_b64 = "QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVphAIzaQUJD";
        let body = format!(
            concat!(
                "{{",
                "\"secretSource\":{{\"type\":\"base64\",\"data\":\"{exact}\"}},",
                "\"patternSource\":{{\"data\":\"sk-live-abc123SENTINEL\"}},",
                "\"inlineNoMime\":{{\"data\":\"AIzaNotAnImageSENTINEL\"}},",
                "\"inlineWrongMime\":{{\"mime_type\":\"application/json\",\"data\":\"{exact}\"}},",
                "\"inlineCamelWrongMime\":{{\"mimeType\":\"text/plain\",\"data\":\"AIzaTextPlainSENTINEL\"}},",
                "\"validImage\":{{\"source\":{{\"type\":\"base64\",\"media_type\":\"image/png\",\"data\":\"{image_b64}\"}}}}",
                "}}"
            ),
            exact = exact,
            image_b64 = image_b64
        );
        let trace = Trace::new();
        trace.set_options(true, true, 30);
        let mut request = req("generate", "custom", Some(body));
        request.secret = Some(exact.to_string());
        trace.record(
            request,
            outcome(Some(
                format!(
                    "{{\"source\":{{\"data\":\"{exact}\"}},\"inline_data\":{{\"data\":\"sk-live-response123\"}}}}"
                ),
            )),
        );
        let snap = trace.snapshot();
        let entry = &snap.entries[0];
        assert!(entry.image_included);
        let rb = entry.request_body.as_deref().unwrap();
        assert!(rb.contains(image_b64), "valid image payload lost: {rb}");
        assert!(!rb.contains(exact), "exact secret leaked: {rb}");
        assert!(!rb.contains("sk-live-abc123SENTINEL"), "pattern secret leaked: {rb}");
        assert!(!rb.contains("AIzaNotAnImageSENTINEL"), "non-image AIza leaked: {rb}");
        assert!(!rb.contains("AIzaTextPlainSENTINEL"), "text mime AIza leaked: {rb}");
        assert!(rb.contains("<redacted>"));
        let rsp = entry.response_body.as_deref().unwrap();
        assert!(!rsp.contains(exact), "response exact secret leaked: {rsp}");
        assert!(!rsp.contains("sk-live-response123"), "response pattern secret leaked: {rsp}");
        assert!(rsp.contains("<redacted>"));
        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in [
            exact,
            "sk-live-abc123SENTINEL",
            "AIzaNotAnImageSENTINEL",
            "AIzaTextPlainSENTINEL",
            "sk-live-response123",
        ] {
            assert!(!serialized.contains(leaked), "snapshot leaked {leaked}: {serialized}");
        }
    }

    #[test]
    fn placeholder_tokens_do_not_collide_with_secret_substrings() {
        let secret = "CUEIMAGEPROTECTED";
        assert!(secret.len() >= 8);
        let image = "data:image/png;base64,QUJDREVGR0g=";
        let body = format!("{{\"note\":\"{secret}\",\"image\":\"{image}\"}}");
        let trace = Trace::new();
        trace.set_options(true, true, 30);
        let mut request = req("generate", "custom", Some(body));
        request.secret = Some(secret.to_string());
        trace.record(
            request,
            outcome(Some(
                r#"{"source":{"media_type":"image/png","data":"QUJDREVGR0g="}}"#.into(),
            )),
        );
        let snap = trace.snapshot();
        let entry = &snap.entries[0];
        assert!(entry.image_included);
        let rb = entry.request_body.as_deref().unwrap();
        assert!(rb.contains(image), "image payload lost: {rb}");
        assert!(!rb.contains(secret), "secret leaked: {rb}");
        assert!(rb.contains("<redacted>"));
        let rsp = entry.response_body.as_deref().unwrap();
        assert!(rsp.contains("QUJDREVGR0g="));
        assert!(rsp.contains("image/png"));
    }

    #[test]
    fn image_omission_before_truncation_and_option_flip_inflight() {
        let trace = Trace::with_limits(
            100,
            MAX_TOTAL_BYTES,
            80,
            MAX_SCREENSHOT_BODY_BYTES,
            MAX_SCREENSHOT_ENTRIES,
        );
        trace.set_options(true, false, 30);
        let big = "A".repeat(300);
        let body = format!(
            "{{\"img\":\"data:image/png;base64,{big}\",\"text\":\"KEEP-ME-AFTER\"}}"
        );
        trace.record(
            req("generate", "custom", Some(body)),
            outcome(Some("ok".into())),
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert!(!e.request_truncated);
        let rb = e.request_body.as_deref().unwrap();
        assert!(rb.contains("KEEP-ME-AFTER"));
        assert!(rb.contains("<image omitted>"));
        assert!(!rb.contains("AAAA"));

        let trace = Trace::new();
        trace.set_options(true, true, 30);
        let attempt = trace
            .begin(req(
                "generate",
                "custom",
                Some("{\"image\":\"data:image/png;base64,QUJD\"}".into()),
            ))
            .unwrap();
        trace.set_options(true, false, 30);
        trace.finish(
            attempt,
            outcome(Some(
                "{\"source\":{\"data\":\"QUJDREVGRw==\"},\"text\":\"kept\"}".into(),
            )),
        );
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 1);
        let e = &snap.entries[0];
        assert!(!e.image_included);
        let rb = e.request_body.as_deref().unwrap();
        assert!(rb.contains("<image omitted>"));
        assert!(!rb.contains("data:image"));
        assert!(!rb.contains("QUJD"));
        let rsp = e.response_body.as_deref().unwrap();
        assert!(rsp.contains("<image omitted>"));
        assert!(!rsp.contains("QUJDREVGRw=="));
        assert!(rsp.contains("kept"));

        let mut cloned = snap.entries[0].clone();
        strip_entry_images(&mut cloned);
        assert!(!cloned.image_included);
    }

    #[test]
    fn screenshot_entries_capped_at_five_keeping_text_entries() {
        let trace = Trace::new();
        trace.set_options(true, true, 30);
        for i in 1..=6 {
            let body = format!("{{\"image\":\"data:image/png;base64,IMG{i}\"}}");
            trace.record(
                req("generate", "custom", Some(body)),
                outcome(Some("ok".into())),
            );
        }
        trace.record(
            req("generate", "custom", Some("plain-text".into())),
            outcome(Some("ok".into())),
        );
        let image = "{\"image\":\"data:image/png;base64,IMG8\"}";
        trace.record(
            req("generate", "custom", Some(image.into())),
            outcome(Some("ok".into())),
        );
        let snap = trace.snapshot();
        assert_eq!(
            snap.entries.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![8, 7, 6, 5, 4, 3]
        );
        assert_eq!(
            snap.entries.iter().filter(|e| e.image_included).count(),
            MAX_SCREENSHOT_ENTRIES
        );
        let text_entry = snap.entries.iter().find(|e| e.seq == 7).unwrap();
        assert!(!text_entry.image_included);
        assert_eq!(text_entry.request_body.as_deref(), Some("plain-text"));
    }

    #[test]
    fn concurrent_record_snapshot_clear_no_panic_and_ordered() {
        let trace = Arc::new(Trace::new());
        trace.set_options(true, false, 100);
        let mut workers = Vec::new();
        for t in 0..4 {
            let trace = Arc::clone(&trace);
            workers.push(thread::spawn(move || {
                for i in 0..30 {
                    trace.record(
                        req("generate", "custom", Some(format!("t{t}-i{i}"))),
                        outcome(Some("ok".into())),
                    );
                }
            }));
        }
        let reader = {
            let trace = Arc::clone(&trace);
            thread::spawn(move || {
                for _ in 0..100 {
                    let snap = trace.snapshot();
                    assert!(snap.total_bytes <= MAX_TOTAL_BYTES);
                    assert!(snap.entries.len() <= snap.max_entries);
                    assert!(snap.entries.windows(2).all(|w| w[0].seq > w[1].seq));
                }
            })
        };
        for w in workers {
            w.join().unwrap();
        }
        reader.join().unwrap();
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 100);
        assert_eq!(snap.entries.first().unwrap().seq, 120);
        assert_eq!(snap.entries.last().unwrap().seq, 21);
        assert!(snap.entries.windows(2).all(|w| w[0].seq > w[1].seq));
        assert!(snap.total_bytes <= MAX_TOTAL_BYTES);

        let clearer = {
            let trace = Arc::clone(&trace);
            thread::spawn(move || {
                for i in 0..40 {
                    if i % 3 == 0 {
                        trace.clear();
                    }
                    trace.record(req("models", "custom", None), outcome(None));
                }
            })
        };
        let snapshotter = {
            let trace = Arc::clone(&trace);
            thread::spawn(move || {
                for _ in 0..100 {
                    let snap = trace.snapshot();
                    assert!(snap.entries.windows(2).all(|w| w[0].seq > w[1].seq));
                    assert!(snap.entries.len() <= snap.max_entries);
                    assert!(snap.total_bytes <= MAX_TOTAL_BYTES);
                }
            })
        };
        clearer.join().unwrap();
        snapshotter.join().unwrap();
        for _ in 0..2 {
            trace.record(req("generate", "custom", None), outcome(None));
        }
        let snap = trace.snapshot();
        assert!(snap.entries.len() >= 2);
        assert!(snap.entries.windows(2).all(|w| w[0].seq > w[1].seq));
    }

    #[test]
    fn poisoned_mutex_recovers() {
        let trace = Trace::new();
        trace.set_options(true, false, 30);
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _guard = trace.state.lock().unwrap();
            panic!("poison trace mutex");
        }));
        assert!(trace.state.is_poisoned());
        trace.set_options(true, false, 30);
        trace.record(req("generate", "custom", None), outcome(Some("ok".into())));
        assert_eq!(trace.snapshot().entries.len(), 1);
        trace.clear();
        assert!(trace.snapshot().entries.is_empty());
    }

    #[test]
    fn truncated_raw_base64_bodies_fail_closed_and_count_as_screenshots() {
        let trace = Trace::with_limits(
            100,
            MAX_TOTAL_BYTES,
            128,
            256,
            MAX_SCREENSHOT_ENTRIES,
        );
        trace.set_options(true, true, 30);
        let anthropic_b64 = "AQID".repeat(400);
        let google_b64 = "BAUG".repeat(400);
        let sse_b64 = "BwgJ".repeat(400);
        let anthropic = format!(
            "{{\"messages\":[{{\"content\":[{{\"type\":\"image\",\"source\":{{\"type\":\"base64\",\"media_type\":\"image/png\",\"data\":\"{anthropic_b64}\"}}}}]}}]}}"
        );
        let google = format!(
            "{{\"candidates\":[{{\"content\":{{\"parts\":[{{\"inline_data\":{{\"mime_type\":\"image/png\",\"data\":\"{google_b64}\"}}}}]}}}}]}}"
        );
        let sse = format!(
            "data: {{\"type\":\"content_block_start\",\"content_block\":{{\"type\":\"image\",\"source\":{{\"type\":\"base64\",\"media_type\":\"image/png\",\"data\":\"{sse_b64}\"}}}}}}\n\n"
        );
        trace.record(
            req("generate", "custom", Some(anthropic.clone())),
            outcome(Some(google.clone())),
        );
        trace.record(req("stream", "custom", Some(sse.clone())), outcome(Some(sse.clone())));
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 2);
        for entry in &snap.entries {
            assert!(entry.image_included);
            assert!(entry.request_truncated);
            assert!(entry.response_truncated);
            let rb = entry.request_body.as_deref().unwrap();
            let rsp = entry.response_body.as_deref().unwrap();
            assert!(rb.len() <= 256);
            assert!(rsp.len() <= 256);
            assert!(rb.contains("AQID") || rb.contains("BwgJ"));
            assert!(rsp.contains("BAUG") || rsp.contains("BwgJ"));
        }
        for _ in 0..MAX_SCREENSHOT_ENTRIES {
            trace.record(req("generate", "custom", Some(anthropic.clone())), outcome(None));
        }
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), MAX_SCREENSHOT_ENTRIES);
        assert!(snap.entries.iter().all(|e| e.image_included));

        trace.set_options(true, false, 30);
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), MAX_SCREENSHOT_ENTRIES);
        for entry in &snap.entries {
            assert!(!entry.image_included);
            for body in [
                entry.request_body.as_deref(),
                entry.response_body.as_deref(),
            ]
            .into_iter()
            .flatten()
            {
                assert!(body.len() <= 128);
                assert_eq!(body, "<image omitted>");
            }
        }
        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in ["AQID", "BAUG", "BwgJ", "base64", "data:image"] {
            assert!(!serialized.contains(leaked), "leaked {leaked}: {serialized}");
        }
    }

    #[test]
    fn inflight_finish_after_disabling_screenshots_scrubs_truncated_raw_base64() {
        let trace = Trace::with_limits(100, MAX_TOTAL_BYTES, 128, 256, 5);
        trace.set_options(true, true, 30);
        let b64 = "ZGVm".repeat(500);
        let request_body = format!(
            "{{\"source\":{{\"type\":\"base64\",\"media_type\":\"image/png\",\"data\":\"{b64}\"}}}}"
        );
        let response_body = format!(
            "data: {{\"inline_data\":{{\"mime_type\":\"image/png\",\"data\":\"{b64}\"}}}}\n\n"
        );
        let attempt = trace
            .begin(req("stream", "custom", Some(request_body)))
            .unwrap();
        trace.set_options(true, false, 30);
        trace.finish(attempt, outcome(Some(response_body)));
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 1);
        let e = &snap.entries[0];
        assert!(!e.image_included);
        assert!(e.request_truncated);
        for body in [
            e.request_body.as_deref().unwrap(),
            e.response_body.as_deref().unwrap(),
        ] {
            assert_eq!(body, "<image omitted>");
            assert!(body.len() <= 128);
            assert!(!body.contains("ZGVm"));
        }
        let serialized = serde_json::to_string(&snap).unwrap();
        assert!(!serialized.contains("ZGVm"));
        assert!(!serialized.contains("base64"));
    }

    #[test]
    fn non_body_strings_scrub_images() {
        let trace = Trace::new();
        trace.set_options(true, false, 30);
        let data_uri = "data:image/png;base64,QUJDREVGRw==";
        let escaped_data_uri = "data:image\\/png;base64,QUJDREVGRw==";
        let raw_source =
            r#"{"source":{"type":"base64","media_type":"image/png","data":"R09PR0xEQVRB"}}"#;
        let inline =
            r#"{"inline_data":{"mime_type":"image/png","data":"SU5MSU5FREFUQQ=="}}"#;
        trace.record(
            TraceRequest {
                kind: "generate",
                preset: format!("preset-{data_uri}"),
                model: format!("model-{raw_source}"),
                api: format!("api-{inline}"),
                method: "POST",
                url: format!("https://api.example.com/v1/{data_uri}/messages?x=1"),
                headers: vec![
                    ("User-Agent".to_string(), format!("Cue/{data_uri}")),
                    ("Accept".to_string(), format!("application/json {raw_source}")),
                    (
                        "anthropic-version".to_string(),
                        format!("2023-06-01 {inline}"),
                    ),
                    ("Content-Type".to_string(), "application/json".to_string()),
                    (
                        "X-Empty-Auth".to_string(),
                        escaped_data_uri.to_string(),
                    ),
                ],
                body: None,
                secret: None,
            },
            TraceOutcome {
                status: Some(500),
                response_body: None,
                error: Some(format!(
                    "upstream failed {data_uri} and {escaped_data_uri} and {raw_source} {inline} token=secret123"
                )),
                truncated: false,
            },
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert_eq!(e.url, "https://api.example.com/v1/<image omitted>");
        assert!(!e.preset.contains("data:image"));
        assert!(e.preset.contains("<image omitted>"));
        assert_eq!(e.model, "<image omitted>");
        assert_eq!(e.api, "<image omitted>");
        let user_agent = header_value(&e.request_headers, "user-agent").unwrap();
        assert!(!user_agent.contains("data:image"));
        assert!(user_agent.contains("<image omitted>"));
        let accept = header_value(&e.request_headers, "accept").unwrap();
        assert_eq!(accept, "<image omitted>");
        let version = header_value(&e.request_headers, "anthropic-version").unwrap();
        assert_eq!(version, "<image omitted>");
        assert_eq!(
            header_value(&e.request_headers, "content-type"),
            Some("application/json")
        );
        assert_eq!(e.error.as_deref(), Some("<image omitted>"));

        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in [
            "data:image",
            "QUJDREVGRw",
            "R09PR0xEQVRB",
            "SU5MSU5FREFUQQ",
            "R09PR0xE",
            "SU5MSU5F",
            "secret123",
        ] {
            assert!(!serialized.contains(leaked), "leaked {leaked}: {serialized}");
        }

        trace.record(
            TraceRequest {
                kind: "generate",
                preset: "custom".into(),
                model: "model-1".into(),
                api: "chat".into(),
                method: "POST",
                url: format!("https://api.example.com/v1/{raw_source}?x=1"),
                headers: vec![(
                    "User-Agent".to_string(),
                    escaped_data_uri.to_string(),
                )],
                body: None,
                secret: None,
            },
            outcome(None),
        );
        let snap = trace.snapshot();
        let second = &snap.entries[0];
        assert_eq!(second.url, "<image omitted>");
        assert_eq!(
            header_value(&second.request_headers, "user-agent"),
            Some("<image omitted>")
        );
        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in ["data:image", "QUJDREVGRw", "R09PR0xEQVRB"] {
            assert!(!serialized.contains(leaked), "leaked {leaked}: {serialized}");
        }

        let mut entry = second.clone();
        entry.url = format!("https://x/{data_uri}");
        entry.preset = format!("p-{raw_source}");
        entry.model = format!("m-{inline}");
        entry.api = format!("a-{escaped_data_uri}");
        entry.request_headers[0].value = format!("h-{data_uri}");
        entry.response_body = Some(format!("body-{raw_source}"));
        entry.error = Some(format!("err-{inline}"));
        entry.image_included = true;
        strip_entry_images(&mut entry);
        assert!(!entry.image_included);
        for text in [
            entry.url.as_str(),
            entry.preset.as_str(),
            entry.model.as_str(),
            entry.api.as_str(),
            entry.request_headers[0].value.as_str(),
            entry.response_body.as_deref().unwrap(),
            entry.error.as_deref().unwrap(),
        ] {
            for leaked in [
                "data:image",
                "QUJDREVGRw",
                "R09PR0xEQVRB",
                "SU5MSU5FREFUQQ",
            ] {
                assert!(!text.contains(leaked), "leaked {leaked} in {text}");
            }
        }
    }

    #[test]
    fn json_escaped_secrets_and_tokens_are_redacted() {
        let secret = "SENTINEL/\"\\KEY-123456";
        let encoded = serde_json::to_string(secret).unwrap();
        let inner = &encoded[1..encoded.len() - 1];
        let escaped = inner
            .replacen('/', "\\/", 1)
            .replacen('S', "\\u0053", 1);
        let valid_body = format!("{{\"note\":\"{escaped}\",\"text\":\"after\"}}");

        for include_screenshots in [false, true] {
            let trace = Trace::new();
            trace.set_options(true, include_screenshots, 30);
            trace.record(
                TraceRequest {
                    kind: "generate",
                    preset: "custom".into(),
                    model: "model-1".into(),
                    api: "chat".into(),
                    method: "POST",
                    url: "https://api.example.com/v1/chat".into(),
                    headers: vec![("Content-Type".into(), "application/json".into())],
                    body: Some(valid_body.clone()),
                    secret: Some(secret.to_string()),
                },
                outcome(Some(valid_body.clone())),
            );
            let snap = trace.snapshot();
            let e = &snap.entries[0];
            let rb = e.request_body.as_deref().unwrap();
            let rsp = e.response_body.as_deref().unwrap();
            assert!(!rb.contains(secret));
            assert!(!rb.contains("SENTINEL"));
            assert!(!rb.contains("KEY-123456"));
            assert!(rb.contains("<redacted>"));
            assert!(rb.contains("after"));
            assert!(!rsp.contains(secret));
            assert!(!rsp.contains("SENTINEL"));
            assert!(rsp.contains("<redacted>"));
            let serialized = serde_json::to_string(&snap).unwrap();
            assert!(!serialized.contains("SENTINEL"));
            assert!(!serialized.contains("KEY-123456"));
        }

        let traceless = Trace::new();
        traceless.set_options(true, false, 30);
        let body_with_image_and_secret = format!(
            "{{\"note\":\"{escaped}\",\"source\":{{\"type\":\"base64\",\"media_type\":\"image/png\",\"data\":\"QUJDRA==\"}},\"token\":\"\\u0073k-abc123\"}}"
        );
        let mut traceless_request = req("generate", "custom", Some(body_with_image_and_secret));
        traceless_request.secret = Some(secret.to_string());
        traceless.record(
            traceless_request,
            outcome(Some(
                r#"{"a":"\u0073k-abc123","b":"sk-\u0061zzz999","c":"AIza\u0051QQ999","d":"Bearer \u0074ok999"}"#
                    .into(),
            )),
        );
        let snap = traceless.snapshot();
        let e = &snap.entries[0];
        let rb = e.request_body.as_deref().unwrap();
        assert!(!rb.contains("SENTINEL"));
        assert!(!rb.contains("KEY-123456"));
        assert!(!rb.contains("sk-abc123"));
        assert!(rb.contains("<redacted>"));
        assert!(rb.contains("<image omitted>"));
        assert!(!rb.contains("QUJDRA=="));
        let rsp = e.response_body.as_deref().unwrap();
        for leaked in ["abc123", "zzz999", "QQQ999", "tok999", "sk-", "AIza"] {
            assert!(!rsp.contains(leaked), "leaked {leaked}: {rsp}");
        }
        assert!(rsp.contains("<redacted>"));
        assert!(rsp.contains("Bearer <redacted>"));
        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in [
            "SENTINEL",
            "KEY-123456",
            "abc123",
            "zzz999",
            "QQQ999",
            "tok999",
        ] {
            assert!(!serialized.contains(leaked), "leaked {leaked}: {serialized}");
        }

        let truncated = Trace::new();
        truncated.set_options(true, false, 30);
        let malformed = format!("{{\"error\":\"{escaped}\",\"tail\":\"{escaped}");
        let mut malformed_request = req("generate", "custom", Some(malformed));
        malformed_request.secret = Some(secret.to_string());
        truncated.record(
            malformed_request,
            TraceOutcome {
                status: Some(502),
                response_body: None,
                error: Some(format!("upstream failed {{\"message\":\"{escaped}\"}}")),
                truncated: false,
            },
        );
        let snap = truncated.snapshot();
        let e = &snap.entries[0];
        let rb = e.request_body.as_deref().unwrap();
        assert!(!rb.contains("SENTINEL"));
        assert!(!rb.contains("KEY-123456"));
        assert!(!rb.contains(secret));
        assert!(rb.contains("<redacted>"));
        let error = e.error.as_deref().unwrap();
        assert!(!error.contains("SENTINEL"));
        assert!(!error.contains("KEY-123456"));
        assert!(!error.contains(secret));
        assert!(error.contains("<redacted>"));
        let serialized = serde_json::to_string(&snap).unwrap();
        assert!(!serialized.contains("SENTINEL"));
        assert!(!serialized.contains("KEY-123456"));
    }

    #[test]
    fn escaped_marker_keys_and_nested_json_images_scrubbed_and_counted() {
        let nested_body = |i: usize| {
            let inner = format!(
                "{{\"source\":{{\"type\":\"base64\",\"media_type\":\"image/png\",\"data\":\"QUJDREVGRw=={}\"}}}}",
                i
            );
            serde_json::json!({"tool_input": inner, "n": i}).to_string()
        };
        let trace = Trace::with_limits(100, MAX_TOTAL_BYTES, 4096, 1024, 2);
        trace.set_options(true, true, 30);
        for i in 0..3 {
            trace.record(
                req("generate", "custom", Some(nested_body(i))),
                outcome(None),
            );
        }
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 2);
        assert_eq!(
            snap.entries.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![3, 2]
        );
        assert!(snap.entries.iter().all(|e| e.image_included));
        trace.set_options(true, false, 30);
        let snap = trace.snapshot();
        for e in &snap.entries {
            assert!(!e.image_included);
            let rb = e.request_body.as_deref().unwrap();
            assert!(rb.contains("tool_input"));
            assert!(rb.contains("<image omitted>"));
            assert!(!rb.contains("QUJDREVGRw"));
        }
        assert!(!serde_json::to_string(&snap)
            .unwrap()
            .contains("QUJDREVGRw"));

        let off = Trace::new();
        off.set_options(true, false, 30);
        off.record(
            req("generate", "custom", Some(nested_body(9))),
            outcome(Some(nested_body(10))),
        );
        let snap = off.snapshot();
        let e = &snap.entries[0];
        assert!(!e.image_included);
        for body in [
            e.request_body.as_deref().unwrap(),
            e.response_body.as_deref().unwrap(),
        ] {
            assert!(body.contains("tool_input"));
            assert!(body.contains("<image omitted>"));
            assert!(!body.contains("QUJDREVGRw"));
        }
        assert!(!serde_json::to_string(&snap)
            .unwrap()
            .contains("QUJDREVGRw"));

        let trace = Trace::with_limits(100, MAX_TOTAL_BYTES, 128, 256, 2);
        trace.set_options(true, true, 30);
        let b64 = "QUJD".repeat(400);
        let escaped_keys = format!(
            "{{\"\\u0073ource\":{{\"type\":\"base64\",\"\\u0064ata\":\"{b64}\"}}}}"
        );
        let escaped_nested = format!(r#"prefix {{\"source\":{{\"data\":\"{b64}\"}}}}"#);
        let short_escaped_nested = r#"upstream {\"source\":{\"data\":\"R09PR0xEQVRB\"}}"#;
        trace.record(
            req("generate", "custom", Some(escaped_keys.clone())),
            outcome(Some(escaped_nested.clone())),
        );
        trace.record(
            req("generate", "custom", Some(short_escaped_nested.into())),
            outcome(None),
        );
        trace.record(
            req("generate", "custom", Some(escaped_nested.clone())),
            outcome(Some(escaped_keys.clone())),
        );
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 2);
        assert_eq!(
            snap.entries.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![3, 2]
        );
        assert!(snap.entries.iter().all(|e| e.image_included));
        assert!(snap.entries.iter().any(|e| !e.request_truncated));
        trace.set_options(true, false, 30);
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 2);
        for e in &snap.entries {
            assert!(!e.image_included);
            for body in [
                e.request_body.as_deref(),
                e.response_body.as_deref(),
            ]
            .into_iter()
            .flatten()
            {
                assert!(body.len() <= 128);
                assert_eq!(body, "<image omitted>");
            }
        }
        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in ["QUJD", "R09PR0xEQVRB", "base64"] {
            assert!(!serialized.contains(leaked), "leaked {leaked}: {serialized}");
        }
    }

    #[test]
    fn escaped_data_uris_and_single_quoted_source_data_scrubbed() {
        let trace = Trace::new();
        trace.set_options(true, false, 30);
        let uri_escaped_a = "data:im\\u0061ge/png;base64,QUJDREVGRw==";
        let uri_escaped_b = "data\\u003aimage/png;base64,R09PR0xEQVRB";
        let json_body = format!(
            r#"{{"a":"{}","b":"{}"}}"#,
            "data:im\\u0061ge/png;base64,SU5MSU5F",
            "data\\u003aimage/png;base64,Qk9EWQ=="
        );
        trace.record(
            TraceRequest {
                kind: "generate",
                preset: "custom".into(),
                model: "model-1".into(),
                api: "chat".into(),
                method: "POST",
                url: format!("https://api.example.com/v1/{uri_escaped_a}/messages?k=v"),
                headers: vec![
                    ("User-Agent".into(), format!("ua {uri_escaped_a}")),
                    ("Accept".into(), format!("acc {uri_escaped_b}")),
                ],
                body: Some(json_body.clone()),
                secret: None,
            },
            TraceOutcome {
                status: Some(200),
                response_body: Some(json_body),
                error: Some(format!("err {uri_escaped_a} {uri_escaped_b}")),
                truncated: false,
            },
        );
        let snap = trace.snapshot();
        let e = &snap.entries[0];
        assert_eq!(e.url, "https://api.example.com/v1/<image omitted>");
        assert_eq!(
            header_value(&e.request_headers, "user-agent"),
            Some("ua <image omitted>")
        );
        assert_eq!(
            header_value(&e.request_headers, "accept"),
            Some("acc <image omitted>")
        );
        assert_eq!(
            e.error.as_deref(),
            Some("err <image omitted> <image omitted>")
        );
        for body in [
            e.request_body.as_deref().unwrap(),
            e.response_body.as_deref().unwrap(),
        ] {
            assert!(body.contains("<image omitted>"));
            assert!(!body.contains("data:image"));
            assert!(!body.contains("SU5MSU5F"));
            assert!(!body.contains("Qk9EWQ"));
        }
        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in [
            "data:image",
            "QUJDREVGRw",
            "R09PR0xEQVRB",
            "SU5MSU5F",
            "Qk9EWQ",
        ] {
            assert!(!serialized.contains(leaked), "leaked {leaked}: {serialized}");
        }

        let single = "{'source': {'data': 'QUJDREVGRw=='}}";
        trace.record(
            TraceRequest {
                kind: "generate",
                preset: "custom".into(),
                model: "model-1".into(),
                api: "chat".into(),
                method: "POST",
                url: "https://api.example.com/v1/chat".into(),
                headers: vec![
                    ("User-Agent".into(), format!("ua {single}")),
                    ("Accept".into(), format!("acc {single}")),
                ],
                body: Some(single.to_string()),
                secret: None,
            },
            TraceOutcome {
                status: Some(400),
                response_body: Some(single.to_string()),
                error: Some(format!("upstream said {single}")),
                truncated: false,
            },
        );
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 2);
        let e = &snap.entries[0];
        assert_eq!(e.request_body.as_deref(), Some("<image omitted>"));
        assert_eq!(e.response_body.as_deref(), Some("<image omitted>"));
        assert_eq!(e.error.as_deref(), Some("<image omitted>"));
        assert_eq!(
            header_value(&e.request_headers, "user-agent"),
            Some("<image omitted>")
        );
        assert_eq!(
            header_value(&e.request_headers, "accept"),
            Some("<image omitted>")
        );
        assert!(!e.image_included);
        assert!(!serde_json::to_string(&snap)
            .unwrap()
            .contains("QUJDREVGRw"));

        let on = Trace::with_limits(
            100,
            MAX_TOTAL_BYTES,
            MAX_BODY_BYTES,
            MAX_SCREENSHOT_BODY_BYTES,
            1,
        );
        on.set_options(true, true, 30);
        let json_escaped_uri_body =
            r#"{"a":"data:im\u0061ge/png;base64,SU5MSU5F"}"#.to_string();
        let sse_escaped_uri_body =
            r#"data: {"a":"data\u003aimage/png;base64,Qk9EWQ=="}"#.to_string();
        on.record(
            req(
                "generate",
                "custom",
                Some(json_escaped_uri_body.clone()),
            ),
            outcome(Some(sse_escaped_uri_body.clone())),
        );
        on.record(
            req("stream", "custom", Some(sse_escaped_uri_body)),
            outcome(None),
        );
        let snap = on.snapshot();
        assert_eq!(snap.entries.len(), 1);
        assert!(snap.entries[0].image_included);
        assert_eq!(snap.entries[0].seq, 2);
        on.set_options(true, false, 30);
        let snap = on.snapshot();
        assert!(!snap.entries[0].image_included);
        let serialized = serde_json::to_string(&snap).unwrap();
        for leaked in ["SU5MSU5F", "Qk9EWQ", "data:image"] {
            assert!(!serialized.contains(leaked), "leaked {leaked}: {serialized}");
        }
    }

    #[test]
    fn double_escaped_secrets_and_nested_json_strings_redacted() {
        let secret = "SECRET-TOKEN-123456";
        let nested_inner = "{\"api\":\"\\u0053ECRET-TOKEN-123456\",\"tok\":\"\\u0073k-abc123\",\"plain\":\"SECRET-TOKEN-123456\"}";
        let outer = serde_json::json!({"tool_input": nested_inner}).to_string();
        let plain_inner = r#"{"secret":"SECRET-TOKEN-123456","tok":"sk-abc123"}"#;
        let plain_outer = serde_json::json!({"tool_input": plain_inner}).to_string();
        for include_screenshots in [false, true] {
            let trace = Trace::new();
            trace.set_options(true, include_screenshots, 30);
            let mut request = req("generate", "custom", Some(outer.clone()));
            request.secret = Some(secret.to_string());
            trace.record(request, outcome(Some(plain_outer.clone())));
            let snap = trace.snapshot();
            let e = &snap.entries[0];
            for body in [
                e.request_body.as_deref().unwrap(),
                e.response_body.as_deref().unwrap(),
            ] {
                assert!(!body.contains(secret));
                assert!(!body.contains("abc123"));
                assert!(!body.contains("\\u0053ECRET"));
                assert!(body.contains("<redacted>"));
            }
            let serialized = serde_json::to_string(&snap).unwrap();
            assert!(!serialized.contains(secret));
            assert!(!serialized.contains("abc123"));
        }

        let trace = Trace::new();
        trace.set_options(true, false, 30);
        let sse_double =
            r#"data: {"api":"\\u0053ECRET-TOKEN-123456","tok":"\\u0073k-abc123"}"#;
        let unquoted_double = r#"err \\u0053ECRET-TOKEN-123456 \\u0073k-abc123"#;
        for response in [sse_double, unquoted_double] {
            let mut request = req("stream", "custom", None);
            request.secret = Some(secret.to_string());
            trace.record(request, outcome(Some(response.to_string())));
        }
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 2);
        for e in &snap.entries {
            let body = e.response_body.as_deref().unwrap();
            assert!(!body.contains(secret));
            assert!(!body.contains("abc123"));
            assert!(body.contains("<redacted>"));
        }
        let serialized = serde_json::to_string(&snap).unwrap();
        assert!(!serialized.contains(secret));
        assert!(!serialized.contains("abc123"));
    }

    #[test]
    fn enabled_and_attempt_body_limit_follow_options() {
        let trace = Trace::new();
        assert!(!trace.is_enabled());
        trace.set_options(true, false, 30);
        assert!(trace.is_enabled());
        let attempt = trace.begin(req("stream", "custom", None)).unwrap();
        assert_eq!(attempt.body_limit(), MAX_BODY_BYTES);
        trace.set_options(true, true, 30);
        let attempt = trace.begin(req("stream", "custom", None)).unwrap();
        assert_eq!(attempt.body_limit(), MAX_SCREENSHOT_BODY_BYTES);
        trace.set_options(false, false, 30);
        assert!(!trace.is_enabled());
    }
}
