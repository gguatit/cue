use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use ::windows::core::BOOL;
use ::windows::Win32::Foundation::{CloseHandle, FALSE, HWND, LPARAM, TRUE};
use ::windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use ::windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetForegroundWindow, GetWindowTextLengthW, GetWindowTextW, IsWindowVisible,
};

const MEETING_PROCESSES: [&str; 9] = [
    "zoom.exe",
    "teams.exe",
    "ms-teams.exe",
    "webex.exe",
    "webexmex.exe",
    "webexmta.exe",
    "CiscoCollabHost.exe",
    "gotomeeting.exe",
    "bluejeans.exe",
];

const SHARE_PROCESSES: [&str; 5] = [
    "obs64.exe",
    "obs32.exe",
    "mstsc.exe",
    "rustdesk.exe",
    "parsec.exe",
];

const MEETING_TITLE_MARKERS: [&str; 8] = [
    "zoom meeting",
    "google meet",
    "meet - ",
    "webex meeting",
    "webex - ",
    "meeting in ",
    "call with ",
    "meeting | ",
];

const PROCESS_CACHE_TTL: Duration = Duration::from_secs(3);
const WINDOW_SCAN_INTERVAL: Duration = Duration::from_secs(2);

#[derive(Clone, Copy, Default)]
struct ProcessSignals {
    meeting: bool,
    share: bool,
}

struct ProcessCache {
    checked: Instant,
    signals: ProcessSignals,
}

fn process_cache() -> &'static Mutex<Option<ProcessCache>> {
    static CACHE: OnceLock<Mutex<Option<ProcessCache>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(None))
}

fn cache_is_fresh(age: Duration) -> bool {
    age < PROCESS_CACHE_TTL
}

fn cached_process_signals() -> ProcessSignals {
    let Ok(mut cache) = process_cache().lock() else {
        return process_signals();
    };
    if let Some(cached) = cache.as_ref() {
        if cache_is_fresh(cached.checked.elapsed()) {
            return cached.signals;
        }
    }
    let signals = process_signals();
    *cache = Some(ProcessCache {
        checked: Instant::now(),
        signals,
    });
    signals
}

pub fn is_meeting_process(name: &str) -> bool {
    MEETING_PROCESSES
        .iter()
        .any(|p| name.eq_ignore_ascii_case(p))
}

pub fn is_share_process(name: &str) -> bool {
    SHARE_PROCESSES
        .iter()
        .any(|p| name.eq_ignore_ascii_case(p))
}

pub fn is_meeting_title(title: &str) -> bool {
    let lower = title.trim_start().to_lowercase();
    MEETING_TITLE_MARKERS
        .iter()
        .any(|marker| lower.contains(marker))
}

#[derive(Clone, Copy)]
struct WindowCache {
    checked: Instant,
    active: bool,
}

fn window_scan_cache() -> &'static Mutex<Option<WindowCache>> {
    static CACHE: OnceLock<Mutex<Option<WindowCache>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(None))
}

fn window_scan_due(last: Option<Instant>, now: Instant) -> bool {
    last.is_none_or(|checked| now.duration_since(checked) >= WINDOW_SCAN_INTERVAL)
}

#[cfg(test)]
fn cached_window_scan(
    cache: Option<WindowCache>,
    now: Instant,
    scan: impl FnOnce() -> bool,
) -> (WindowCache, bool) {
    if let Some(cached) = cache {
        if !window_scan_due(Some(cached.checked), now) {
            return (cached, cached.active);
        }
    }
    let active = scan();
    (
        WindowCache {
            checked: now,
            active,
        },
        active,
    )
}

fn title_of(hwnd: HWND) -> Option<String> {
    let len = unsafe { GetWindowTextLengthW(hwnd) };
    if len <= 0 {
        return None;
    }
    let mut buf = vec![0u16; len as usize + 1];
    let copied = unsafe { GetWindowTextW(hwnd, &mut buf) };
    if copied <= 0 {
        return None;
    }
    Some(String::from_utf16_lossy(&buf[..copied as usize]))
}

fn foreground_meeting() -> bool {
    let hwnd = unsafe { GetForegroundWindow() };
    title_of(hwnd).is_some_and(|title| is_meeting_title(&title))
}

fn window_active_full() -> bool {
    unsafe {
        let mut found = false;
        let _ = EnumWindows(
            Some(find_meeting_window),
            LPARAM(&mut found as *mut bool as isize),
        );
        found
    }
}

fn window_active() -> bool {
    if foreground_meeting() {
        return true;
    }
    let now = Instant::now();
    if let Ok(cache) = window_scan_cache().lock() {
        if let Some(cached) = *cache {
            if !window_scan_due(Some(cached.checked), now) {
                return cached.active;
            }
        }
    }
    let active = window_active_full();
    if let Ok(mut cache) = window_scan_cache().lock() {
        *cache = Some(WindowCache {
            checked: now,
            active,
        });
    }
    active
}

pub fn meeting_decision(
    policy: &str,
    meeting_process: bool,
    share_process: bool,
    window: bool,
) -> bool {
    match policy {
        "window" => window,
        "process" => meeting_process || share_process,
        // A meeting app that is merely running is a common false positive.
        // Share/remote apps still count by process because they may not expose
        // a distinctive meeting title.
        _ => share_process || window,
    }
}

pub fn meeting_active(policy: &str) -> bool {
    if policy == "window" {
        return meeting_decision(policy, false, false, window_active());
    }
    let signals = cached_process_signals();
    if policy == "process" {
        return meeting_decision(policy, signals.meeting, signals.share, false);
    }
    // Short-circuit the window scan when a share/remote process already matches.
    signals.share || meeting_decision(policy, signals.meeting, false, window_active())
}

