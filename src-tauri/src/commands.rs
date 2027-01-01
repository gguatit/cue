use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use serde::Deserialize;
use tauri::State;

pub struct RawCapture {
    pub data: Vec<u8>,
    pub w: u32,
    pub h: u32,
    pub cursor: (i32, i32),
    pub monitor: crate::capture::MonitorRect,
    pub view: crate::capture::MonitorRect,
    pub cropped: bool,
    pub at: std::time::Instant,
}

pub struct AppState {
    pub tray: Mutex<Option<tauri::tray::TrayIcon>>,
    pub menu: Mutex<Option<MenuHandles>>,
    pub http: reqwest::Client,
    pub capture_in_flight: AtomicBool,
    pub last_capture: Mutex<Option<(i32, i32, crate::capture::MonitorRect)>>,
    pub pre_capture: Mutex<Option<RawCapture>>,
    pub pre_capture_crop: AtomicBool,
    pub cancel: tokio::sync::watch::Sender<u64>,
    pub content_protection: AtomicBool,
    pub overlay_state: Mutex<OverlayDelivery>,
    pub tray_visible: AtomicBool,
    pub cue_air: Mutex<Option<crate::air::AirServer>>,
    pub air_control: Mutex<()>,
    pub ai_trace: crate::trace::Trace,
}

#[derive(Default)]
pub struct OverlayDelivery {
    ready: bool,
    pending: Option<serde_json::Value>,
    pending_hide: Option<(u64, u64)>,
}

impl Default for AppState {
    fn default() -> Self {
        let (cancel, _) = tokio::sync::watch::channel(0u64);
        Self {
            tray: Mutex::new(None),
            menu: Mutex::new(None),
            http: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(60))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .expect("http client"),
            capture_in_flight: AtomicBool::new(false),
            last_capture: Mutex::new(None),
            pre_capture: Mutex::new(None),
            pre_capture_crop: AtomicBool::new(false),
            cancel,
            content_protection: AtomicBool::new(true),
            overlay_state: Mutex::new(OverlayDelivery::default()),
            tray_visible: AtomicBool::new(true),
            cue_air: Mutex::new(None),
            air_control: Mutex::new(()),
            ai_trace: crate::trace::Trace::new(),
        }
    }
}

fn next_generation(value: u64) -> u64 {
    value.wrapping_add(1)
}

async fn wait_cancel(rx: &mut tokio::sync::watch::Receiver<u64>, mine: u64) {
    loop {
        if *rx.borrow() != mine {
            return;
        }
        if rx.changed().await.is_err() {
            return;
        }
    }
}

#[tauri::command]
pub fn cancel_answer(state: tauri::State<'_, AppState>) {
    state.cancel.send_modify(|value| *value = next_generation(*value));
}

#[tauri::command]
pub fn clear_clipboard() -> Result<(), String> {
    use ::windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard};
    unsafe {
        if OpenClipboard(None).is_err() {
            return Err("clipboard".into());
        }
        let ok = EmptyClipboard().is_ok();
        let _ = CloseClipboard();
        if ok { Ok(()) } else { Err("clipboard".into()) }
    }
}

struct FlagGuard<'a>(&'a AtomicBool);

impl Drop for FlagGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

#[derive(Clone, Debug, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Verification {
    pub matched: bool,
    pub candidates_matched: bool,
    pub secondary: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn provider_key(preset: &str, base_url: &str) -> Result<String, String> {
    match crate::secrets::get_key(preset)? {
        Some(key) => Ok(key),
        None if crate::ai::key_may_be_empty(preset, base_url) => Ok(String::new()),
        None => Err("no_key".into()),
    }
}

fn verify_provider<'a>(
    preset: &'a str,
    base_url: &'a str,
    model: &'a str,
    key: &'a str,
    protocol: Option<crate::ai::Api>,
    prompts: Option<&'a crate::ai::PromptOverrides>,
    trace: Option<&'a crate::trace::Trace>,
) -> crate::ai::Provider<'a> {
    // Extra JSON is tuned for the primary model's protocol. Applying it to a
    // verifier on another protocol can make the request invalid (for example,
    // max_tokens on the Responses API).
    crate::ai::Provider {
        preset,
        base_url,
        model,
        extra: "",
        key,
        protocol,
        prompts,
        trace,
    }
}

#[derive(Debug)]
struct FallbackProfile {
    preset: String,
    base_url: String,
    model: String,
    key: String,
    protocol: Option<crate::ai::Api>,
}

impl FallbackProfile {
    fn provider<'a>(
        &'a self,
        prompts: Option<&'a crate::ai::PromptOverrides>,
        trace: Option<&'a crate::trace::Trace>,
    ) -> crate::ai::Provider<'a> {
        crate::ai::Provider {
            preset: &self.preset,
            base_url: &self.base_url,
            model: &self.model,
            extra: "",
            key: &self.key,
            protocol: self.protocol,
            prompts,
            trace,
        }
    }
}

fn resolve_fallback_profile(
    preset: &str,
    base_url: &str,
    model: &str,
    local_only: bool,
    protocol_override: Option<&str>,
) -> Result<Option<FallbackProfile>, String> {
    let protocol = crate::ai::Api::parse_override(protocol_override.unwrap_or("auto"))?;
    let preset = preset.trim();
    let model = model.trim();
    let protocol = crate::ai::resolve_protocol(preset, protocol)?;
    if preset.is_empty() || model.is_empty() {
        return Ok(None);
    }
    let base_url = base_url.trim();
    if crate::ai::validate_base_url(preset, base_url).is_err() {
        return Ok(None);
    }
    if local_only && !crate::ai::is_local_endpoint(preset, base_url) {
        return Ok(None);
    }
    let Ok(key) = provider_key(preset, base_url) else {
        return Ok(None);
    };
    Ok(Some(FallbackProfile {
        preset: preset.to_string(),
        base_url: base_url.to_string(),
        model: model.to_string(),
        key,
        protocol,
    }))
}

type ChoiceResult = Result<(Vec<String>, Option<crate::ai::Usage>, bool), String>;

#[derive(Clone, Copy, Debug, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestTimings {
    pub capture_ms: u64,
    pub request_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_token_ms: Option<u64>,
    pub total_ms: u64,
}

/// Shared by the highlight and normal multiple-choice paths so the verification
/// fields and usage totals cannot drift apart.
fn consensus_choice(
    primary: ChoiceResult,
    secondary: ChoiceResult,
) -> Result<(Vec<String>, Option<crate::ai::Usage>, Verification, bool), String> {
    let fallback_used = primary.as_ref().ok().is_some_and(|(_, _, fallback)| *fallback);
    let usage = crate::ai::merge_usage(
        primary.as_ref().ok().and_then(|(_, usage, _)| *usage),
        secondary.as_ref().ok().and_then(|(_, usage, _)| *usage),
    );
    let consensus = crate::ai::merge_consensus(
        primary.map(|(answers, _, _)| answers),
        secondary.map(|(answers, _, _)| answers),
    )?;
    Ok((
        consensus.answers,
        usage,
        Verification {
            matched: consensus.matched,
            candidates_matched: consensus.candidates_matched,
            secondary: consensus.secondary,
            error: consensus.error,
        },
        fallback_used,
    ))
}

async fn answers_with_fallback(
    client: &reqwest::Client,
    provider: &crate::ai::Provider<'_>,
    fallback: Option<&crate::ai::Provider<'_>>,
    fallback_profile: Option<&FallbackProfile>,
    b64: &str,
    cx: i32,
    cy: i32,
    w: u32,
    h: u32,
    started: Instant,
) -> Result<(Vec<String>, Option<crate::ai::Usage>, bool), String> {
    match crate::ai::request_answers_from(client, provider, b64, cx, cy, w, h, started).await {
        Ok((answers, usage)) => Ok((answers, usage, false)),
        Err(error) => {
            if let Some(fb) = fallback.filter(|_| crate::ai::fallback_allowed(&error)) {
                return crate::ai::request_answers_from(client, fb, b64, cx, cy, w, h, started)
                    .await
                    .map(|(answers, usage)| (answers, usage, true));
            }
            if let Some(profile) = fallback_profile
                .filter(|_| crate::ai::profile_fallback_allowed(&error))
            {
                let fb = profile.provider(provider.prompts, provider.trace);
                return crate::ai::request_answers_from(client, &fb, b64, cx, cy, w, h, started)
                    .await
                    .map(|(answers, usage)| (answers, usage, true));
            }
            Err(error)
        }
    }
}

async fn answers_with_highlight_fallback(
    client: &reqwest::Client,
    provider: &crate::ai::Provider<'_>,
    fallback: Option<&crate::ai::Provider<'_>>,
    fallback_profile: Option<&FallbackProfile>,
    b64: &str,
    cx: i32,
    cy: i32,
    w: u32,
    h: u32,
    started: Instant,
) -> Result<
    (
        Vec<String>,
        Option<crate::ai::Usage>,
        Option<crate::ai::HighlightBox>,
        bool,
    ),
    String,
> {
    match crate::ai::request_answers_highlight_from(client, provider, b64, cx, cy, w, h, started)
        .await
    {
        Ok((answers, usage, box_)) => Ok((answers, usage, box_, false)),
        Err(error) => {
            if let Some(fb) = fallback.filter(|_| crate::ai::fallback_allowed(&error)) {
                return crate::ai::request_answers_highlight_from(
                    client, fb, b64, cx, cy, w, h, started,
                )
                .await
                .map(|(answers, usage, box_)| (answers, usage, box_, true));
            }
            if let Some(profile) = fallback_profile
                .filter(|_| crate::ai::profile_fallback_allowed(&error))
            {
                let fb = profile.provider(provider.prompts, provider.trace);
                return crate::ai::request_answers_highlight_from(
                    client, &fb, b64, cx, cy, w, h, started,
                )
                .await
                .map(|(answers, usage, box_)| (answers, usage, box_, true));
            }
            Err(error)
        }
    }
}

fn monitor_box(
    b: crate::ai::HighlightBox,
    cap: &crate::capture::Capture,
) -> crate::ai::HighlightBox {
    let mw = cap.monitor.w.max(1) as f64;
    let mh = cap.monitor.h.max(1) as f64;
    let x = ((cap.view.x - cap.monitor.x) as f64 + b.x * cap.view.w.max(1) as f64) / mw;
    let y = ((cap.view.y - cap.monitor.y) as f64 + b.y * cap.view.h.max(1) as f64) / mh;
    let w = b.w * cap.view.w.max(1) as f64 / mw;
    let h = b.h * cap.view.h.max(1) as f64 / mh;
    crate::ai::HighlightBox {
        x: x.clamp(0.0, 1.0),
        y: y.clamp(0.0, 1.0),
        w: w.min(1.0 - x).max(0.0),
        h: h.min(1.0 - y).max(0.0),
    }
}

async fn text_with_fallback(
    client: &reqwest::Client,
    provider: &crate::ai::Provider<'_>,
    fallback: Option<&crate::ai::Provider<'_>>,
    fallback_profile: Option<&FallbackProfile>,
    capture: &crate::capture::Capture,
    paraphrase: bool,
    language: &str,
    level: &str,
    started: Instant,
) -> Result<(String, Option<crate::ai::Usage>, bool), String> {
    match crate::ai::request_text_from(
        client, provider, capture, paraphrase, language, level, started,
    )
    .await
    {
        Ok((text, usage)) => Ok((text, usage, false)),
        Err(error) => {
            if let Some(fb) = fallback.filter(|_| crate::ai::fallback_allowed(&error)) {
                return crate::ai::request_text_from(
                    client, fb, capture, paraphrase, language, level, started,
                )
                .await
                .map(|(text, usage)| (text, usage, true));
            }
            if let Some(profile) = fallback_profile
                .filter(|_| crate::ai::profile_fallback_allowed(&error))
            {
                let fb = profile.provider(provider.prompts, provider.trace);
                return crate::ai::request_text_from(
                    client, &fb, capture, paraphrase, language, level, started,
                )
                .await
                .map(|(text, usage)| (text, usage, true));
            }
            Err(error)
        }
    }
}

async fn free_with_fallback(
    client: &reqwest::Client,
    provider: &crate::ai::Provider<'_>,
    fallback: Option<&crate::ai::Provider<'_>>,
    fallback_profile: Option<&FallbackProfile>,
    capture: &crate::capture::Capture,
    paraphrase: bool,
    instruction: &str,
    language: &str,
    level: &str,
    started: Instant,
) -> Result<(String, Option<crate::ai::Usage>, bool), String> {
    match crate::ai::request_free_from(
        client,
        provider,
        capture,
        paraphrase,
        instruction,
        language,
        level,
        started,
    )
    .await
    {
        Ok((text, usage)) => Ok((text, usage, false)),
        Err(error) => {
            if let Some(fb) = fallback.filter(|_| crate::ai::fallback_allowed(&error)) {
                return crate::ai::request_free_from(
                    client,
                    fb,
                    capture,
                    paraphrase,
                    instruction,
                    language,
                    level,
                    started,
                )
                .await
                .map(|(text, usage)| (text, usage, true));
            }
            if let Some(profile) = fallback_profile
                .filter(|_| crate::ai::profile_fallback_allowed(&error))
            {
                let fb = profile.provider(provider.prompts, provider.trace);
                return crate::ai::request_free_from(
                    client,
                    &fb,
                    capture,
                    paraphrase,
                    instruction,
                    language,
                    level,
                    started,
                )
                .await
                .map(|(text, usage)| (text, usage, true));
            }
            Err(error)
        }
    }
}

struct StreamedAnswer {
    text: String,
    usage: Option<crate::ai::Usage>,
    streamed: bool,
    fallback: bool,
    first_token_ms: Option<u64>,
}

async fn streamed_text(
    app: &tauri::AppHandle,
    state: &AppState,
    provider: &crate::ai::Provider<'_>,
    fallback: Option<&crate::ai::Provider<'_>>,
    fallback_profile: Option<&FallbackProfile>,
    capture: &crate::capture::Capture,
    free_instruction: Option<&str>,
    language: &str,
    level: &str,
    text_position: &str,
    meeting_policy: &str,
    started: Instant,
) -> Result<StreamedAnswer, String> {
    let mut stream_id: Option<u64> = None;
    let mut start_failed = false;
    let mut meeting_stopped = false;
    let mut first_token_ms: Option<u64> = None;
    let mut last_emit = std::time::Instant::now();
    let mut sink = |text: &str| {
        if text.is_empty() || meeting_stopped {
            return;
        }
        if first_token_ms.is_none() {
            first_token_ms = Some(started.elapsed().as_millis() as u64);
        }
        match stream_id {
            None => {
                if start_failed {
                    return;
                }
                if meeting_now(meeting_policy) {
                    meeting_stopped = true;
                    hide_overlay_now(app, state);
                    return;
                }
                match show_overlay_stream_start(app, state, text, text_position) {
                    Ok(id) => {
                        stream_id = Some(id);
                        last_emit = std::time::Instant::now();
                    }
                    Err(_) => start_failed = true,
                }
            }
            Some(id) => {
                if last_emit.elapsed() >= std::time::Duration::from_millis(80) {
                    if meeting_now(meeting_policy) {
                        meeting_stopped = true;
                        hide_overlay_now(app, state);
                        return;
                    }
                    let _ = emit_overlay_stream(app, state, text, id, false, text_position);
                    last_emit = std::time::Instant::now();
                }
            }
        }
    };
    let result = match free_instruction {
        Some(instruction) => {
            crate::ai::request_free_stream_from(
                &state.http,
                provider,
                capture,
                instruction,
                language,
                level,
                &mut sink,
                started,
            )
            .await
        }
        None => {
            crate::ai::request_text_stream_from(
                &state.http,
                provider,
                capture,
                language,
                level,
                &mut sink,
                started,
            )
            .await
        }
    };
    match result {
        Ok(result) => {
            let streamed = stream_id.is_some();
            if let Some(id) = stream_id {
                let _ = emit_overlay_stream(app, state, &result.text, id, true, text_position);
            }
            Ok(StreamedAnswer {
                text: result.text,
                usage: result.usage,
                streamed,
                fallback: false,
                first_token_ms,
            })
        }
        Err(_) => {
            let fallback_result = match free_instruction {
                Some(instruction) => {
                    free_with_fallback(
                        &state.http,
                        provider,
                        fallback,
                        fallback_profile,
                        capture,
                        false,
                        instruction,
                        language,
                        level,
                        started,
                    )
                    .await
                }
                None => {
                    text_with_fallback(
                        &state.http,
                        provider,
                        fallback,
                        fallback_profile,
                        capture,
                        false,
                        language,
                        level,
                        started,
                    )
                    .await
                }
            };
            match fallback_result {
                Ok((text, usage, used_fallback)) => Ok(StreamedAnswer {
                    text,
                    usage,
                    streamed: false,
                    fallback: used_fallback,
                    first_token_ms: None,
                }),
                Err(error) => {
                    if stream_id.is_some() {
                        hide_overlay_now(app, state);
                    }
                    Err(error)
                }
            }
        }
    }
}

#[derive(Debug, serde::Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum AnswerPayload {
    Choice {
        answers: Vec<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        verification: Option<Verification>,
        #[serde(skip_serializing_if = "Option::is_none")]
        usage: Option<crate::ai::Usage>,
        #[serde(skip_serializing_if = "Option::is_none")]
        highlight: Option<crate::ai::HighlightBox>,
        #[serde(skip_serializing_if = "Option::is_none")]
        fallback: Option<bool>,
        #[serde(skip_serializing_if = "Option::is_none")]
        timings: Option<RequestTimings>,
    },
    Text {
        text: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        usage: Option<crate::ai::Usage>,
        streamed: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        fallback: Option<bool>,
        #[serde(skip_serializing_if = "Option::is_none")]
        timings: Option<RequestTimings>,
    },
    None {
        reason: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        timings: Option<RequestTimings>,
    },
}

pub fn warm_capture(app: &tauri::AppHandle) {
    use tauri::Manager;
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    if state.capture_in_flight.load(Ordering::SeqCst)
        || crate::windows::pointer_over_main(app)
    {
        return;
    }
    let crop = state.pre_capture_crop.load(Ordering::Relaxed);
    let Ok((cursor, monitor)) = crate::capture::cursor_monitor() else {
        return;
    };
    let region = crop.then(|| {
        crate::capture::crop_region(
            monitor,
            cursor,
            crate::capture::CROP_WIDTH,
            crate::capture::CROP_HEIGHT,
        )
    });
    let Ok((data, w, h, cursor, monitor, view)) = crate::capture::raw_capture_region(region) else {
        return;
    };
    let Ok(mut slot) = state.pre_capture.lock() else {
        return;
    };
    *slot = Some(RawCapture {
        data,
        w,
        h,
        cursor,
        monitor,
        view,
        cropped: crop,
        at: std::time::Instant::now(),
    });
}

fn cache_shape_matches(
    raw: &RawCapture,
    crop: bool,
    monitor: crate::capture::MonitorRect,
    cursor: (i32, i32),
) -> bool {
    raw.cropped == crop
        && raw.monitor == monitor
        && (raw.cursor.0 - cursor.0).abs() <= 24
        && (raw.cursor.1 - cursor.1).abs() <= 24
}

#[tauri::command]
pub async fn capture_and_answer(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    preset: String,
    base_url: String,
    model: String,
    extra_json: String,
    answer_type: String,
    paraphrase: bool,
    crop: bool,
    language: String,
    level: String,
    mode: String,
    free_instruction: String,
    consensus: bool,
    verify_model: String,
    fallback_model: String,
    fallback_profile_preset: String,
    fallback_profile_base_url: String,
    fallback_profile_model: String,
    local_only: bool,
    prepare_overlay: bool,
    stream: bool,
    text_position: String,
    highlight: Option<bool>,
    predictive: Option<bool>,
    meeting_policy: String,
    dev_overrides: Option<crate::ai::DevOverrides>,
) -> Result<AnswerPayload, String> {
    let highlight = highlight.unwrap_or(false);
    let predictive = predictive.unwrap_or(false);
    if state.capture_in_flight.swap(true, Ordering::SeqCst) {
        return Err("busy".into());
    }
    let _guard = FlagGuard(&state.capture_in_flight);
    let mut cancel_rx = state.cancel.subscribe();
    let mine = *cancel_rx.borrow();
    let work = async {
    let work_started = Instant::now();
    crate::ai::validate_local_only(local_only, &preset, &base_url)?;
    crate::ai::validate_base_url(&preset, &base_url)?;
    let protocol_override = dev_overrides
        .as_ref()
        .and_then(|overrides| overrides.protocol_override.as_deref());
    let protocol = crate::ai::Api::parse_override(protocol_override.unwrap_or("auto"))?;
    let protocol = crate::ai::resolve_protocol(&preset, protocol)?;
    let prompt_overrides = match dev_overrides
        .as_ref()
        .and_then(|overrides| overrides.prompt_overrides.as_ref())
    {
        Some(prompts) => prompts.sanitize()?,
        None => None,
    };
    let fallback_profile = resolve_fallback_profile(
        &fallback_profile_preset,
        &fallback_profile_base_url,
        &fallback_profile_model,
        local_only,
        dev_overrides
            .as_ref()
            .and_then(|overrides| overrides.fallback_profile_protocol.as_deref()),
    )?;
    let key = provider_key(&preset, &base_url)?;
    if prepare_overlay {
        // Create the overlay on the main thread without blocking capture/AI.
        let overlay_app = app.clone();
        let _ = app.run_on_main_thread(move || {
            let _ = ensure_overlay(&overlay_app);
        });
    }
    let cached = if predictive {
        state
            .pre_capture
            .lock()
            .ok()
            .and_then(|mut slot| slot.take())
    } else {
        None
    };
    let (cap, cursor) = tauri::async_runtime::spawn_blocking(move || {
        let (current_cursor, current_monitor) = crate::capture::cursor_monitor()?;
        let cached = cached.filter(|raw| {
            raw.at.elapsed() < std::time::Duration::from_millis(2500)
                && cache_shape_matches(raw, crop, current_monitor, current_cursor)
        });
        let (cap, cursor) = match cached {
            Some(raw) if raw.cropped => {
                let cap = crate::capture::encode_capture_view(
                    raw.data,
                    raw.w,
                    raw.h,
                    raw.cursor,
                    raw.monitor,
                    raw.view,
                )?;
                (cap, raw.cursor)
            }
            Some(raw) => {
                (
                    crate::capture::encode_capture_crop(
                        raw.data,
                        raw.w,
                        raw.h,
                        raw.cursor,
                        raw.monitor,
                        None,
                    )?,
                    raw.cursor,
                )
            }
            None if crop => {
                let region = crate::capture::crop_region(
                    current_monitor,
                    current_cursor,
                    crate::capture::CROP_WIDTH,
                    crate::capture::CROP_HEIGHT,
                );
                let (buf, w, h, cursor, mon, view) =
                    crate::capture::raw_capture_region(Some(region))?;
                (
                    crate::capture::encode_capture_view(buf, w, h, cursor, mon, view)?,
                    cursor,
                )
            }
            None => {
                let (buf, w, h, cursor, mon) = crate::capture::raw_capture()?;
                (
                    crate::capture::encode_capture_crop(buf, w, h, cursor, mon, None)?,
                    cursor,
                )
            }
        };
        Ok::<_, String>((cap, cursor))
    })
    .await
    .map_err(|_| "capture".to_string())??;
    {
        let mut lc = state.last_capture.lock().map_err(|_| "capture".to_string())?;
        *lc = Some((cursor.0, cursor.1, cap.monitor));
    }
    let capture_ms = work_started.elapsed().as_millis() as u64;
    let request_started = Instant::now();
    let timings = |first_token_ms: Option<u64>| RequestTimings {
        capture_ms,
        request_ms: request_started.elapsed().as_millis() as u64,
        first_token_ms,
        total_ms: work_started.elapsed().as_millis() as u64,
    };
    let provider = crate::ai::Provider {
        preset: &preset,
        base_url: &base_url,
        model: &model,
        extra: &extra_json,
        key: &key,
        protocol,
        prompts: prompt_overrides.as_ref(),
        trace: Some(&state.ai_trace),
    };
    let fallback_name = fallback_model.trim();
    let fallback = (!fallback_name.is_empty() && fallback_name != model).then(|| {
        verify_provider(
            &preset,
            &base_url,
            fallback_name,
            &key,
            protocol,
            prompt_overrides.as_ref(),
            Some(&state.ai_trace),
        )
    });
    if mode == "free" {
        if stream && !paraphrase {
            return match streamed_text(
                &app,
                state.inner(),
                &provider,
                fallback.as_ref(),
                fallback_profile.as_ref(),
                &cap,
                Some(&free_instruction),
                &language,
                &level,
                &text_position,
                &meeting_policy,
                request_started,
            )
            .await
            {
                Ok(answer) => Ok(AnswerPayload::Text {
                    text: answer.text,
                    usage: answer.usage,
                    streamed: answer.streamed,
                    fallback: answer.fallback.then_some(true),
                    timings: Some(timings(answer.first_token_ms)),
                }),
                Err(error) if error == "empty_text" => Ok(AnswerPayload::None {
                    reason: error,
                    timings: Some(timings(None)),
                }),
                Err(error) => Err(error),
            };
        }
        return match free_with_fallback(
            &state.http,
            &provider,
            fallback.as_ref(),
            fallback_profile.as_ref(),
            &cap,
            paraphrase,
            &free_instruction,
            &language,
            &level,
            request_started,
        )
        .await
        {
            Ok((text, usage, fallback_used)) => Ok(AnswerPayload::Text {
                text,
                usage,
                streamed: false,
                fallback: fallback_used.then_some(true),
                timings: Some(timings(None)),
            }),
            Err(error) if error == "empty_text" => Ok(AnswerPayload::None {
                reason: error,
                timings: Some(timings(None)),
            }),
            Err(error) => Err(error),
        };
    }
    match answer_type.as_str() {
        "choice" => {
            if highlight {
                let (answers, usage, box_, fallback_used) = match answers_with_highlight_fallback(
                    &state.http,
                    &provider,
                    fallback.as_ref(),
                    fallback_profile.as_ref(),
                    &cap.b64,
                    cap.cursor_x,
                    cap.cursor_y,
                    cap.img_w,
                    cap.img_h,
                    request_started,
                )
                .await
                {
                    Ok(answer) => answer,
                    Err(error) if error == "empty" => {
                        return Ok(AnswerPayload::None {
                            reason: error,
                            timings: Some(timings(None)),
                        })
                    }
                    Err(error) => return Err(error),
                };
                let box_ = box_.map(|b| monitor_box(b, &cap));
                let verify = verify_model.trim();
                if consensus && !verify.is_empty() && verify != model {
                    let verifier = verify_provider(
                        &preset,
                        &base_url,
                        verify,
                        &key,
                        protocol,
                        prompt_overrides.as_ref(),
                        Some(&state.ai_trace),
                    );
                    let secondary = crate::ai::request_answers_from(
                        &state.http,
                        &verifier,
                        &cap.b64,
                        cap.cursor_x,
                        cap.cursor_y,
                        cap.img_w,
                        cap.img_h,
                        request_started,
                    )
                    .await
                    .map(|(answers, usage)| (answers, usage, false));
                    let (answers, usage, verification, fallback_used) = match consensus_choice(
                        Ok((answers, usage, fallback_used)),
                        secondary,
                    ) {
                        Ok(value) => value,
                        Err(error) if error == "empty" => {
                            return Ok(AnswerPayload::None {
                                reason: error,
                                timings: Some(timings(None)),
                            })
                        }
                        Err(error) => return Err(error),
                    };
                    return Ok(AnswerPayload::Choice {
                        answers,
                        verification: Some(verification),
                        usage,
                        highlight: box_,
                        fallback: fallback_used.then_some(true),
                        timings: Some(timings(None)),
                    });
                }
                return Ok(AnswerPayload::Choice {
                    answers,
                    verification: None,
                    usage,
                    highlight: box_,
                    fallback: fallback_used.then_some(true),
                    timings: Some(timings(None)),
                });
            }
            let verify = verify_model.trim();
            if consensus && !verify.is_empty() && verify != model {
                let verifier = verify_provider(
                    &preset,
                    &base_url,
                    verify,
                    &key,
                    protocol,
                    prompt_overrides.as_ref(),
                    Some(&state.ai_trace),
                );
                let (primary, secondary) = tokio::join!(
                    answers_with_fallback(
                        &state.http,
                        &provider,
                        fallback.as_ref(),
                        fallback_profile.as_ref(),
                        &cap.b64,
                        cap.cursor_x,
                        cap.cursor_y,
                        cap.img_w,
                        cap.img_h,
                        request_started,
                    ),
                    async {
                        crate::ai::request_answers_from(
                            &state.http,
                            &verifier,
                            &cap.b64,
                            cap.cursor_x,
                            cap.cursor_y,
                            cap.img_w,
                            cap.img_h,
                            request_started,
                        )
                        .await
                        .map(|(answers, usage)| (answers, usage, false))
                    },
                );
                let (answers, usage, verification, fallback_used) =
                    match consensus_choice(primary, secondary) {
                        Ok(value) => value,
                        Err(error) if error == "empty" => {
                            return Ok(AnswerPayload::None {
                                reason: error,
                                timings: Some(timings(None)),
                            })
                        }
                        Err(error) => return Err(error),
                    };
                return Ok(AnswerPayload::Choice {
                    answers,
                    verification: Some(verification),
                    usage,
                    highlight: None,
                    fallback: fallback_used.then_some(true),
                    timings: Some(timings(None)),
                });
            }
            let (answers, usage, fallback_used) = match answers_with_fallback(
                &state.http,
                &provider,
                fallback.as_ref(),
                fallback_profile.as_ref(),
                &cap.b64,
                cap.cursor_x,
                cap.cursor_y,
                cap.img_w,
                cap.img_h,
                request_started,
            )
            .await
            {
                Ok(answer) => answer,
                Err(error) if error == "empty" => {
                    return Ok(AnswerPayload::None {
                        reason: error,
                        timings: Some(timings(None)),
                    })
                }
                Err(error) => return Err(error),
            };
            Ok(AnswerPayload::Choice {
                answers,
                verification: None,
                usage,
                highlight: None,
                fallback: fallback_used.then_some(true),
                timings: Some(timings(None)),
            })
        }
        "text" => {
            if stream && !paraphrase {
                return match streamed_text(
                    &app,
                    state.inner(),
                    &provider,
                    fallback.as_ref(),
                    fallback_profile.as_ref(),
                    &cap,
                    None,
                    &language,
                    &level,
                    &text_position,
                    &meeting_policy,
                    request_started,
                )
                .await
                {
                    Ok(answer) => Ok(AnswerPayload::Text {
                        text: answer.text,
                        usage: answer.usage,
                        streamed: answer.streamed,
                        fallback: answer.fallback.then_some(true),
                        timings: Some(timings(answer.first_token_ms)),
                    }),
                    Err(error) if error == "empty_text" => Ok(AnswerPayload::None {
                        reason: error,
                        timings: Some(timings(None)),
                    }),
                    Err(error) => Err(error),
                };
            }
            match text_with_fallback(
                &state.http,
                &provider,
                fallback.as_ref(),
                fallback_profile.as_ref(),
                &cap,
                paraphrase,
                &language,
                &level,
                request_started,
            )
            .await
            {
                Ok((text, usage, fallback_used)) => Ok(AnswerPayload::Text {
                    text,
                    usage,
                    streamed: false,
                    fallback: fallback_used.then_some(true),
                    timings: Some(timings(None)),
                }),
                Err(error) if error == "empty_text" => Ok(AnswerPayload::None {
                    reason: error,
                    timings: Some(timings(None)),
                }),
                Err(error) => Err(error),
            }
        }
        _ => Err("config".into()),
    }
    };
    tokio::select! {
        result = work => result,
        _ = wait_cancel(&mut cancel_rx, mine) => Err("cancelled".into()),
    }
}