#[derive(Debug, Default, serde::Serialize)]
pub struct MeetingSignals {
    pub process: bool,
    pub share: bool,
    pub window: bool,
}

pub fn meeting_signals() -> MeetingSignals {
    let signals = cached_process_signals();
    MeetingSignals {
        process: signals.meeting,
        share: signals.share,
        window: window_active_full(),
    }
}

fn process_signals() -> ProcessSignals {
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return ProcessSignals::default();
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut signals = ProcessSignals::default();
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                signals.meeting |= is_meeting_process(&name);
                signals.share |= is_share_process(&name);
                if signals.meeting && signals.share {
                    break;
                }
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
        signals
    }
}

unsafe extern "system" fn find_meeting_window(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let found = &mut *(lparam.0 as *mut bool);
    if !IsWindowVisible(hwnd).as_bool() {
        return TRUE;
    }
    let len = GetWindowTextLengthW(hwnd);
    if len > 0 {
        let mut buf = vec![0u16; len as usize + 1];
        let copied = GetWindowTextW(hwnd, &mut buf);
        if copied > 0 {
            let title = String::from_utf16_lossy(&buf[..copied as usize]);
            if is_meeting_title(&title) {
                *found = true;
                return FALSE;
            }
        }
    }
    TRUE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_known_meeting_processes_case_insensitively() {
        for name in [
            "zoom.exe",
            "ZOOM.EXE",
            "Teams.exe",
            "ms-teams.exe",
            "webex.exe",
            "webexmex.exe",
            "CiscoCollabHost.exe",
            "GoToMeeting.exe",
            "BlueJeans.exe",
        ] {
            assert!(is_meeting_process(name), "{name}");
        }
    }

    #[test]
    fn detects_share_processes_separately() {
        for name in ["obs64.exe", "OBS32.EXE", "mstsc.exe", "rustdesk.exe", "parsec.exe"] {
            assert!(is_share_process(name), "{name}");
            assert!(!is_meeting_process(name), "{name}");
        }
    }

    #[test]
    fn ignores_unrelated_processes() {
        for name in ["explorer.exe", "chrome.exe", "Cue.exe", "zoom", ""] {
            assert!(!is_meeting_process(name), "{name}");
            assert!(!is_share_process(name), "{name}");
        }
    }

    #[test]
    fn detects_meeting_window_titles_case_insensitively() {
        for title in [
            "Zoom Meeting",
            "zoom meeting - 123 456 789",
            "Google Meet - Weekly sync",
            "Meet - abc-defg-hij - Google Chrome",
            "Webex Meeting",
            "Webex - Weekly sync",
            "Meeting in General | Microsoft Teams",
            "Call with Bob | Microsoft Teams",
            "Meeting | Weekly | Microsoft Teams",
        ] {
            assert!(is_meeting_title(title), "{title}");
        }
    }

    #[test]
    fn ignores_ordinary_and_remote_window_titles() {
        for title in [
            "Zoom",
            "Meeting notes - Notepad",
            "Slack | general",
            "Microsoft Word",
            "Jobs report",
            "",
            "OBS 30.0.0 - Profile: Untitled",
            "AnyDesk",
            "TeamViewer",
            "Parsec",
            "RustDesk",
            "Webex",
            "Microsoft Teams",
            "Chat | Bob | Microsoft Teams",
            "Webex Teams",
        ] {
            assert!(!is_meeting_title(title), "{title}");
        }
    }

    #[test]
    fn meeting_policy_chooses_process_or_window_signals() {
        assert!(meeting_decision("both", false, true, false));
        assert!(meeting_decision("both", false, false, true));
        assert!(!meeting_decision("both", true, false, false));
        assert!(!meeting_decision("both", false, false, false));
        assert!(meeting_decision("process", true, false, false));
        assert!(meeting_decision("process", false, true, false));
        assert!(!meeting_decision("process", false, false, true));
        assert!(meeting_decision("window", true, true, true));
        assert!(!meeting_decision("window", true, true, false));
        assert!(!meeting_decision("unknown", true, false, false));
        assert!(meeting_decision("unknown", false, true, false));
    }

    #[test]
    fn process_cache_expires_after_three_seconds() {
        assert!(cache_is_fresh(Duration::from_millis(2999)));
        assert!(!cache_is_fresh(PROCESS_CACHE_TTL));
    }

    #[test]
    fn window_scan_is_throttled_to_two_seconds() {
        let now = Instant::now();
        assert!(window_scan_due(None, now));
        assert!(!window_scan_due(
            Some(now - Duration::from_millis(1999)),
            now
        ));
        assert!(window_scan_due(Some(now - WINDOW_SCAN_INTERVAL), now));
    }

    #[test]
    fn window_scan_reuses_the_cached_result_during_throttle() {
        let now = Instant::now();
        let cached = WindowCache {
            checked: now,
            active: true,
        };
        let (next, active) = cached_window_scan(Some(cached), now, || {
            panic!("cached scan must not run")
        });
        assert!(active);
        assert!(next.active);
        assert_eq!(next.checked, now);
    }

    #[test]
    fn expired_window_scan_runs_and_stores_the_new_result() {
        let now = Instant::now();
        let cached = WindowCache {
            checked: now - WINDOW_SCAN_INTERVAL,
            active: false,
        };
        let (next, active) = cached_window_scan(Some(cached), now, || true);
        assert!(active);
        assert!(next.active);
        assert_eq!(next.checked, now);
    }
}