static OVERLAY_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static OVERLAY_CREATE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub(crate) fn ensure_overlay(app: &tauri::AppHandle) -> Result<tauri::WebviewWindow, String> {
    use tauri::Manager;
    let _guard = OVERLAY_CREATE_LOCK.lock().map_err(|_| "capture")?;
    if let Some(window) = app.get_webview_window("overlay") {
        return Ok(window);
    }
    crate::windows::create_overlay(app).map_err(|_| "capture".to_string())
}

fn deliver_overlay(
    app: &tauri::AppHandle,
    state: &AppState,
    payload: serde_json::Value,
    pending_hide: Option<(u64, u64)>,
) -> Result<bool, String> {
    use tauri::Emitter;
    let deliver_now = {
        let mut delivery = state.overlay_state.lock().map_err(|_| "capture")?;
        if delivery.ready {
            true
        } else {
            delivery.pending = Some(payload.clone());
            if pending_hide.is_some() {
                delivery.pending_hide = pending_hide;
            }
            false
        }
    };
    if deliver_now {
        let _ = app.emit_to("overlay", "overlay-show", payload);
    }
    Ok(deliver_now)
}

fn start_hide_timer(app: tauri::AppHandle, duration_ms: u64, gen: u64) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(duration_ms));
        if OVERLAY_GEN.load(std::sync::atomic::Ordering::SeqCst) == gen {
            if let Some(w) = tauri::Manager::get_webview_window(&app, "overlay") {
                let _ = w.hide();
            }
        }
    });
}

fn meeting_now(policy: &str) -> bool {
    !policy.is_empty() && crate::meeting::meeting_active(policy)
}

fn hide_overlay_now(app: &tauri::AppHandle, state: &AppState) {
    use tauri::Manager;
    OVERLAY_GEN.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    if let Ok(mut delivery) = state.overlay_state.lock() {
        delivery.pending = None;
        delivery.pending_hide = None;
    }
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.hide();
    }
}

const META_ROW_HEIGHT: f64 = 22.0;

#[tauri::command]
pub async fn show_overlay(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    answer: String,
    style: String,
    duration_ms: u64,
    verification: Option<Verification>,
    position: Option<String>,
    fresh_cursor: Option<bool>,
    highlight: Option<crate::ai::HighlightBox>,
    meta: Option<serde_json::Value>,
) -> Result<(), String> {
    let overlay = ensure_overlay(&app)?;
    let protect = state.content_protection.load(Ordering::SeqCst);
    if crate::windows::set_capture_protection(&overlay, protect).is_err() {
        let _ = overlay.hide();
        return Err("stealth".into());
    }
    let last = *state
        .last_capture
        .lock()
        .map_err(|_| "capture".to_string())?;
    let ((cx, cy), mon) = if fresh_cursor.unwrap_or(false) {
        crate::capture::cursor_monitor()?
    } else {
        crate::capture::resolve_anchor(last, crate::capture::cursor_monitor)?
    };
    let full_screen = style == "flash" || highlight.is_some();
    let (w, h, x, y) = if full_screen {
        (mon.w as u32, mon.h as u32, mon.x, mon.y)
    } else if style == "text" {
        let text_position = crate::windows::TextPosition::parse(position.as_deref().unwrap_or(""));
        let mut size = crate::windows::text_size_for(
            crate::windows::monitor_scale(mon),
            answer.chars().count(),
            text_position == crate::windows::TextPosition::Cursor,
            mon,
        );
        if meta.is_some() {
            size.1 += (META_ROW_HEIGHT * crate::windows::monitor_scale(mon)).round() as i32;
        }
        let size = (size.0.min(mon.w).max(1), size.1.min(mon.h).max(1));
        let (tx, ty) = if text_position == crate::windows::TextPosition::Cursor {
            crate::windows::text_position_near_cursor((cx, cy), mon, size)
        } else {
            crate::windows::text_position(mon, size, text_position)
        };
        (size.0 as u32, size.1 as u32, tx, ty)
    } else {
        let size = crate::windows::badge_size_with_verification(
            crate::windows::monitor_scale(mon),
            answer.chars().count(),
            verification.is_some() || meta.is_some(),
        );
        let size = (size.0.min(mon.w).max(1), size.1.min(mon.h).max(1));
        let (bx, by) = crate::windows::badge_position((cx, cy), mon, size);
        (size.0 as u32, size.1 as u32, bx, by)
    };
    overlay
        .set_size(tauri::PhysicalSize::new(w, h))
        .map_err(|_| "capture")?;
    overlay
        .set_position(tauri::PhysicalPosition::new(x, y))
        .map_err(|_| "capture")?;
    let gen = OVERLAY_GEN.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    let _ = crate::windows::set_tool_window(&overlay, true);
    overlay.show().map_err(|_| "capture")?;
    let _ = crate::windows::set_tool_window(&overlay, true);
    // Fail closed: never show an answer on a window the OS will capture.
    if protect && crate::windows::capture_affinity(&overlay).ok() != Some(0x11) {
        let _ = overlay.hide();
        return Err("stealth".into());
    }
    let payload = if style == "text" {
        serde_json::json!({
            "answer": answer.clone(),
            "style": style,
            "text": answer,
            "verification": verification,
            "highlight": highlight,
            "meta": meta,
        })
    } else {
        serde_json::json!({
            "answer": answer,
            "style": style,
            "verification": verification,
            "highlight": highlight,
            "meta": meta,
        })
    };
    let delivered = deliver_overlay(
        &app,
        state.inner(),
        payload,
        Some((duration_ms, gen)),
    )?;
    if delivered {
        start_hide_timer(app.clone(), duration_ms, gen);
    }
    Ok(())
}

fn show_overlay_stream_start(
    app: &tauri::AppHandle,
    state: &AppState,
    text: &str,
    text_position: &str,
) -> Result<u64, String> {
    let id = OVERLAY_GEN.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    let overlay = ensure_overlay(app)?;
    let protect = state.content_protection.load(Ordering::SeqCst);
    if crate::windows::set_capture_protection(&overlay, protect).is_err() {
        let _ = overlay.hide();
        return Err("stealth".into());
    }
    let last = *state
        .last_capture
        .lock()
        .map_err(|_| "capture".to_string())?;
    let ((cx, cy), mon) = crate::capture::resolve_anchor(last, crate::capture::cursor_monitor)?;
    let position = crate::windows::TextPosition::parse(text_position);
    let size = crate::windows::text_size_for(
        crate::windows::monitor_scale(mon),
        text.chars().count(),
        position == crate::windows::TextPosition::Cursor,
        mon,
    );
    let size = (size.0.min(mon.w).max(1), size.1.min(mon.h).max(1));
    let (x, y) = if position == crate::windows::TextPosition::Cursor {
        crate::windows::text_position_near_cursor((cx, cy), mon, size)
    } else {
        crate::windows::text_position(mon, size, position)
    };
    let (w, h, x, y) = (size.0 as u32, size.1 as u32, x, y);
    overlay
        .set_size(tauri::PhysicalSize::new(w, h))
        .map_err(|_| "capture")?;
    overlay
        .set_position(tauri::PhysicalPosition::new(x, y))
        .map_err(|_| "capture")?;
    let _ = crate::windows::set_tool_window(&overlay, true);
    overlay.show().map_err(|_| "capture")?;
    let _ = crate::windows::set_tool_window(&overlay, true);
    if protect && crate::windows::capture_affinity(&overlay).ok() != Some(0x11) {
        let _ = overlay.hide();
        return Err("stealth".into());
    }
    let payload = serde_json::json!({
        "answer": "",
        "style": "text",
        "text": text,
        "stream": true,
        "final": false,
        "id": id,
    });
    deliver_overlay(app, state, payload, None)?;
    Ok(id)
}

fn resize_stream_overlay(
    app: &tauri::AppHandle,
    state: &AppState,
    text: &str,
    text_position: &str,
) {
    let Some(overlay) = tauri::Manager::get_webview_window(app, "overlay") else {
        return;
    };
    let Ok(last) = state.last_capture.lock().map(|last| *last) else {
        return;
    };
    let Ok(((cx, cy), mon)) =
        crate::capture::resolve_anchor(last, crate::capture::cursor_monitor)
    else {
        return;
    };
    let position = crate::windows::TextPosition::parse(text_position);
    let size = crate::windows::text_size_for(
        crate::windows::monitor_scale(mon),
        text.chars().count(),
        position == crate::windows::TextPosition::Cursor,
        mon,
    );
    let size = (size.0.min(mon.w).max(1), size.1.min(mon.h).max(1));
    let (x, y) = if position == crate::windows::TextPosition::Cursor {
        crate::windows::text_position_near_cursor((cx, cy), mon, size)
    } else {
        crate::windows::text_position(mon, size, position)
    };
    let _ = overlay.set_size(tauri::PhysicalSize::new(size.0 as u32, size.1 as u32));
    let _ = overlay.set_position(tauri::PhysicalPosition::new(x, y));
}

fn emit_overlay_stream(
    app: &tauri::AppHandle,
    state: &AppState,
    text: &str,
    id: u64,
    final_chunk: bool,
    text_position: &str,
) -> Result<(), String> {
    resize_stream_overlay(app, state, text, text_position);
    let payload = serde_json::json!({
        "answer": "",
        "style": "text",
        "text": text,
        "stream": true,
        "final": final_chunk,
        "id": id,
    });
    deliver_overlay(app, state, payload, None).map(|_| ())
}

#[tauri::command]
pub fn stream_done(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    id: u64,
    duration_ms: u64,
) {
    if OVERLAY_GEN.load(std::sync::atomic::Ordering::SeqCst) != id {
        return;
    }
    let delivered = match state.overlay_state.lock() {
        Ok(mut delivery) if !delivery.ready => {
            delivery.pending_hide = Some((duration_ms, id));
            false
        }
        Ok(_) => true,
        Err(_) => false,
    };
    if delivered {
        start_hide_timer(app, duration_ms, id);
    }
}

#[tauri::command]
pub fn overlay_ready(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    use tauri::Emitter;
    let (pending, pending_hide) = {
        let mut delivery = state.overlay_state.lock().map_err(|_| "capture")?;
        delivery.ready = true;
        (delivery.pending.take(), delivery.pending_hide.take())
    };
    if let Some(payload) = pending {
        let _ = app.emit_to("overlay", "overlay-show", payload);
    }
    if let Some((duration_ms, gen)) = pending_hide {
        start_hide_timer(app, duration_ms, gen);
    }
    Ok(())
}

#[tauri::command]
pub fn hide_overlay(app: tauri::AppHandle, state: tauri::State<'_, AppState>) {
    hide_overlay_now(&app, state.inner());
}

#[tauri::command]
pub fn hide_main(app: tauri::AppHandle) {
    crate::windows::hide_main(&app);
}

#[tauri::command]
pub async fn meeting_active(policy: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || crate::meeting::meeting_active(&policy))
        .await
        .unwrap_or(false)
}

#[tauri::command]
pub async fn meeting_signals() -> crate::meeting::MeetingSignals {
    tauri::async_runtime::spawn_blocking(crate::meeting::meeting_signals)
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub fn copy_text(text: String) -> Result<(), String> {
    use ::windows::Win32::Foundation::{GlobalFree, HANDLE};
    use ::windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use ::windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    const CF_UNICODETEXT: u32 = 13;
    let wide = clipboard_wide(&text);
    unsafe {
        OpenClipboard(None).map_err(|_| "clipboard".to_string())?;
        let result = (|| {
            EmptyClipboard().map_err(|_| "clipboard".to_string())?;
            let h = GlobalAlloc(GMEM_MOVEABLE, wide.len() * 2)
                .map_err(|_| "clipboard".to_string())?;
            let p = GlobalLock(h);
            if p.is_null() {
                let _ = GlobalFree(Some(h));
                return Err("clipboard".to_string());
            }
            std::ptr::copy_nonoverlapping(
                wide.as_ptr().cast::<u8>(),
                p.cast::<u8>(),
                wide.len() * 2,
            );
            let _ = GlobalUnlock(h);
            if SetClipboardData(CF_UNICODETEXT, Some(HANDLE(h.0))).is_err() {
                let _ = GlobalFree(Some(h));
                return Err("clipboard".to_string());
            }
            Ok(())
        })();
        let _ = CloseClipboard();
        result
    }
}

fn clipboard_wide(text: &str) -> Vec<u16> {
    let mut wide: Vec<u16> = text.encode_utf16().collect();
    wide.push(0);
    wide
}

#[tauri::command]
pub fn blink_answer(answer: String, key: String) {
    let Some(count) = crate::led::blinks_for(&answer) else {
        return;
    };
    std::thread::spawn(move || {
        let _ = crate::led::blink(&key, count);
    });
}

#[tauri::command]
pub fn blink_brightness(answer: String) {
    let Some(count) = crate::led::blinks_for(&answer) else {
        return;
    };
    std::thread::spawn(move || {
        let _ = crate::brightness::blink(count);
    });
}

#[tauri::command]
pub fn check_extra(preset: String, model: String, extra_json: String) -> Vec<String> {
    crate::ai::extra_warnings(&preset, &model, &extra_json)
        .into_iter()
        .map(str::to_string)
        .collect()
}

#[tauri::command]
pub async fn test_connection(
    state: tauri::State<'_, AppState>,
    preset: String,
    base_url: String,
    model: String,
    extra_json: String,
    local_only: Option<bool>,
    protocol_override: Option<String>,
) -> Result<bool, String> {
    crate::ai::validate_local_only(local_only.unwrap_or(false), &preset, &base_url)?;
    crate::ai::validate_base_url(&preset, &base_url)?;
    let protocol = crate::ai::Api::parse_override(protocol_override.as_deref().unwrap_or("auto"))?;
    let protocol = crate::ai::resolve_protocol(&preset, protocol)?;
    let key = provider_key(&preset, &base_url)?;
    let p = crate::ai::Provider {
        preset: &preset,
        base_url: &base_url,
        model: &model,
        extra: &extra_json,
        key: &key,
        protocol,
        prompts: None,
        trace: Some(&state.ai_trace),
    };
    crate::ai::test(&state.http, &p).await
}

#[tauri::command]
pub fn dev_prompt_defaults() -> crate::ai::PromptDefaults {
    crate::ai::prompt_defaults()
}

#[tauri::command]
pub fn dev_preview_request(
    _state: tauri::State<'_, AppState>,
    input: crate::ai::PreviewRequestArgs,
) -> Result<crate::ai::RequestPreview, String> {
    let stored = crate::secrets::get_key(&input.preset).ok().flatten();
    crate::ai::build_preview(&input, stored.as_deref())
}

#[tauri::command]
pub fn dev_trace_set_options(
    state: tauri::State<'_, AppState>,
    enabled: bool,
    include_screenshots: bool,
    max_entries: usize,
) -> Result<(), String> {
    state
        .ai_trace
        .set_options(enabled, include_screenshots, max_entries);
    Ok(())
}

#[tauri::command]
pub fn dev_trace_list(
    state: tauri::State<'_, AppState>,
) -> Result<crate::trace::TraceSnapshot, String> {
    Ok(state.ai_trace.snapshot())
}

#[tauri::command]
pub fn dev_trace_clear(state: tauri::State<'_, AppState>) -> Result<(), String> {
    state.ai_trace.clear();
    Ok(())
}

const DEVELOPER_FILE_MAX_BYTES: usize = 1024 * 1024;
static DEVELOPER_FILE_TMP_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum DeveloperFileKind {
    Settings,
    RequestSettings,
    Prompts,
}

impl DeveloperFileKind {
    fn parse(raw: &str) -> Result<Self, String> {
        match raw.trim() {
            "settings" => Ok(Self::Settings),
            "requestSettings" => Ok(Self::RequestSettings),
            "prompts" => Ok(Self::Prompts),
            _ => Err("developer_file".into()),
        }
    }

    fn file_name(self) -> &'static str {
        match self {
            Self::Settings => "settings.json",
            Self::RequestSettings => "request-settings.json",
            Self::Prompts => "prompts.json",
        }
    }
}

#[derive(Clone, Debug, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeveloperEditorFiles {
    pub settings: Option<String>,
    pub request_settings: Option<String>,
    pub prompts: Option<String>,
}

fn developer_file_dir() -> std::path::PathBuf {
    std::env::temp_dir().join("Cue").join("developer")
}

fn validate_developer_file_content(content: &str) -> Result<(), String> {
    if content.len() > DEVELOPER_FILE_MAX_BYTES {
        return Err("developer_file".into());
    }
    Ok(())
}

fn write_developer_file_in(
    dir: &std::path::Path,
    kind: DeveloperFileKind,
    content: &str,
) -> Result<std::path::PathBuf, String> {
    use std::io::Write;
    validate_developer_file_content(content)?;
    std::fs::create_dir_all(dir).map_err(|_| "developer_file".to_string())?;
    let path = dir.join(kind.file_name());
    let seq = DEVELOPER_FILE_TMP_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let tmp = dir.join(format!(
        ".{}.{}.{}.tmp",
        kind.file_name(),
        std::process::id(),
        seq
    ));
    let result = (|| -> Result<(), String> {
        let mut file = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&tmp)
            .map_err(|_| "developer_file".to_string())?;
        file.write_all(content.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|_| "developer_file".to_string())?;
        drop(file);
        std::fs::rename(&tmp, &path).map_err(|_| "developer_file".to_string())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result?;
    Ok(path)
}

fn read_developer_file_in(
    dir: &std::path::Path,
    kind: DeveloperFileKind,
) -> Result<Option<String>, String> {
    use std::io::Read;
    let mut file = match std::fs::File::open(dir.join(kind.file_name())) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("developer_file".into()),
    };
    let mut bytes = Vec::new();
    file.by_ref()
        .take(DEVELOPER_FILE_MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "developer_file".to_string())?;
    if bytes.len() > DEVELOPER_FILE_MAX_BYTES {
        return Err("developer_file".into());
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| "developer_file".into())
}

fn remove_developer_files_in(dir: &std::path::Path) -> Result<(), String> {
    let mut failed = false;
    for kind in [
        DeveloperFileKind::Settings,
        DeveloperFileKind::RequestSettings,
        DeveloperFileKind::Prompts,
    ] {
        match std::fs::remove_file(dir.join(kind.file_name())) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => failed = true,
        }
    }
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if name.starts_with('.') && name.ends_with(".tmp") {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    let _ = std::fs::remove_dir(dir);
    if failed {
        Err("developer_file".into())
    } else {
        Ok(())
    }
}

fn write_developer_file(kind: DeveloperFileKind, content: &str) -> Result<std::path::PathBuf, String> {
    write_developer_file_in(&developer_file_dir(), kind, content)
}

#[tauri::command]
pub fn dev_editor_write(kind: String, content: String) -> Result<String, String> {
    let kind = DeveloperFileKind::parse(&kind)?;
    let path = write_developer_file(kind, &content)?;
    Ok(path.to_string_lossy().into_owned())
}

fn developer_fallback_command(
    open_with: bool,
    open_with_available: bool,
    target: &str,
) -> (std::path::PathBuf, Vec<String>) {
    if open_with {
        if open_with_available {
            (
                crate::elevation::system32("OpenWith.exe"),
                vec![target.to_string()],
            )
        } else {
            (
                crate::elevation::system32("rundll32.exe"),
                vec!["shell32.dll,OpenAs_RunDLL".to_string(), target.to_string()],
            )
        }
    } else {
        (
            crate::elevation::system32("notepad.exe"),
            vec![target.to_string()],
        )
    }
}

fn open_developer_editor(path: &std::path::Path, open_with: bool) -> Result<(), String> {
    let target = path.to_string_lossy().into_owned();
    if crate::elevation::is_elevated() {
        // Never launch a picked editor elevated against a user-writable temp file.
        // Explorer hands the file to the user's non-elevated shell for the default app.
        if open_with {
            return Err("developer_file".into());
        }
        return explorer_open(&target).map_err(|_| "developer_file".to_string());
    }
    let verb = if open_with { "openas" } else { "open" };
    if shell_open_verb(&target, verb).is_ok() {
        return Ok(());
    }
    // Fresh Windows installs may have no .json association, so "open" fails.
    let open_with_available = crate::elevation::system32("OpenWith.exe").exists();
    let (program, args) = developer_fallback_command(open_with, open_with_available, &target);
    std::process::Command::new(program)
        .args(args)
        .spawn()
        .map(|_| ())
        .map_err(|_| "developer_file".to_string())
}

#[tauri::command]
pub fn dev_editor_open(kind: String, content: String, open_with: bool) -> Result<String, String> {
    let kind = DeveloperFileKind::parse(&kind)?;
    let path = write_developer_file(kind, &content)?;
    open_developer_editor(&path, open_with)?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn dev_editor_read_files() -> Result<DeveloperEditorFiles, String> {
    let dir = developer_file_dir();
    let read = |kind| read_developer_file_in(&dir, kind).unwrap_or(None);
    Ok(DeveloperEditorFiles {
        settings: read(DeveloperFileKind::Settings),
        request_settings: read(DeveloperFileKind::RequestSettings),
        prompts: read(DeveloperFileKind::Prompts),
    })
}

#[tauri::command]
pub fn dev_editor_remove() -> Result<(), String> {
    remove_developer_files_in(&developer_file_dir())
}

#[tauri::command]
pub async fn list_models(
    state: tauri::State<'_, AppState>,
    preset: String,
    base_url: String,
    local_only: Option<bool>,
) -> Result<Vec<String>, String> {
    crate::ai::validate_local_only(local_only.unwrap_or(false), &preset, &base_url)?;
    crate::ai::validate_base_url(&preset, &base_url)?;
    let key = provider_key(&preset, &base_url)?;
    crate::models::list_models(&state.http, &preset, &base_url, &key, Some(&state.ai_trace)).await
}

#[tauri::command]
pub fn set_api_key(preset: String, key: String) -> Result<(), String> {
    crate::secrets::set_key(&preset, &key)
}

#[tauri::command]
pub fn has_api_key(preset: String) -> Result<bool, String> {
    crate::secrets::has_key(&preset)
}

#[tauri::command]
pub fn clear_api_key(preset: String) -> Result<(), String> {
    crate::secrets::delete_key(&preset)
}

pub struct MenuHandles {
    pub open: tauri::menu::MenuItem<tauri::Wry>,
    pub help: tauri::menu::MenuItem<tauri::Wry>,
    pub last: tauri::menu::MenuItem<tauri::Wry>,
    pub copy: tauri::menu::MenuItem<tauri::Wry>,
    pub clear: tauri::menu::MenuItem<tauri::Wry>,
    pub quit: tauri::menu::MenuItem<tauri::Wry>,
}

#[derive(Deserialize)]
pub struct TrayIconSpec {
    pub rgba: Vec<u8>,
    pub width: u32,
    pub height: u32,
    pub tooltip: String,
}

#[tauri::command]
pub fn set_tray_icons(state: State<'_, AppState>, icons: Vec<TrayIconSpec>) -> Result<(), String> {
    let spec = icons.first().ok_or("tray")?;
    let img = tauri::image::Image::new_owned(spec.rgba.clone(), spec.width, spec.height);
    let guard = state.tray.lock().map_err(|_| "tray")?;
    let tray = guard.as_ref().ok_or("tray")?;
    tray.set_icon(Some(img)).map_err(|_| "tray")?;
    tray.set_tooltip(Some(spec.tooltip.as_str())).map_err(|_| "tray")?;
    Ok(())
}

#[tauri::command]
pub fn set_tray_visible(state: State<'_, AppState>, visible: bool) -> Result<(), String> {
    state.tray_visible.store(visible, Ordering::Relaxed);
    let guard = state.tray.lock().map_err(|_| "tray")?;
    let tray = guard.as_ref().ok_or("tray")?;
    tray.set_visible(visible).map_err(|_| "tray")?;
    Ok(())
}

#[tauri::command]
pub fn set_tray_menu_labels(
    state: State<'_, AppState>,
    open_text: String,
    help_text: String,
    last_text: String,
    copy_text: String,
    clear_text: String,
    quit_text: String,
) -> Result<(), String> {
    let guard = state.menu.lock().map_err(|_| "tray")?;
    let m = guard.as_ref().ok_or("tray")?;
    m.open.set_text(open_text).map_err(|_| "tray")?;
    m.help.set_text(help_text).map_err(|_| "tray")?;
    m.last.set_text(last_text).map_err(|_| "tray")?;
    m.copy.set_text(copy_text).map_err(|_| "tray")?;
    m.clear.set_text(clear_text).map_err(|_| "tray")?;
    m.quit.set_text(quit_text).map_err(|_| "tray")?;
    Ok(())
}

#[tauri::command]
pub fn set_shortcut(accelerator: String, click: bool, button: String) -> Result<(), String> {
    crate::shortcut::set_spec(&accelerator, click, &button)
}

#[tauri::command]
pub fn set_free_shortcut(enabled: bool, button: String) -> Result<(), String> {
    crate::shortcut::set_free(enabled, &button)
}

#[tauri::command]
pub fn set_overlay_prewarm(enabled: bool) -> Result<(), String> {
    crate::shortcut::set_prewarm(enabled)
}

#[tauri::command]
pub fn set_predictive(
    state: State<'_, AppState>,
    enabled: bool,
    crop: Option<bool>,
) -> Result<(), String> {
    if let Some(crop) = crop {
        state.pre_capture_crop.store(crop, Ordering::Relaxed);
    }
    crate::shortcut::set_predictive(enabled)
}

#[tauri::command]
pub fn set_cue_air(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<crate::air::CueAirInfo, String> {
    let _control = state.air_control.lock().map_err(|_| "air".to_string())?;
    if enabled {
        let mut air = state.cue_air.lock().map_err(|_| "air".to_string())?;
        if air.is_none() {
            *air = Some(crate::air::AirServer::start()?);
        }
        return Ok(air.as_ref().expect("air server").info());
    }
    let server = {
        let mut air = state.cue_air.lock().map_err(|_| "air".to_string())?;
        air.take()
    };
    if let Some(mut server) = server {
        server.stop();
    }
    Ok(crate::air::CueAirInfo::default())
}

#[tauri::command]
pub fn cue_air_status(
    state: State<'_, AppState>,
) -> Result<crate::air::CueAirInfo, String> {
    let air = state.cue_air.lock().map_err(|_| "air".to_string())?;
    Ok(air
        .as_ref()
        .map(crate::air::AirServer::info)
        .unwrap_or_default())
}

#[tauri::command]
pub fn regenerate_cue_air(
    state: State<'_, AppState>,
) -> Result<crate::air::CueAirInfo, String> {
    let _control = state.air_control.lock().map_err(|_| "air".to_string())?;
    let old = {
        let mut air = state.cue_air.lock().map_err(|_| "air".to_string())?;
        air.take()
    };
    if let Some(mut server) = old {
        server.stop();
    }
    let server = crate::air::AirServer::start()?;
    let info = server.info();
    let mut air = state.cue_air.lock().map_err(|_| "air".to_string())?;
    *air = Some(server);
    Ok(info)
}

#[tauri::command]
pub fn publish_cue_air(
    state: State<'_, AppState>,
    answer: String,
) -> Result<(), String> {
    let air = state.cue_air.lock().map_err(|_| "air".to_string())?;
    if let Some(server) = air.as_ref() {
        server.publish(&answer);
    }
    Ok(())
}

#[tauri::command]
pub fn set_mouse_trigger(
    mode: String,
    hold_ms: u64,
    move_tolerance: i32,
    shake_reversals: u8,
    shake_window_ms: u64,
    shake_min_delta: i32,
    shake_cooldown_ms: u64,
    hold_cooldown_ms: u64,
) -> Result<(), String> {
    let config = crate::shortcut::MouseTriggerConfig::new(
        &mode,
        hold_ms,
        move_tolerance,
        shake_reversals,
        shake_window_ms,
        shake_min_delta,
        shake_cooldown_ms,
        hold_cooldown_ms,
    )?;
    crate::shortcut::set_mouse_trigger(config)
}

#[tauri::command]
pub fn set_gesture_test(enabled: bool) {
    crate::shortcut::set_gesture_test(enabled);
}

#[tauri::command]
pub fn set_panic_shortcut(accelerator: String) -> Result<(), String> {
    crate::shortcut::set_panic_spec(&accelerator)
}

#[tauri::command]
pub fn set_last_shortcuts(show_accel: String, copy_accel: String) -> Result<(), String> {
    crate::shortcut::set_last_shortcuts(&show_accel, &copy_accel)
}

#[tauri::command]
pub fn set_shortcut_recording(recording: bool) {
    crate::shortcut::set_recording(recording);
}

#[tauri::command]
pub fn shortcut_installed() -> Result<(), String> {
    match crate::shortcut::installed_error() {
        Some(code) => Err(code.to_string()),
        None => Ok(()),
    }
}

const ALLOWED_LINKS: [&str; 4] = [
    "https://github.com/gguatit/cue",
    "https://github.com/gguatit",
    "https://cue.neikos.kr",
    "https://cue-lab.neikos.kr",
];

fn link_allowed(url: &str) -> bool {
    ALLOWED_LINKS
        .iter()
        .any(|l| url == *l || url.starts_with(&format!("{l}/")))
}

fn shell_open_verb(target: &str, verb: &str) -> Result<(), String> {
    use ::windows::core::{HSTRING, PCWSTR};
    use ::windows::Win32::UI::Shell::ShellExecuteW;
    use ::windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let op = HSTRING::from(verb);
    let file = HSTRING::from(target);
    let r = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(op.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (r.0 as isize) <= 32 {
        Err("link".into())
    } else {
        Ok(())
    }
}

fn shell_open(target: &str) -> Result<(), String> {
    shell_open_verb(target, "open")
}

#[tauri::command]
pub fn set_hide_from_taskbar(app: tauri::AppHandle, hidden: bool) -> Result<(), String> {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window("main") {
        w.set_skip_taskbar(hidden)
            .map_err(|_| "stealth".to_string())?;
    }
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStatus {
    pub keyboard_hook: bool,
    pub mouse_hook: bool,
    pub tray_visible: bool,
}

#[tauri::command]
pub fn runtime_status(state: State<'_, AppState>) -> RuntimeStatus {
    let (keyboard_hook, mouse_hook) = crate::shortcut::hook_status();
    RuntimeStatus {
        keyboard_hook,
        mouse_hook,
        tray_visible: state.tray_visible.load(Ordering::Relaxed),
    }
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeDiagnostics {
    pub overlay_created: bool,
    pub overlay_ready: bool,
    pub capture_in_flight: bool,
    pub pre_capture_cached: bool,
    pub content_protection: bool,
    pub cue_air_enabled: bool,
}

fn runtime_diagnostics_value(overlay_created: bool, state: &AppState) -> RuntimeDiagnostics {
    let overlay_ready = state
        .overlay_state
        .lock()
        .map(|delivery| delivery.ready)
        .unwrap_or_else(|poisoned| poisoned.into_inner().ready);
    let pre_capture_cached = state
        .pre_capture
        .lock()
        .map(|slot| slot.is_some())
        .unwrap_or_else(|poisoned| poisoned.into_inner().is_some());
    let cue_air_enabled = state
        .cue_air
        .lock()
        .map(|air| air.is_some())
        .unwrap_or_else(|poisoned| poisoned.into_inner().is_some());
    RuntimeDiagnostics {
        overlay_created,
        overlay_ready,
        capture_in_flight: state.capture_in_flight.load(Ordering::SeqCst),
        pre_capture_cached,
        content_protection: state.content_protection.load(Ordering::SeqCst),
        cue_air_enabled,
    }
}

#[tauri::command]
pub fn runtime_diagnostics(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<RuntimeDiagnostics, String> {
    use tauri::Manager;
    let overlay_created = app.get_webview_window("overlay").is_some();
    Ok(runtime_diagnostics_value(overlay_created, state.inner()))
}

#[tauri::command]
pub fn refresh_input(app: tauri::AppHandle) -> Result<(), String> {
    app.run_on_main_thread(crate::shortcut::refresh_hooks)
        .map_err(|_| "shortcut_unavailable".to_string())
}

#[derive(serde::Serialize)]
pub struct CaptureProtectionStatus {
    pub main: u32,
    pub overlay: Option<u32>,
}

#[tauri::command]
pub fn capture_protection_status(
    app: tauri::AppHandle,
) -> Result<CaptureProtectionStatus, String> {
    use tauri::Manager;
    let main = app.get_webview_window("main").ok_or("stealth")?;
    let overlay = app
        .get_webview_window("overlay")
        .map(|window| crate::windows::capture_affinity(&window))
        .transpose()?;
    Ok(CaptureProtectionStatus {
        main: crate::windows::capture_affinity(&main)?,
        overlay,
    })
}

#[tauri::command]
pub fn set_content_protection(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    use tauri::Manager;
    let previous = state.content_protection.load(Ordering::SeqCst);
    let mut failed = false;
    for label in ["main", "overlay"] {
        if let Some(w) = app.get_webview_window(label) {
            if crate::windows::set_capture_protection(&w, enabled).is_err() {
                failed = true;
            }
        }
    }
    if failed {
        for label in ["main", "overlay"] {
            if let Some(w) = app.get_webview_window(label) {
                let _ = crate::windows::set_capture_protection(&w, previous);
            }
        }
        state.content_protection.store(previous, Ordering::SeqCst);
        Err("stealth".into())
    } else {
        state.content_protection.store(enabled, Ordering::SeqCst);
        Ok(())
    }
}

fn explorer_open(target: &str) -> Result<(), String> {
    if crate::elevation::is_elevated() {
        // An elevated ShellExecute would launch the browser elevated too.
        std::process::Command::new(crate::elevation::windows_dir("explorer.exe"))
            .arg(target)
            .spawn()
            .map(|_| ())
            .map_err(|_| "link".to_string())
    } else {
        shell_open(target)
    }
}

#[tauri::command]
pub fn open_taskbar_settings() -> Result<(), String> {
    explorer_open("ms-settings:taskbar")
}

#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    if !link_allowed(&url) {
        return Err("link".into());
    }
    explorer_open(&url)
}

#[tauri::command]
pub fn system_accent() -> Result<String, String> {
    crate::appearance::system_accent()
}

#[tauri::command]
pub fn set_titlebar_theme(app: tauri::AppHandle, dark: bool) -> Result<(), String> {
    use tauri::Manager;
    let win = app.get_webview_window("main").ok_or("stealth")?;
    crate::windows::set_titlebar_theme(&win, dark)
}

#[tauri::command]
pub fn set_autostart(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let m = app.autolaunch();
    if enabled {
        let exe = std::env::current_exe().map_err(|_| "autostart".to_string())?;
        m.enable().map_err(|_| "autostart".to_string())?;
        if write_autostart_value(&app.package_info().name, &autostart_command(&exe)).is_err() {
            let _ = m.disable();
            return Err("autostart".into());
        }
        Ok(())
    } else {
        m.disable().map_err(|_| "autostart".to_string())
    }
}

fn autostart_command(exe: &std::path::Path) -> String {
    format!("\"{}\" --background", exe.display())
}

fn write_autostart_value(name: &str, value: &str) -> Result<(), String> {
    use ::windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE, REG_SZ,
    };
    use ::windows::core::{HSTRING, PCWSTR};
    unsafe {
        let mut key = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            ::windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run"),
            None,
            KEY_SET_VALUE,
            &mut key,
        )
        .0
            != 0
        {
            return Err("autostart".into());
        }
        let value_name = HSTRING::from(name);
        let mut wide: Vec<u16> = value.encode_utf16().collect();
        wide.push(0);
        let bytes =
            std::slice::from_raw_parts(wide.as_ptr().cast::<u8>(), wide.len() * std::mem::size_of::<u16>());
        let result = RegSetValueExW(
            key,
            PCWSTR(value_name.as_ptr()),
            None,
            REG_SZ,
            Some(bytes),
        );
        let _ = RegCloseKey(key);
        if result.0 != 0 {
            return Err("autostart".into());
        }
        Ok(())
    }
}

#[tauri::command]
pub fn get_autostart(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().map_err(|_| "autostart".to_string())
}

fn enable_guard() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|_| "guard".to_string())?;
    crate::guard::enable(&exe)
}

#[tauri::command]
pub async fn set_guard(enabled: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if enabled { enable_guard() } else { crate::guard::disable() }
    })
    .await
    .map_err(|_| "guard".to_string())?
}

#[tauri::command]
pub async fn repair_guard() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(enable_guard)
        .await
        .map_err(|_| "guard".to_string())?
}

#[tauri::command]
pub async fn repair_protection() -> Result<(), String> {
    let result = tauri::async_runtime::spawn_blocking(|| {
        crate::elevation::clear_repair_pending();
        let exe = std::env::current_exe().map_err(|_| "guard".to_string())?;
        let admin_path = crate::elevation::is_admin_path(&exe);
        let admin_mode = crate::elevation::service_installed()
            || crate::elevation::program_marker_exists();
        if crate::elevation::can_repair_admin(crate::elevation::is_elevated(), admin_path, admin_mode)
        {
            if crate::elevation::service_installed() {
                crate::elevation::stop_service();
            }
            crate::elevation::harden_program_dir()?;
            crate::elevation::ensure_guard_copy()?;
            crate::elevation::write_service_config(&exe, &crate::elevation::current_user())?;
            crate::elevation::clear_legacy_config();
            crate::elevation::create_program_marker()?;
            crate::elevation::install_elevated_task(&exe)?;
            crate::elevation::install_service()?;
            crate::elevation::clear_admin_prepare_failed();
        } else {
            if admin_mode {
                return Err("admin".into());
            }
            if crate::guard::armed() {
                let guard = crate::elevation::ensure_user_guard_copy()?;
                crate::elevation::install_user_tasks(&exe, &guard)?;
            }
        }
        if !crate::guard::armed() {
            return crate::guard::enable(&exe);
        }
        Ok(())
    })
    .await
    .map_err(|_| "guard".to_string())?;
    if result.is_err() {
        crate::elevation::record_admin_prepare_failure();
    }
    result
}

#[tauri::command]
pub fn guard_enabled() -> bool {
    crate::guard::armed()
}

#[tauri::command]
pub async fn protection_status() -> Result<crate::elevation::ProtectionStatus, String> {
    tauri::async_runtime::spawn_blocking(crate::elevation::status)
        .await
        .map_err(|_| "guard".to_string())
}

#[tauri::command]
pub async fn check_update(
    app: tauri::AppHandle,
) -> Result<Option<crate::updates::UpdateInfo>, String> {
    crate::updates::check(&app).await
}

#[tauri::command]
pub async fn preflight_update(
    app: tauri::AppHandle,
) -> Result<crate::updates::UpdatePreflight, String> {
    crate::updates::preflight(&app).await
}

#[tauri::command]
pub async fn install_update(app: tauri::AppHandle) -> Result<(), String> {
    crate::updates::install(&app).await
}

#[tauri::command]
pub fn cleanup_update_files() -> crate::updates::CleanupResult {
    crate::updates::cleanup_temp_installers_now()
}

#[tauri::command]
pub async fn add_defender_exclusion() -> Result<crate::elevation::DefenderAddResult, String> {
    tauri::async_runtime::spawn_blocking(crate::elevation::add_defender_exclusion)
        .await
        .map_err(|_| "defender".to_string())?
}

#[tauri::command]
pub async fn defender_exclusion_status() -> Result<crate::elevation::DefenderStatus, String> {
    tauri::async_runtime::spawn_blocking(crate::elevation::defender_status)
        .await
        .map_err(|_| "defender".to_string())
}

#[tauri::command]
pub fn take_repair_pending() -> bool {
    crate::elevation::take_repair_pending()
}

#[tauri::command]
pub fn set_admin_mode(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|_| "admin".to_string())?;
    if !enabled {
        // A manual "Run as administrator" is not admin mode: do not delete the
        // survival-guard tasks when nothing was ever configured.
        if !crate::elevation::program_marker_exists()
            && !crate::elevation::service_installed()
            && !crate::elevation::task_exists(crate::elevation::ELEVATED_TASK)
        {
            return Ok(());
        }
        if crate::elevation::is_elevated() {
            crate::guard::teardown()?;
            return Ok(());
        }
        if !crate::elevation::service_installed() {
            crate::elevation::delete_tasks()?;
            crate::elevation::remove_program_marker()?;
            crate::elevation::clear_admin_prepare_failed();
            return Ok(());
        }
        // Removing the service needs elevation: re-run the protected copy once,
        // then tear everything down and exit.
        let admin = crate::elevation::admin_app_for(&exe)?;
        crate::elevation::relaunch_elevated_exe(&admin, "--admin-teardown")?;
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(400));
            app.exit(0);
        });
        return Ok(());
    }
    let admin = crate::elevation::admin_app_for(&exe)?;
    let user = crate::elevation::current_user();
    crate::elevation::mark_repair_pending();
    if let Err(error) = crate::elevation::relaunch_elevated_exe(
        &admin,
        &format!("--admin-setup --user \"{user}\""),
    ) {
        crate::elevation::clear_repair_pending();
        return Err(error);
    }
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(400));
        app.exit(0);
    });
    Ok(())
}

#[tauri::command]
pub fn quit_app(app: tauri::AppHandle) {
    crate::guard::disarm();
    app.exit(0);
}

#[tauri::command]
pub fn tray_icon_shown() -> bool {
    read_promoted().unwrap_or(true)
}

pub(crate) fn promote_tray_icon_once() {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let exe = exe.to_string_lossy().to_string();
    for _ in 0..10 {
        if try_promote_tray_icon(&exe).is_some() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
}

fn should_promote(own_promoted: bool, already_promoted: bool, other_promoted: bool) -> bool {
    !own_promoted && !already_promoted && other_promoted
}

fn is_cue_exe(path: &str) -> bool {
    std::path::Path::new(path)
        .file_name()
        .map(|name| name.to_string_lossy().eq_ignore_ascii_case("cue.exe"))
        .unwrap_or(false)
}

fn normalize_icon_path(path: &str) -> String {
    const PROGRAM_FILES: &str = "{6D809377-6AF0-444B-8957-A3773F02200E}";
    const PROGRAM_FILES_X86: &str = "{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}";
    let path = path.trim();
    for (guid, env) in [
        (PROGRAM_FILES, "ProgramFiles"),
        (PROGRAM_FILES_X86, "ProgramFiles(x86)"),
    ] {
        if let Some(rest) = path.strip_prefix(guid) {
            if let Ok(root) = std::env::var(env) {
                if !root.is_empty() {
                    return format!("{}{}", root.trim_end_matches('\\'), rest);
                }
            }
        }
    }
    path.to_string()
}

fn same_icon_path(a: &str, b: &str) -> bool {
    normalize_icon_path(a).eq_ignore_ascii_case(&normalize_icon_path(b))
}

fn try_promote_tray_icon(exe: &str) -> Option<()> {
    use ::windows::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_READ, KEY_SET_VALUE, REG_DWORD,
    };
    use ::windows::core::{PCWSTR, PWSTR};
    unsafe {
        let mut root = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            ::windows::core::w!("Control Panel\\NotifyIconSettings"),
            None,
            KEY_READ,
            &mut root,
        )
        .0 != 0
        {
            return Some(());
        }
        let mut index = 0u32;
        let mut own_name: Option<Vec<u16>> = None;
        let mut own_promoted = false;
        let mut own_marked = false;
        let mut other_promoted = false;
        loop {
            let mut name = [0u16; 256];
            let mut len = name.len() as u32;
            if RegEnumKeyExW(
                root,
                index,
                Some(PWSTR(name.as_mut_ptr())),
                &mut len,
                None,
                None,
                None,
                None,
            )
            .0 != 0
            {
                break;
            }
            index += 1;
            let mut sub = HKEY::default();
            if RegOpenKeyExW(root, PCWSTR(name.as_ptr()), None, KEY_READ, &mut sub).0 != 0 {
                continue;
            }
            if let Some(path) = read_string_value(sub, ::windows::core::w!("ExecutablePath")) {
                let promoted =
                    read_dword_value(sub, ::windows::core::w!("IsPromoted")).unwrap_or(0) != 0;
                if same_icon_path(&path, exe) {
                    let mut owned = name[..len as usize].to_vec();
                    owned.push(0);
                    own_name = Some(owned);
                    own_promoted = promoted;
                    own_marked =
                        read_dword_value(sub, ::windows::core::w!("CuePromoted")).is_some();
                } else if promoted && is_cue_exe(&path) {
                    other_promoted = true;
                }
            }
            let _ = RegCloseKey(sub);
        }
        let result = match own_name {
            None => None,
            Some(name) => {
                if should_promote(own_promoted, own_marked, other_promoted) {
                    let mut own = HKEY::default();
                    if RegOpenKeyExW(
                        root,
                        PCWSTR(name.as_ptr()),
                        None,
                        KEY_READ | KEY_SET_VALUE,
                        &mut own,
                    )
                    .0 == 0
                    {
                        let one = 1u32.to_le_bytes();
                        if RegSetValueExW(
                            own,
                            ::windows::core::w!("IsPromoted"),
                            None,
                            REG_DWORD,
                            Some(&one),
                        )
                        .0 == 0
                        {
                            let _ = RegSetValueExW(
                                own,
                                ::windows::core::w!("CuePromoted"),
                                None,
                                REG_DWORD,
                                Some(&one),
                            );
                        }
                        let _ = RegCloseKey(own);
                    }
                }
                Some(())
            }
        };
        let _ = RegCloseKey(root);
        result
    }
}

// ponytail: Win11 NotifyIconSettings 기반 휴리스틱. 항목이 없거나 열거 실패면 true(안내를 막지 않음).
fn read_promoted() -> Option<bool> {
    use ::windows::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
    };
    use ::windows::core::PCWSTR;
    unsafe {
        let exe = std::env::current_exe().ok()?.to_string_lossy().to_string();
        let mut root = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            ::windows::core::w!("Control Panel\\NotifyIconSettings"),
            None,
            KEY_READ,
            &mut root,
        )
        .0 != 0
        {
            return None;
        }
        let mut index = 0u32;
        let mut found: Option<bool> = None;
        loop {
            let mut name = [0u16; 256];
            let mut len = name.len() as u32;
            if RegEnumKeyExW(
                root,
                index,
                Some(::windows::core::PWSTR(name.as_mut_ptr())),
                &mut len,
                None,
                None,
                None,
                None,
            )
            .0 != 0
            {
                break;
            }
            index += 1;
            let mut sub = HKEY::default();
            if RegOpenKeyExW(root, PCWSTR(name.as_ptr()), None, KEY_READ, &mut sub).0 != 0 {
                continue;
            }
            if let Some(path) = read_string_value(sub, ::windows::core::w!("ExecutablePath")) {
                if same_icon_path(&path, &exe) {
                    let v = read_dword_value(sub, ::windows::core::w!("IsPromoted")).unwrap_or(0);
                    found = Some(v != 0);
                }
            }
            let _ = RegCloseKey(sub);
        }
        let _ = RegCloseKey(root);
        found
    }
}

unsafe fn read_string_value(
    key: ::windows::Win32::System::Registry::HKEY,
    name: ::windows::core::PCWSTR,
) -> Option<String> {
    use ::windows::Win32::System::Registry::{RegQueryValueExW, REG_NONE};
    let mut ty = REG_NONE;
    let mut size = 0u32;
    if RegQueryValueExW(key, name, None, Some(&mut ty), None, Some(&mut size)).0 != 0 {
        return None;
    }
    let mut buf = vec![0u8; size as usize];
    if RegQueryValueExW(
        key,
        name,
        None,
        Some(&mut ty),
        Some(buf.as_mut_ptr()),
        Some(&mut size),
    )
    .0 != 0
    {
        return None;
    }
    let wide: Vec<u16> = buf
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();
    String::from_utf16(&wide).ok().map(|s| s.trim_end_matches('\0').to_string())
}

unsafe fn read_dword_value(
    key: ::windows::Win32::System::Registry::HKEY,
    name: ::windows::core::PCWSTR,
) -> Option<u32> {
    use ::windows::Win32::System::Registry::{RegQueryValueExW, REG_NONE};
    let mut ty = REG_NONE;
    let mut size = 4u32;
    let mut val = 0u32;
    if RegQueryValueExW(
        key,
        name,
        None,
        Some(&mut ty),
        Some(&mut val as *mut u32 as *mut u8),
        Some(&mut size),
    )
    .0 != 0
    {
        return None;
    }
    Some(val)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};

    #[test]
    fn flag_guard_resets_on_drop() {
        let flag = AtomicBool::new(true);
        {
            let _guard = FlagGuard(&flag);
            assert!(flag.load(Ordering::SeqCst));
        }
        assert!(!flag.load(Ordering::SeqCst));
    }

    #[test]
    fn consensus_choice_merges_usage_and_reports_mismatch() {
        let (answers, usage, verification, fallback_used) = consensus_choice(
            Ok((
                vec!["B".to_string()],
                crate::ai::Usage::new(Some(10), Some(5), None),
                false,
            )),
            Ok((
                vec!["C".to_string()],
                crate::ai::Usage::new(Some(2), Some(1), None),
                false,
            )),
        )
        .unwrap();
        assert_eq!(answers, vec!["B".to_string()]);
        assert_eq!(usage.and_then(|usage| usage.total), Some(18));
        assert!(!verification.matched);
        assert!(!fallback_used);
        assert_eq!(verification.secondary, vec!["C".to_string()]);

        let (_, _, one_error, fallback_used) = consensus_choice(
            Ok((vec!["B".to_string()], None, true)),
            Err("network".to_string()),
        )
        .unwrap();
        assert_eq!(one_error.error.as_deref(), Some("network"));
        assert!(fallback_used);

        assert_eq!(
            consensus_choice(Err("empty".to_string()), Err("network".to_string())).unwrap_err(),
            "empty"
        );
    }

    #[test]
    fn maps_capture_box_into_monitor_space() {
        let monitor = crate::capture::MonitorRect {
            x: 0,
            y: 0,
            w: 1000,
            h: 500,
        };
        let cap = crate::capture::Capture {
            b64: String::new(),
            img_w: 400,
            img_h: 200,
            cursor_x: 0,
            cursor_y: 0,
            monitor,
            view: crate::capture::MonitorRect {
                x: 100,
                y: 50,
                w: 400,
                h: 200,
            },
        };
        let b = monitor_box(
            crate::ai::HighlightBox {
                x: 0.25,
                y: 0.25,
                w: 0.5,
                h: 0.5,
            },
            &cap,
        );
        assert!((b.x - 0.2).abs() < 1e-9);
        assert!((b.y - 0.2).abs() < 1e-9);
        assert!((b.w - 0.2).abs() < 1e-9);
        assert!((b.h - 0.2).abs() < 1e-9);
    }

    #[test]
    fn answer_payload_serializes_choice_and_text() {
        let choice = AnswerPayload::Choice {
            answers: vec!["B".to_string()],
            verification: None,
            usage: None,
            highlight: None,
            fallback: None,
            timings: None,
        };
        assert_eq!(
            serde_json::to_value(&choice).unwrap(),
            serde_json::json!({ "kind": "choice", "answers": ["B"] })
        );
        let verified = AnswerPayload::Choice {
            answers: vec!["B".to_string()],
            verification: Some(Verification {
                matched: false,
                candidates_matched: false,
                secondary: vec!["C".to_string()],
                error: None,
            }),
            usage: None,
            highlight: None,
            fallback: None,
            timings: None,
        };
        assert_eq!(
            serde_json::to_value(&verified).unwrap(),
            serde_json::json!({
                "kind": "choice",
                "answers": ["B"],
                "verification": {
                    "matched": false,
                    "candidatesMatched": false,
                    "secondary": ["C"]
                }
            })
        );
        let none = AnswerPayload::None {
            reason: "empty".to_string(),
            timings: None,
        };
        assert_eq!(
            serde_json::to_value(&none).unwrap(),
            serde_json::json!({ "kind": "none", "reason": "empty" })
        );
        let text = AnswerPayload::Text {
            text: "설명형 답변".to_string(),
            usage: None,
            streamed: false,
            fallback: None,
            timings: None,
        };
        assert_eq!(
            serde_json::to_value(&text).unwrap(),
            serde_json::json!({ "kind": "text", "text": "설명형 답변", "streamed": false })
        );
        let timed = AnswerPayload::Text {
            text: "설명형 답변".to_string(),
            usage: None,
            streamed: true,
            fallback: Some(true),
            timings: Some(RequestTimings {
                capture_ms: 5,
                request_ms: 20,
                first_token_ms: Some(10),
                total_ms: 25,
            }),
        };
        assert_eq!(
            serde_json::to_value(&timed).unwrap(),
            serde_json::json!({
                "kind": "text",
                "text": "설명형 답변",
                "streamed": true,
                "fallback": true,
                "timings": {
                    "captureMs": 5,
                    "requestMs": 20,
                    "firstTokenMs": 10,
                    "totalMs": 25
                }
            })
        );
    }

    #[test]
    fn clipboard_text_is_nul_terminated_utf16() {
        assert_eq!(clipboard_wide("A광"), vec![0x41, 0xAD11, 0]);
    }

    #[test]
    fn autostart_command_quotes_paths_with_spaces() {
        assert_eq!(
            autostart_command(std::path::Path::new(r"C:\Program Files\Cue\cue.exe")),
            r#""C:\Program Files\Cue\cue.exe" --background"#
        );
    }

    #[test]
    fn external_links_are_allowlisted() {
        assert!(link_allowed("https://github.com/gguatit/cue"));
        assert!(link_allowed("https://github.com/gguatit/cue/issues"));
        assert!(link_allowed("https://github.com/gguatit"));
        assert!(link_allowed("https://github.com/gguatit/"));
        assert!(link_allowed("https://cue.neikos.kr"));
        assert!(link_allowed("https://cue-lab.neikos.kr"));
        assert!(link_allowed("https://cue-lab.neikos.kr/prompts/cue-prompts.md"));
        assert!(!link_allowed("https://example.com"));
        assert!(!link_allowed("http://github.com/gguatit"));
        assert!(!link_allowed("http://cue.neikos.kr"));
        assert!(!link_allowed("https://cue.neikos.kr@evil.example"));
        assert!(!link_allowed("https://cue.neikos.kr.evil.example"));
        assert!(!link_allowed("ms-settings:taskbar"));
        assert!(!link_allowed("https://github.com/gguatit@evil.example"));
        assert!(!link_allowed("https://github.com/gguatit-foo"));
    }

    #[tokio::test]
    async fn wait_cancel_returns_when_the_generation_changes() {
        let (tx, mut rx) = tokio::sync::watch::channel(0u64);
        let mine = *rx.borrow();
        let waiter = tokio::spawn(async move {
            wait_cancel(&mut rx, mine).await;
        });
        tx.send(1).unwrap();
        waiter.await.unwrap();
    }

    #[test]
    fn cancel_generation_wraps() {
        let value = u64::MAX;
        assert_eq!(next_generation(value), 0);
    }

    #[test]
    fn known_folder_tray_paths_match_program_files() {
        let root = std::env::var("ProgramFiles").unwrap();
        let guid = "{6D809377-6AF0-444B-8957-A3773F02200E}";
        assert!(same_icon_path(
            &format!("{guid}\\Cue\\cue.exe"),
            &format!("{root}\\Cue\\cue.exe")
        ));
        assert!(same_icon_path(
            r"C:\ProgramData\Cue\cue.exe",
            r"c:\programdata\cue\CUE.EXE"
        ));
    }

    #[test]
    fn tray_promotion_only_copies_a_visible_cue_icon() {
        assert!(should_promote(false, false, true));
        assert!(!should_promote(true, false, true));
        assert!(!should_promote(false, true, true));
        assert!(!should_promote(false, false, false));
    }

    #[test]
    fn cue_executable_matching_is_case_insensitive() {
        assert!(is_cue_exe(r"C:\ProgramData\Cue\cue.exe"));
        assert!(is_cue_exe(r"C:\home\Cue_App\Cue\CUE.EXE"));
        assert!(!is_cue_exe(r"C:\ProgramData\Cue\cue-guard.exe"));
        assert!(!is_cue_exe(r"C:\ProgramData\Cue\cue.exe.bak"));
    }

    #[test]
    fn verifier_ignores_primary_extra_parameters() {
        let provider = verify_provider(
            "openai",
            "https://api.openai.com/v1",
            "gpt-4o-mini",
            "key",
            None,
            None,
            None,
        );
        assert_eq!(provider.extra, "");
        assert!(provider.trace.is_none());
    }

    #[test]
    fn precapture_cache_requires_matching_crop_and_cursor() {
        let monitor = crate::capture::MonitorRect { x: 0, y: 0, w: 1920, h: 1080 };
        let raw = RawCapture {
            data: Vec::new(),
            w: 1920,
            h: 1080,
            cursor: (100, 100),
            monitor,
            view: monitor,
            cropped: false,
            at: std::time::Instant::now(),
        };
        assert!(cache_shape_matches(&raw, false, monitor, (110, 100)));
        assert!(!cache_shape_matches(&raw, true, monitor, (100, 100)));
        assert!(!cache_shape_matches(&raw, false, monitor, (125, 100)));
    }

    #[test]
    fn fallback_profile_rejects_builtin_or_unknown_protocol_override() {
        assert_eq!(
            resolve_fallback_profile(
                "openai",
                "https://api.openai.com/v1",
                "gpt-5.5",
                false,
                Some("chat")
            )
            .unwrap_err(),
            "config"
        );
        assert_eq!(
            resolve_fallback_profile(
                "opencode",
                "https://opencode.ai/inference/openai/v1",
                "claude-sonnet-4-5",
                false,
                Some("anthropic")
            )
            .unwrap_err(),
            "config"
        );
        assert_eq!(
            resolve_fallback_profile("", "", "", false, Some("bogus")).unwrap_err(),
            "config"
        );
    }

    #[test]
    fn fallback_profile_provider_carries_protocol_and_prompts() {
        let prompts = crate::ai::PromptOverrides {
            choice: Some("custom".into()),
            ..Default::default()
        };
        let trace = crate::trace::Trace::new();
        trace.set_options(true, false, 30);
        let profile = FallbackProfile {
            preset: "custom".into(),
            base_url: "http://127.0.0.1:11434/v1".into(),
            model: "m".into(),
            key: "k".into(),
            protocol: Some(crate::ai::Api::Google),
        };
        let provider = profile.provider(Some(&prompts), Some(&trace));
        assert_eq!(provider.protocol, Some(crate::ai::Api::Google));
        assert_eq!(provider.extra, "");
        assert!(provider.trace.is_some());
        assert!(profile.provider(None, None).trace.is_none());
        assert_eq!(
            provider.prompts.and_then(|p| p.choice.as_deref()),
            Some("custom")
        );
    }

    #[test]
    fn verifier_inherits_primary_protocol_and_prompts() {
        let prompts = crate::ai::PromptOverrides {
            choice_highlight: Some("highlight".into()),
            ..Default::default()
        };
        let trace = crate::trace::Trace::new();
        trace.set_options(true, false, 30);
        let provider = verify_provider(
            "custom",
            "https://proxy.example/v1",
            "verifier",
            "key",
            Some(crate::ai::Api::Anthropic),
            Some(&prompts),
            Some(&trace),
        );
        assert_eq!(provider.extra, "");
        assert_eq!(provider.protocol, Some(crate::ai::Api::Anthropic));
        assert!(provider.trace.is_some());
        assert_eq!(
            provider.prompts.and_then(|p| p.choice_highlight.as_deref()),
            Some("highlight")
        );
    }

    #[test]
    fn dev_prompt_defaults_command_returns_all_templates() {
        let defaults = dev_prompt_defaults();
        let json = serde_json::to_value(&defaults).unwrap();
        for key in [
            "choice",
            "choiceHighlight",
            "text",
            "free",
            "paraphrase",
            "repair",
        ] {
            assert!(json.get(key).and_then(|v| v.as_str()).is_some(), "{key}");
        }
    }

    struct TestReply {
        status: u16,
        body: String,
    }

    fn capture_sequence(replies: Vec<TestReply>) -> (String, std::sync::Arc<std::sync::Mutex<Vec<String>>>) {
        use std::io::{BufRead, BufReader, Read, Write};
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let seen_clone = seen.clone();
        std::thread::spawn(move || {
            for reply in replies {
                let (mut stream, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut request = String::new();
                let mut len = 0usize;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap_or(0) == 0 {
                        break;
                    }
                    request.push_str(&line);
                    if line == "\r\n" {
                        break;
                    }
                    let lower = line.to_ascii_lowercase();
                    if let Some(value) = lower.strip_prefix("content-length:") {
                        len = value.trim().parse().unwrap_or(0);
                    }
                }
                let mut body = vec![0u8; len];
                let _ = reader.read_exact(&mut body);
                request.push_str(&String::from_utf8_lossy(&body));
                seen_clone.lock().unwrap().push(request);
                let reason = if reply.status == 200 { "OK" } else { "Error" };
                let head = format!(
                    "HTTP/1.1 {} {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    reply.status,
                    reason,
                    reply.body.len()
                );
                stream.write_all(head.as_bytes()).unwrap();
                stream.write_all(reply.body.as_bytes()).unwrap();
                stream.flush().unwrap();
            }
        });
        (format!("http://{addr}/v1"), seen)
    }

    #[test]
    fn fallback_profile_wire_uses_its_protocol() {
        let google_ok = serde_json::json!({
            "candidates": [{"content": {"parts": [{"text": "{\"answers\":[\"B\"]}"}]}}]
        })
        .to_string();
        let (base, seen) = capture_sequence(vec![
            TestReply {
                status: 400,
                body: "{\"error\":{\"type\":\"ModelProtocolUnsupported\"}}".into(),
            },
            TestReply {
                status: 200,
                body: google_ok,
            },
        ]);
        let trace = crate::trace::Trace::new();
        trace.set_options(true, false, 30);
        let primary = crate::ai::Provider {
            preset: "custom",
            base_url: &base,
            model: "m1",
            extra: "",
            key: "k1",
            protocol: Some(crate::ai::Api::Anthropic),
            prompts: None,
            trace: Some(&trace),
        };
        let profile = FallbackProfile {
            preset: "custom".into(),
            base_url: base.clone(),
            model: "m2".into(),
            key: "k2".into(),
            protocol: Some(crate::ai::Api::Google),
        };
        let (answers, _, fallback_used) = tauri::async_runtime::block_on(async {
            let client = reqwest::Client::builder().no_proxy().build().unwrap();
            answers_with_fallback(
                &client,
                &primary,
                None,
                Some(&profile),
                "image",
                10,
                20,
                100,
                200,
                std::time::Instant::now(),
            )
            .await
        })
        .unwrap();
        assert!(fallback_used);
        assert_eq!(answers, vec!["B"]);
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 2);
        assert!(seen[0].starts_with("POST /v1/messages "), "{}", seen[0]);
        assert!(seen[0].to_ascii_lowercase().contains("x-api-key: k1"));
        assert!(
            seen[1].starts_with("POST /v1/models/m2:generateContent "),
            "{}",
            seen[1]
        );
        assert!(seen[1].to_ascii_lowercase().contains("x-goog-api-key: k2"));
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 2);
        assert_eq!(snap.entries[0].model, "m2");
        assert_eq!(snap.entries[0].status, Some(200));
        assert_eq!(snap.entries[1].model, "m1");
        assert_eq!(snap.entries[1].status, Some(400));
        assert_eq!(snap.entries[1].error.as_deref(), Some("model_protocol"));
        let serialized = serde_json::to_string(&snap).unwrap();
        assert!(!serialized.contains("k1"));
        assert!(!serialized.contains("k2"));
    }

    #[test]
    fn app_state_trace_defaults_and_trace_operations() {
        let state = AppState::default();
        let snap = state.ai_trace.snapshot();
        assert!(!snap.enabled);
        assert!(!snap.include_screenshots);
        assert_eq!(snap.max_entries, crate::trace::DEFAULT_MAX_ENTRIES);
        assert!(snap.entries.is_empty());
        state.ai_trace.set_options(true, true, 42);
        let snap = state.ai_trace.snapshot();
        assert!(snap.enabled);
        assert!(snap.include_screenshots);
        assert_eq!(snap.max_entries, 42);
        state.ai_trace.clear();
        let snap = state.ai_trace.snapshot();
        assert!(snap.enabled);
        assert!(snap.entries.is_empty());
        assert_eq!(snap.total_bytes, 0);
    }

    #[test]
    fn verifier_provider_requests_are_traced() {
        let ok = serde_json::json!({
            "choices": [{"message": {"content": "{\"answers\":[\"B\"]}"}}]
        })
        .to_string();
        let (base, _seen) = capture_sequence(vec![TestReply {
            status: 200,
            body: ok,
        }]);
        let trace = crate::trace::Trace::new();
        trace.set_options(true, false, 30);
        let provider = verify_provider(
            "custom",
            &base,
            "verifier-model",
            "k1",
            None,
            None,
            Some(&trace),
        );
        let (answers, _) = tauri::async_runtime::block_on(async {
            let client = reqwest::Client::builder().no_proxy().build().unwrap();
            crate::ai::request_answers(&client, &provider, "image", 10, 20, 100, 200)
                .await
        })
        .unwrap();
        assert_eq!(answers, vec!["B"]);
        let snap = trace.snapshot();
        assert_eq!(snap.entries.len(), 1);
        assert_eq!(snap.entries[0].kind, "generate");
        assert_eq!(snap.entries[0].model, "verifier-model");
        assert_eq!(snap.entries[0].status, Some(200));
    }

    #[test]
    fn runtime_diagnostics_serializes_camel_case_booleans() {
        let diagnostics = RuntimeDiagnostics {
            overlay_created: true,
            overlay_ready: false,
            capture_in_flight: true,
            pre_capture_cached: false,
            content_protection: true,
            cue_air_enabled: false,
        };
        let value = serde_json::to_value(&diagnostics).unwrap();
        assert_eq!(
            value,
            serde_json::json!({
                "overlayCreated": true,
                "overlayReady": false,
                "captureInFlight": true,
                "preCaptureCached": false,
                "contentProtection": true,
                "cueAirEnabled": false
            })
        );
    }

    #[test]
    fn runtime_diagnostics_reads_current_state() {
        let state = AppState::default();
        let defaults = runtime_diagnostics_value(false, &state);
        assert!(!defaults.overlay_created);
        assert!(!defaults.overlay_ready);
        assert!(!defaults.capture_in_flight);
        assert!(!defaults.pre_capture_cached);
        assert!(defaults.content_protection);
        assert!(!defaults.cue_air_enabled);

        state.overlay_state.lock().unwrap().ready = true;
        state.capture_in_flight.store(true, Ordering::SeqCst);
        state.content_protection.store(false, Ordering::SeqCst);
        *state.pre_capture.lock().unwrap() = Some(RawCapture {
            data: Vec::new(),
            w: 1,
            h: 1,
            cursor: (0, 0),
            monitor: crate::capture::MonitorRect {
                x: 0,
                y: 0,
                w: 1,
                h: 1,
            },
            view: crate::capture::MonitorRect {
                x: 0,
                y: 0,
                w: 1,
                h: 1,
            },
            cropped: false,
            at: Instant::now(),
        });
        let diagnostics = runtime_diagnostics_value(true, &state);
        assert!(diagnostics.overlay_created);
        assert!(diagnostics.overlay_ready);
        assert!(diagnostics.capture_in_flight);
        assert!(diagnostics.pre_capture_cached);
        assert!(!diagnostics.content_protection);
        assert!(!diagnostics.cue_air_enabled);
    }

    #[test]
    fn developer_file_kinds_map_to_fixed_names() {
        assert_eq!(
            DeveloperFileKind::parse("settings").unwrap().file_name(),
            "settings.json"
        );
        assert_eq!(
            DeveloperFileKind::parse("requestSettings")
                .unwrap()
                .file_name(),
            "request-settings.json"
        );
        assert_eq!(
            DeveloperFileKind::parse("prompts").unwrap().file_name(),
            "prompts.json"
        );
    }

    #[test]
    fn invalid_developer_file_kind_is_rejected() {
        assert_eq!(DeveloperFileKind::parse("other").unwrap_err(), "developer_file");
        assert_eq!(DeveloperFileKind::parse("../settings").unwrap_err(), "developer_file");
        assert_eq!(DeveloperFileKind::parse("settings.json").unwrap_err(), "developer_file");
        assert_eq!(DeveloperFileKind::parse("").unwrap_err(), "developer_file");
    }

    #[test]
    fn developer_file_write_read_remove_roundtrip() {
        let dir = std::env::temp_dir().join(format!(
            "cue-developer-file-test-{}",
            rand::random::<u64>()
        ));
        let kind = DeveloperFileKind::Prompts;
        let path = write_developer_file_in(&dir, kind, "{\"choice\":\"x\"}").unwrap();
        assert_eq!(path, dir.join("prompts.json"));
        assert_eq!(
            read_developer_file_in(&dir, kind).unwrap().as_deref(),
            Some("{\"choice\":\"x\"}")
        );
        write_developer_file_in(&dir, kind, "{\"choice\":\"y\"}").unwrap();
        assert_eq!(
            read_developer_file_in(&dir, kind).unwrap().as_deref(),
            Some("{\"choice\":\"y\"}")
        );
        assert_eq!(read_developer_file_in(&dir, DeveloperFileKind::Settings).unwrap(), None);
        let unrelated = dir.join("keep.txt");
        std::fs::write(&unrelated, "keep").unwrap();
        remove_developer_files_in(&dir).unwrap();
        assert!(!path.exists());
        assert!(unrelated.exists());
        assert_eq!(read_developer_file_in(&dir, kind).unwrap(), None);
        remove_developer_files_in(&dir).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn developer_file_rejects_oversized_content_and_preserves_existing() {
        let dir = std::env::temp_dir().join(format!(
            "cue-developer-file-test-{}",
            rand::random::<u64>()
        ));
        let kind = DeveloperFileKind::Settings;
        write_developer_file_in(&dir, kind, "{\"ok\":true}").unwrap();
        let content = "x".repeat(DEVELOPER_FILE_MAX_BYTES + 1);
        assert_eq!(
            write_developer_file_in(&dir, kind, &content).unwrap_err(),
            "developer_file"
        );
        assert_eq!(
            read_developer_file_in(&dir, kind).unwrap().as_deref(),
            Some("{\"ok\":true}")
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn developer_file_accepts_exact_byte_limit_and_enforces_read_cap() {
        let dir = std::env::temp_dir().join(format!(
            "cue-developer-file-test-{}",
            rand::random::<u64>()
        ));
        let kind = DeveloperFileKind::RequestSettings;
        let exact = "x".repeat(DEVELOPER_FILE_MAX_BYTES);
        let path = write_developer_file_in(&dir, kind, &exact).unwrap();
        assert_eq!(read_developer_file_in(&dir, kind).unwrap(), Some(exact));
        std::fs::write(&path, "x".repeat(DEVELOPER_FILE_MAX_BYTES + 1)).unwrap();
        assert_eq!(read_developer_file_in(&dir, kind).unwrap_err(), "developer_file");
        std::fs::write(&path, [0xffu8, 0xfe]).unwrap();
        assert_eq!(read_developer_file_in(&dir, kind).unwrap_err(), "developer_file");
        let korean = "가".repeat(DEVELOPER_FILE_MAX_BYTES / 3);
        write_developer_file_in(&dir, kind, &korean).unwrap();
        assert_eq!(read_developer_file_in(&dir, kind).unwrap(), Some(korean));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn developer_editor_falls_back_without_json_association() {
        let target = r"C:\Temp\Cue\developer\settings.json";
        let (program, args) = developer_fallback_command(false, true, target);
        assert_eq!(program.file_name().unwrap(), "notepad.exe");
        assert_eq!(args, vec![target.to_string()]);
        let (program, args) = developer_fallback_command(true, true, target);
        assert_eq!(program.file_name().unwrap(), "OpenWith.exe");
        assert_eq!(args, vec![target.to_string()]);
        let (program, args) = developer_fallback_command(true, false, target);
        assert_eq!(program.file_name().unwrap(), "rundll32.exe");
        assert_eq!(
            args,
            vec!["shell32.dll,OpenAs_RunDLL".to_string(), target.to_string()]
        );
    }

    #[test]
    fn developer_editor_files_serializes_camel_case() {
        let files = DeveloperEditorFiles {
            settings: Some("{}".into()),
            request_settings: None,
            prompts: None,
        };
        let value = serde_json::to_value(&files).unwrap();
        assert_eq!(value["settings"], "{}");
        assert!(value["requestSettings"].is_null());
        assert!(value["prompts"].is_null());
    }
}
