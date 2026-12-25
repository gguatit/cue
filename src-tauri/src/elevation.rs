use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE};
use winreg::RegKey;

pub const ELEVATED_TASK: &str = "Cue Elevated";
pub const GUARD_TASK: &str = "Cue Guard";
pub const BOOT_TASK: &str = "Cue Guard Boot";
pub const SYSTEM_TASK: &str = "Cue Guard System";
pub const TASKS: [&str; 4] = [ELEVATED_TASK, GUARD_TASK, BOOT_TASK, SYSTEM_TASK];
pub const SERVICE_NAME: &str = "CueWatchdog";

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const CONFIG_KEY: &str = r"Software\Cue";
const CONFIG_APP: &str = "App";
const CONFIG_USER: &str = "User";

pub fn program_dir() -> Option<PathBuf> {
    use ::windows::Win32::UI::Shell::CSIDL_COMMON_APPDATA;
    known_folder(CSIDL_COMMON_APPDATA).map(|base| program_dir_in(&base))
}

pub fn program_dir_in(program_data: &Path) -> PathBuf {
    program_data.join("Cue")
}

pub fn guard_exe() -> Option<PathBuf> {
    program_dir().map(|d| d.join("cue-guard.exe"))
}

#[cfg(test)]
pub fn admin_app_exe_in(program_data: &Path) -> PathBuf {
    program_dir_in(program_data).join("cue.exe")
}

pub fn admin_app_exe() -> Option<PathBuf> {
    program_dir().map(|d| d.join("cue.exe"))
}

fn same_path(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy())
}

pub fn is_admin_app(path: &Path) -> bool {
    admin_app_exe().is_some_and(|admin| same_path(&admin, path))
}

pub fn user_guard_exe() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(|base| Path::new(&base).join("Cue").join("cue-guard.exe"))
}

#[cfg(test)]
fn system32_in(windows_dir: &Path, name: &str) -> PathBuf {
    windows_dir.join("System32").join(name)
}

fn is_under(path: &Path, root: &Path) -> bool {
    let p = path.to_string_lossy().to_ascii_lowercase();
    let r = root.to_string_lossy().to_ascii_lowercase();
    p == r || p.starts_with(&(r + "\\"))
}

fn is_reparse(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    std::fs::symlink_metadata(path)
        .map(|m| m.file_attributes() & 0x400 != 0)
        .unwrap_or(false)
}

fn contains_reparse(dir: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    let Ok(entries) = std::fs::read_dir(dir) else {
        return false;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        }
        if meta.is_dir() && contains_reparse(&path) {
            return true;
        }
    }
    false
}

fn known_folder(csidl: u32) -> Option<PathBuf> {
    use ::windows::Win32::UI::Shell::SHGetFolderPathW;
    let mut buf = [0u16; 260];
    unsafe {
        SHGetFolderPathW(None, csidl as i32, None, 0, &mut buf).ok()?;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    Some(PathBuf::from(String::from_utf16_lossy(&buf[..len])))
}

/// 서비스가 실행할 exe는 관리자만 쓸 수 있는 위치여야 한다. 사용자 쓰기
/// 가능한 exe를 HIGHEST/SYSTEM 작업이 실행하면 권한 상승 경로가 된다.
pub fn app_path_is_protected(path: &Path) -> bool {
    use ::windows::Win32::UI::Shell::{CSIDL_PROGRAM_FILES, CSIDL_PROGRAM_FILESX86};
    [CSIDL_PROGRAM_FILES, CSIDL_PROGRAM_FILESX86]
        .iter()
        .filter_map(|csidl| known_folder(*csidl))
        .any(|root| is_under(path, &root))
}

/// An app path is safe for the elevated task when it is either installed under
/// Program Files or is the installer-created copy in the hardened ProgramData
/// folder.
pub fn is_admin_path(path: &Path) -> bool {
    app_path_is_protected(path) || program_data_file_trusted(path)
}

const DANGEROUS_ACCESS: u32 = 0x0000_0002 // FILE_WRITE_DATA
    | 0x0000_0004 // FILE_APPEND_DATA
    | 0x0000_0010 // FILE_WRITE_EA
    | 0x0000_0040 // FILE_DELETE_CHILD
    | 0x0000_0100 // FILE_WRITE_ATTRIBUTES
    | 0x0001_0000 // DELETE
    | 0x0004_0000 // WRITE_DAC
    | 0x0008_0000 // WRITE_OWNER
    | 0x0200_0000 // MAXIMUM_ALLOWED
    | 0x1000_0000 // GENERIC_ALL
    | 0x4000_0000; // GENERIC_WRITE

fn privileged_sid(sid: &str) -> bool {
    matches!(sid, "S-1-5-18" | "S-1-5-32-544")
}

fn sid_to_string(sid: ::windows::Win32::Security::PSID) -> Option<String> {
    use ::windows::Win32::Foundation::{HLOCAL, LocalFree};
    use ::windows::Win32::Security::Authorization::ConvertSidToStringSidW;
    if sid.0.is_null() {
        return None;
    }
    unsafe {
        let mut ptr = ::windows::core::PWSTR::null();
        ConvertSidToStringSidW(sid, &mut ptr).ok()?;
        if ptr.is_null() {
            return None;
        }
        let text = ptr.to_string().ok();
        let _ = LocalFree(Some(HLOCAL(ptr.0 as _)));
        text
    }
}

fn acl_grants_only_privileged_write(dacl: *const ::windows::Win32::Security::ACL) -> bool {
    use ::windows::Win32::Foundation::{HLOCAL, LocalFree, ERROR_SUCCESS};
    use ::windows::Win32::Security::Authorization::{
        GetExplicitEntriesFromAclW, GRANT_ACCESS, SET_ACCESS, TRUSTEE_IS_SID,
    };
    use ::windows::Win32::Security::PSID;
    let mut count = 0u32;
    let mut entries: *mut ::windows::Win32::Security::Authorization::EXPLICIT_ACCESS_W =
        std::ptr::null_mut();
    unsafe {
        if GetExplicitEntriesFromAclW(dacl, &mut count, &mut entries) != ERROR_SUCCESS {
            return false;
        }
        let mut ok = entries.is_null() && count == 0;
        if !entries.is_null() {
            ok = true;
            for i in 0..count as usize {
                let entry = &*entries.add(i);
                if entry.grfAccessMode != GRANT_ACCESS && entry.grfAccessMode != SET_ACCESS {
                    continue;
                }
                if entry.grfAccessPermissions & DANGEROUS_ACCESS == 0 {
                    continue;
                }
                if entry.Trustee.TrusteeForm != TRUSTEE_IS_SID {
                    ok = false;
                    break;
                }
                let sid = PSID(entry.Trustee.ptstrName.0 as *mut _);
                if !sid_to_string(sid).is_some_and(|s| privileged_sid(&s)) {
                    ok = false;
                    break;
                }
            }
            let _ = LocalFree(Some(HLOCAL(entries as _)));
        }
        ok
    }
}

fn path_acl_trusted(path: &Path) -> bool {
    use ::windows::Win32::Foundation::{ERROR_SUCCESS, HLOCAL, LocalFree};
    use ::windows::Win32::Security::Authorization::{GetNamedSecurityInfoW, SE_FILE_OBJECT};
    use ::windows::Win32::Security::{
        ACL, DACL_SECURITY_INFORMATION, OWNER_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, PSID,
    };
    use ::windows::core::PCWSTR;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut owner = PSID(std::ptr::null_mut());
    let mut dacl: *mut ACL = std::ptr::null_mut();
    let mut sd = PSECURITY_DESCRIPTOR(std::ptr::null_mut());
    unsafe {
        let err = GetNamedSecurityInfoW(
            PCWSTR(wide.as_ptr()),
            SE_FILE_OBJECT,
            OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
            Some(&mut owner as *mut _),
            None,
            Some(&mut dacl as *mut _),
            None,
            &mut sd,
        );
        if err != ERROR_SUCCESS {
            return false;
        }
        let owner_ok = sid_to_string(owner).is_some_and(|s| privileged_sid(&s));
        let dacl_ok = !dacl.is_null() && acl_grants_only_privileged_write(dacl);
        let _ = LocalFree(Some(HLOCAL(sd.0)));
        owner_ok && dacl_ok
    }
}

/// Verify both the hardened ProgramData folder and the executable itself so a
/// loosened ACL cannot make a replaceable copy look safe to elevated tasks.
fn program_data_file_trusted(path: &Path) -> bool {
    if !is_admin_app(path) || !path.is_file() || is_reparse(path) {
        return false;
    }
    let Some(dir) = program_dir() else {
        return false;
    };
    if is_reparse(&dir) || !path_acl_trusted(&dir) || !path_acl_trusted(path) {
        return false;
    }
    true
}

fn pick_admin_app(current: &Path, admin: Option<&Path>) -> Result<PathBuf, String> {
    if is_admin_path(current) {
        return Ok(current.to_path_buf());
    }
    admin
        .map(Path::to_path_buf)
        .ok_or_else(|| "admin_copy".to_string())
}

/// A normal install can live in a user-writable folder. In that case admin
/// mode runs the copy the installer placed in ProgramData, never the normal
/// install path. The elevated task and the SYSTEM service both use protected
/// binaries.
pub fn admin_app_for(current: &Path) -> Result<PathBuf, String> {
    let chosen = pick_admin_app(current, admin_app_exe().as_deref())?;
    if app_path_is_protected(&chosen) {
        return Ok(chosen);
    }
    if !program_data_file_trusted(&chosen) {
        return Err("admin_copy".into());
    }
    if chosen != current && is_elevated() {
        return Err("admin_copy".into());
    }
    Ok(chosen)
}

/// The installer hardens ProgramData\Cue. A non-elevated write probe is enough
/// for the UI status; elevated trust uses the DACL check above.
fn program_dir_locked() -> bool {
    program_dir().map(|dir| dir_is_locked(&dir)).unwrap_or(false)
}

fn dir_is_locked(dir: &Path) -> bool {
    for attempt in 0..8 {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let probe = dir.join(format!(
            ".cue-write-{}-{stamp}-{attempt}",
            std::process::id()
        ));
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&probe)
        {
            Ok(_) => {
                let _ = std::fs::remove_file(&probe);
                return false;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => return true,
            // Unknown errors are not proof of a locked folder. Stay closed so
            // administrator mode is rejected rather than trusted.
            Err(_) => return false,
        }
    }
    false
}

fn system_directory() -> Option<PathBuf> {
    use ::windows::Win32::System::SystemInformation::GetSystemDirectoryW;
    let mut buf = [0u16; 260];
    let len = unsafe { GetSystemDirectoryW(Some(&mut buf)) } as usize;
    if len == 0 || len >= buf.len() {
        return None;
    }
    Some(PathBuf::from(String::from_utf16_lossy(&buf[..len])))
}

fn windows_directory() -> Option<PathBuf> {
    use ::windows::Win32::System::SystemInformation::GetWindowsDirectoryW;
    let mut buf = [0u16; 260];
    let len = unsafe { GetWindowsDirectoryW(Some(&mut buf)) } as usize;
    if len == 0 || len >= buf.len() {
        return None;
    }
    Some(PathBuf::from(String::from_utf16_lossy(&buf[..len])))
}

pub(crate) fn system32(name: &str) -> PathBuf {
    system_directory()
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows\System32"))
        .join(name)
}

pub(crate) fn windows_dir(name: &str) -> PathBuf {
    windows_directory()
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"))
        .join(name)
}

pub fn write_service_config(app: &Path, user: &str) -> Result<(), String> {
    if user.trim().is_empty() || !is_admin_path(app) {
        return Err("guard".into());
    }
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let (key, _) = hklm
        .create_subkey_with_flags(CONFIG_KEY, KEY_READ | KEY_WRITE)
        .map_err(|_| "guard".to_string())?;
    key.set_value(CONFIG_APP, &app.to_string_lossy().to_string())
        .map_err(|_| "guard".to_string())?;
    key.set_value(CONFIG_USER, &user.to_string())
        .map_err(|_| "guard".to_string())?;
    Ok(())
}

pub fn read_service_app() -> Option<PathBuf> {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let key = hklm.open_subkey_with_flags(CONFIG_KEY, KEY_READ).ok()?;
    let app: String = key.get_value(CONFIG_APP).ok()?;
    let path = PathBuf::from(app.trim());
    (path.is_absolute() && path.exists() && is_admin_path(&path)).then_some(path)
}

pub fn read_service_user() -> Option<String> {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let key = hklm.open_subkey_with_flags(CONFIG_KEY, KEY_READ).ok()?;
    let user: String = key.get_value(CONFIG_USER).ok()?;
    let user = user.trim().to_string();
    (!user.is_empty()).then_some(user)
}

pub fn clear_service_config() {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let _ = hklm.delete_subkey_all(CONFIG_KEY);
}

pub fn clear_legacy_config() {
    let Some(dir) = program_dir() else { return };
    let _ = std::fs::remove_file(dir.join("app.txt"));
    let _ = std::fs::remove_file(dir.join("user.txt"));
}

pub fn current_user() -> String {
    let domain = std::env::var("USERDOMAIN").unwrap_or_default();
    let name = std::env::var("USERNAME").unwrap_or_default();
    if domain.is_empty() {
        name
    } else {
        format!("{domain}\\{name}")
    }
}

pub fn program_marker() -> Option<PathBuf> {
    program_dir().map(|d| d.join("guard.enabled"))
}

pub fn admin_prepare_marker() -> Option<PathBuf> {
    program_dir().map(|d| d.join("admin-prepare.failed"))
}

pub fn repair_pending_path() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(|base| Path::new(&base).join("Cue").join("repair.pending"))
}

pub fn mark_repair_pending() {
    if let Some(path) = repair_pending_path() {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(path, "1");
    }
}

pub fn clear_repair_pending() {
    if let Some(path) = repair_pending_path() {
        let _ = std::fs::remove_file(path);
    }
}

pub fn take_repair_pending() -> bool {
    let Some(path) = repair_pending_path() else {
        return false;
    };
    if !path.exists() {
        return false;
    }
    let _ = std::fs::remove_file(path);
    true
}

pub fn admin_prepare_failed() -> bool {
    admin_prepare_marker().is_some_and(|path| path.exists())
}

pub fn clear_admin_prepare_failed() {
    if let Some(path) = admin_prepare_marker() {
        let _ = std::fs::remove_file(path);
    }
}

pub fn record_admin_prepare_failure() {
    if let Some(path) = admin_prepare_marker() {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(path, "1");
    }
}

pub fn program_marker_exists() -> bool {
    program_marker().map(|p| p.exists()).unwrap_or(false)
}

pub fn create_program_marker() -> Result<(), String> {
    let path = program_marker().ok_or("guard")?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|_| "guard")?;
    }
    std::fs::write(path, b"").map_err(|_| "guard".to_string())
}

pub fn remove_program_marker() -> Result<(), String> {
    let Some(path) = program_marker() else {
        return Ok(());
    };
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("guard".into()),
    }
}

fn icacls(args: &[&std::ffi::OsStr]) -> bool {
    Command::new(system32("icacls.exe"))
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

/// ProgramData\Cue를 SYSTEM/Administrators 전용으로 만든다. 기존에 사용자가
/// 만든 폴더·파일도 소유자와 DACL을 함께 바로잡는다.
pub fn harden_program_dir() -> Result<(), String> {
    let dir = program_dir().ok_or("guard")?;
    std::fs::create_dir_all(&dir).map_err(|_| "guard".to_string())?;
    if is_reparse(&dir) || contains_reparse(&dir) {
        return Err("guard".into());
    }
    let dir_os = dir.as_os_str();

    if !icacls(&[
        dir_os,
        std::ffi::OsStr::new("/setowner"),
        std::ffi::OsStr::new("*S-1-5-32-544"),
        std::ffi::OsStr::new("/T"),
        std::ffi::OsStr::new("/Q"),
    ]) {
        return Err("guard".into());
    }
    // Explicit ACEs from a user-created folder survive `/grant:r`; reset the
    // DACL first so only the privileged grants below remain.
    if !icacls(&[dir_os, std::ffi::OsStr::new("/reset"), std::ffi::OsStr::new("/Q")]) {
        return Err("guard".into());
    }
    if !icacls(&[
        dir_os,
        std::ffi::OsStr::new("/inheritance:r"),
        std::ffi::OsStr::new("/grant:r"),
        std::ffi::OsStr::new("*S-1-5-18:(OI)(CI)F"),
        std::ffi::OsStr::new("*S-1-5-32-544:(OI)(CI)F"),
        std::ffi::OsStr::new("*S-1-5-32-545:(OI)(CI)RX"),
    ]) {
        return Err("guard".into());
    }

    let has_children = std::fs::read_dir(&dir)
        .map(|mut entries| entries.next().is_some())
        .unwrap_or(false);
    if has_children {
        let children = std::ffi::OsString::from(format!("{}\\*", dir.display()));
        if !icacls(&[
            children.as_os_str(),
            std::ffi::OsStr::new("/reset"),
            std::ffi::OsStr::new("/T"),
            std::ffi::OsStr::new("/Q"),
        ]) {
            return Err("guard".into());
        }
        if !icacls(&[
            children.as_os_str(),
            std::ffi::OsStr::new("/inheritance:r"),
            std::ffi::OsStr::new("/grant:r"),
            std::ffi::OsStr::new("*S-1-5-18:F"),
            std::ffi::OsStr::new("*S-1-5-32-544:F"),
            std::ffi::OsStr::new("*S-1-5-32-545:RX"),
            std::ffi::OsStr::new("/T"),
            std::ffi::OsStr::new("/Q"),
        ]) {
            return Err("guard".into());
        }
    }
    Ok(())
}

pub fn copy_guard(source: &Path, target: &Path, allow_reuse: bool) -> Result<(), String> {
    if source == target {
        return Ok(());
    }
    if is_reparse(target) {
        return Err("guard".into());
    }
    // Copy to a fresh file and rename it into place. Overwriting the target
    // would follow a user-planted hard link and would keep its old ACL.
    let mut temp_name = target
        .file_name()
        .ok_or_else(|| "guard".to_string())?
        .to_os_string();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    temp_name.push(format!(".tmp-{}-{stamp}", std::process::id()));
    let temp = target.with_file_name(temp_name);
    let _ = std::fs::remove_file(&temp);
    if std::fs::copy(source, &temp).is_err() {
        let _ = std::fs::remove_file(&temp);
        return if allow_reuse && target.is_file() {
            Ok(())
        } else {
            Err("guard".into())
        };
    }
    if target.exists() && std::fs::remove_file(target).is_err() {
        let _ = std::fs::remove_file(&temp);
        return if allow_reuse && target.is_file() {
            Ok(())
        } else {
            Err("guard".into())
        };
    }
    if std::fs::rename(&temp, target).is_err() {
        let _ = std::fs::remove_file(&temp);
        return Err("guard".into());
    }
    Ok(())
}

/// Copy the running executable to ProgramData so `taskkill /IM cue.exe` cannot
/// kill the guard together with the app.
pub fn ensure_guard_copy() -> Result<PathBuf, String> {
    harden_program_dir()?;
    let target = guard_exe().ok_or("guard")?;
    let source = std::env::current_exe().map_err(|_| "guard".to_string())?;
    copy_guard(&source, &target, false)?;
    Ok(target)
}

/// Create the protected copy the elevated task and service run. The installer
/// calls this elevated, so the copy never comes from a user-writable path at
/// admin-enable time.
pub fn prepare_admin_copy() -> Result<(), String> {
    if !is_elevated() {
        return Err("admin".into());
    }
    let source = std::env::current_exe().map_err(|_| "guard".to_string())?;
    if is_admin_path(&source) {
        // A Program Files install is already protected, but an older
        // ProgramData copy can still be registered with the elevated task.
        // Refresh it so an update never leaves admin mode on the old build.
        let target = admin_app_exe();
        if let Some(target) = target.filter(|target| !same_path(&source, target)) {
            harden_program_dir()?;
            if service_installed() {
                stop_service();
            }
            copy_guard(&source, &target, false)?;
            restore_admin_runtime(&target)?;
        } else {
            restore_admin_runtime(&source)?;
        }
        clear_admin_prepare_failed();
        return Ok(());
    }
    harden_program_dir()?;
    let target = admin_app_exe().ok_or("guard")?;
    if service_installed() {
        stop_service();
    }
    copy_guard(&source, &target, false)?;
    restore_admin_runtime(&target)?;
    clear_admin_prepare_failed();
    Ok(())
}

fn resolve_admin_user(stored: Option<String>, current: &str) -> Option<String> {
    stored
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            let current = current.trim();
            (!current.is_empty()).then(|| current.to_string())
        })
}

fn restore_admin_runtime(app: &Path) -> Result<(), String> {
    let user = resolve_admin_user(read_service_user(), &current_user());
    if let Some(user) = user.as_deref() {
        write_service_config(app, user)?;
    }
    let admin_on = program_marker_exists() || service_installed();
    if admin_on && user.is_none() {
        return Err("admin".into());
    }
    if program_marker_exists() {
        install_elevated_task(app)?;
    }
    if admin_on {
        if service_installed() {
            stop_service();
        }
        ensure_guard_copy()?;
        install_service()?;
    }
    Ok(())
}

pub fn ensure_user_guard_copy() -> Result<PathBuf, String> {
    let target = user_guard_exe().ok_or("guard")?;
    if let Some(dir) = target.parent() {
        std::fs::create_dir_all(dir).map_err(|_| "guard")?;
    }
    let source = std::env::current_exe().map_err(|_| "guard".to_string())?;
    copy_guard(&source, &target, true)?;
    Ok(target)
}

pub fn is_elevated() -> bool {
    use ::windows::Win32::Foundation::CloseHandle;
    use ::windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use ::windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
    unsafe {
        let mut token = ::windows::Win32::Foundation::HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut info = TOKEN_ELEVATION::default();
        let mut size = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut info as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut size,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && info.TokenIsElevated != 0
    }
}

fn elevated_params(extra_arg: &str) -> String {
    // A manual UAC relaunch must be allowed to show the main window.
    format!("--elevated {extra_arg}")
}

pub fn relaunch_elevated_exe(exe: &Path, extra_arg: &str) -> Result<(), String> {
    use ::windows::Win32::UI::Shell::ShellExecuteW;
    use ::windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    use ::windows::core::{HSTRING, PCWSTR};
    let op = HSTRING::from("runas");
    let file = HSTRING::from(exe.to_string_lossy().as_ref());
    let params = HSTRING::from(elevated_params(extra_arg));
    let r = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(op.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR(params.as_ptr()),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (r.0 as isize) <= 32 {
        Err("admin".into())
    } else {
        Ok(())
    }
}

const DEFENDER_PROCESSES: [&str; 2] = ["cue.exe", "cue-guard.exe"];

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DefenderAddResult {
    Added,
    AlreadyAdded,
    Cancelled,
}

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefenderStatus {
    pub available: bool,
    pub complete: bool,
    pub paths_present: usize,
    pub paths_total: usize,
    pub processes_present: usize,
    pub processes_total: usize,
}

fn normalize_path(value: &str) -> String {
    value
        .trim()
        .trim_end_matches(['\\', '/'])
        .to_ascii_lowercase()
}

fn process_name(value: &str) -> String {
    Path::new(value)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(value)
        .to_ascii_lowercase()
}

fn defender_status_from(
    expected_paths: &[PathBuf],
    expected_processes: &[&str],
    reported_paths: &[String],
    reported_processes: &[String],
) -> DefenderStatus {
    let paths_present = expected_paths
        .iter()
        .filter(|expected| {
            let expected = normalize_path(&expected.to_string_lossy());
            reported_paths
                .iter()
                .any(|reported| normalize_path(reported) == expected)
        })
        .count();
    let processes_present = expected_processes
        .iter()
        .filter(|expected| {
            reported_processes
                .iter()
                .any(|reported| process_name(reported) == expected.to_ascii_lowercase())
        })
        .count();
    DefenderStatus {
        available: true,
        complete: paths_present == expected_paths.len()
            && processes_present == expected_processes.len(),
        paths_present,
        paths_total: expected_paths.len(),
        processes_present,
        processes_total: expected_processes.len(),
    }
}

fn defender_paths() -> Result<Vec<PathBuf>, String> {
    let app_dir = std::env::current_exe()
        .map_err(|_| "defender".to_string())?
        .parent()
        .ok_or_else(|| "defender".to_string())?
        .to_path_buf();
    let mut paths = vec![app_dir];
    if let Some(dir) = program_dir() {
        if !paths.contains(&dir) {
            paths.push(dir);
        }
    }
    Ok(paths)
}

fn json_strings(value: Option<&serde_json::Value>) -> Vec<String> {
    match value {
        Some(serde_json::Value::String(value)) => vec![value.clone()],
        Some(serde_json::Value::Array(values)) => values
            .iter()
            .filter_map(|value| value.as_str().map(str::to_string))
            .collect(),
        _ => Vec::new(),
    }
}

fn has_admin_placeholder(values: &[String]) -> bool {
    values
        .iter()
        .any(|value| value.to_ascii_lowercase().contains("must be an administrator"))
}

const DEFENDER_QUERY: &str = r#"[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$ErrorActionPreference='Stop';$p=Get-MpPreference;$paths=@($p.ExclusionPath|Where-Object{$_});$processes=@($p.ExclusionProcess|Where-Object{$_});[pscustomobject]@{paths=$paths;processes=$processes}|ConvertTo-Json -Compress"#;

pub fn defender_status() -> DefenderStatus {
    let Ok(paths) = defender_paths() else {
        return DefenderStatus::default();
    };
    let powershell = system32(r"WindowsPowerShell\v1.0\powershell.exe");
    let output = match Command::new(powershell)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-Command",
            DEFENDER_QUERY,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => return DefenderStatus::default(),
    };
    let Ok(value) = serde_json::from_slice::<serde_json::Value>(&output.stdout) else {
        return DefenderStatus::default();
    };
    let reported_paths = json_strings(value.get("paths"));
    let reported_processes = json_strings(value.get("processes"));
    if has_admin_placeholder(&reported_paths) || has_admin_placeholder(&reported_processes) {
        return DefenderStatus::default();
    }
    defender_status_from(
        &paths,
        &DEFENDER_PROCESSES,
        &reported_paths,
        &reported_processes,
    )
}

fn powershell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn defender_script(paths: &[PathBuf], processes: &[&str]) -> String {
    let mut script = String::from(
        "$ErrorActionPreference='Stop';try{$p=Get-MpPreference;$paths=@($p.ExclusionPath|Where-Object{$_}|ForEach-Object{$_.TrimEnd('\\','/').ToLowerInvariant()});$procs=@($p.ExclusionProcess|Where-Object{$_}|ForEach-Object{[IO.Path]::GetFileName($_).ToLowerInvariant()});$added=$false;",
    );
    for path in paths {
        let target = powershell_quote(&path.to_string_lossy());
        script.push_str(&format!(
            "$t={target}.TrimEnd('\\','/').ToLowerInvariant();if($paths -notcontains $t){{Add-MpPreference -ExclusionPath {target} -ErrorAction Stop;$added=$true;}}"
        ));
    }
    for process in processes {
        let target = powershell_quote(process);
        script.push_str(&format!(
            "$t={target}.ToLowerInvariant();if($procs -notcontains $t){{Add-MpPreference -ExclusionProcess {target} -ErrorAction Stop;$added=$true;}}"
        ));
    }
    script.push_str("if($added){exit 0}else{exit 2}}catch{exit 1}");
    script
}

/// Ask Defender to exclude the app folder and guard copy. The elevated script
/// only adds missing entries, so pressing the button again is safe.
pub fn add_defender_exclusion() -> Result<DefenderAddResult, String> {
    use ::windows::Win32::Foundation::{CloseHandle, WAIT_OBJECT_0};
    use ::windows::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject};
    use ::windows::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
    };
    use ::windows::Win32::UI::WindowsAndMessaging::SW_HIDE;
    use ::windows::core::{HSTRING, PCWSTR};
    use base64::Engine;

    let paths = defender_paths()?;
    let script = defender_script(&paths, &DEFENDER_PROCESSES);
    let encoded = base64::engine::general_purpose::STANDARD.encode(
        script
            .encode_utf16()
            .flat_map(|unit| unit.to_le_bytes())
            .collect::<Vec<_>>(),
    );
    let powershell = system32(r"WindowsPowerShell\v1.0\powershell.exe");
    let file = HSTRING::from(powershell.to_string_lossy().as_ref());
    let params = HSTRING::from(format!(
        "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand {encoded}"
    ));
    let verb = HSTRING::from("runas");
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS,
        lpVerb: PCWSTR(verb.as_ptr()),
        lpFile: PCWSTR(file.as_ptr()),
        lpParameters: PCWSTR(params.as_ptr()),
        nShow: SW_HIDE.0,
        ..Default::default()
    };
    if let Err(error) = unsafe { ShellExecuteExW(&mut info) } {
        return if error.code().0 as u32 == 0x8007_04C7 {
            Ok(DefenderAddResult::Cancelled)
        } else {
            Err("defender".into())
        };
    }
    if info.hProcess.is_invalid() {
        return Err("defender".into());
    }
    let wait = unsafe { WaitForSingleObject(info.hProcess, 60_000) };
    let mut code = 1u32;
    if wait == WAIT_OBJECT_0 {
        let _ = unsafe { GetExitCodeProcess(info.hProcess, &mut code) };
    }
    let _ = unsafe { CloseHandle(info.hProcess) };
    if wait != WAIT_OBJECT_0 {
        return Err("defender".into());
    }
    match code {
        0 => Ok(DefenderAddResult::Added),
        2 => Ok(DefenderAddResult::AlreadyAdded),
        _ => Err("defender".into()),
    }
}

/// Remove the per-user Run entry so only the elevated task starts Cue when
/// administrator mode is on.
pub fn remove_run_key() {
    let _ = Command::new(system32("reg.exe"))
        .args([
            "delete",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
            "/v",
            "cue",
            "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
}

pub fn schtasks_ok(args: &[&str]) -> bool {
    Command::new(system32("schtasks.exe"))
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

pub fn task_exists(name: &str) -> bool {
    schtasks_ok(&["/Query", "/TN", name])
}

fn decode_process_output(bytes: &[u8]) -> String {
    if let Some(body) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        let units: Vec<u16> = body
            .chunks_exact(2)
            .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
            .collect();
        return String::from_utf16_lossy(&units);
    }
    String::from_utf8_lossy(bytes).into_owned()
}

fn xml_command(xml: &str) -> Option<PathBuf> {
    let command = xml.split_once("<Command>")?.1.split_once("</Command>")?.0;
    let command = command
        .trim()
        .trim_matches('"')
        .replace("&amp;", "&")
        .replace("&quot;", "\"");
    (!command.is_empty()).then(|| PathBuf::from(command))
}

pub fn task_target_matches(name: &str, expected: &Path) -> bool {
    let output = Command::new(system32("schtasks.exe"))
        .args(["/Query", "/TN", name, "/XML"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    let Ok(output) = output else {
        return false;
    };
    if !output.status.success() {
        return false;
    }
    xml_command(&decode_process_output(&output.stdout))
        .is_some_and(|command| same_path(&command, expected))
}

pub fn delete_tasks() -> Result<(), String> {
    let mut failed = false;
    for name in TASKS {
        if !schtasks_ok(&["/Delete", "/TN", name, "/F"]) && task_exists(name) {
            failed = true;
        }
    }
    if failed {
        Err("admin".into())
    } else {
        Ok(())
    }
}

pub fn install_tasks(app: &Path, guard: &Path) -> Result<(), String> {
    if !is_elevated()
        || !is_admin_path(app)
        || guard_exe().as_deref() != Some(guard)
    {
        return Err("guard".into());
    }
    harden_program_dir()?;
    let app_action = format!("\"{}\" --background --elevated", app.display());
    let guard_action = format!("\"{}\" --guard --app \"{}\"", guard.display(), app.display());
    let system_action = format!("\"{}\" --system --app \"{}\"", guard.display(), app.display());

    let mut ok = true;
    ok &= schtasks_ok(&[
        "/Create", "/SC", "ONLOGON", "/TN", ELEVATED_TASK, "/TR", &app_action, "/RL", "HIGHEST",
        "/IT", "/F",
    ]);
    ok &= schtasks_ok(&[
        "/Create", "/SC", "MINUTE", "/MO", "1", "/TN", GUARD_TASK, "/TR", &guard_action, "/RL",
        "HIGHEST", "/IT", "/F",
    ]);
    ok &= schtasks_ok(&[
        "/Create", "/SC", "ONLOGON", "/TN", BOOT_TASK, "/TR", &guard_action, "/RL", "HIGHEST",
        "/IT", "/F",
    ]);
    ok &= schtasks_ok(&[
        "/Create", "/SC", "MINUTE", "/MO", "1", "/TN", SYSTEM_TASK, "/TR", &system_action, "/RU",
        "SYSTEM", "/RL", "HIGHEST", "/F",
    ]);

    if ok {
        Ok(())
    } else {
        Err("admin".into())
    }
}

fn user_task_args(name: &str, action: &str, onlogon: bool) -> Vec<String> {
    let mut args: Vec<String> = vec![
        "/Create".into(),
        "/SC".into(),
        (if onlogon { "ONLOGON" } else { "MINUTE" }).into(),
    ];
    if !onlogon {
        args.push("/MO".into());
        args.push("1".into());
    }
    args.extend([
        "/TN".into(),
        name.into(),
        "/TR".into(),
        action.into(),
        "/IT".into(),
        "/F".into(),
    ]);
    args
}

/// Non-admin guard tasks. They never use `/RU SYSTEM` or `/RL HIGHEST`, so a
/// user-writable guard copy cannot be scheduled with elevated privileges.
pub fn install_user_tasks(app: &Path, guard: &Path) -> Result<(), String> {
    let guard_action = format!("\"{}\" --guard --app \"{}\"", guard.display(), app.display());
    let mut ok = true;
    for (name, onlogon) in [(GUARD_TASK, false), (BOOT_TASK, true)] {
        let args = user_task_args(name, &guard_action, onlogon);
        let refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
        ok &= schtasks_ok(&refs);
    }
    if ok {
        Ok(())
    } else {
        Err("guard".into())
    }
}

/// Create only the elevated autostart task (used when the watchdog service is
/// the guard, so the per-user guard tasks are not needed).
fn elevated_task_args(action: &str, user: Option<&str>) -> Result<Vec<String>, String> {
    let user = user.map(str::trim).filter(|u| !u.is_empty()).ok_or("guard")?;
    Ok(vec![
        "/Create".into(),
        "/SC".into(),
        "ONLOGON".into(),
        "/TN".into(),
        ELEVATED_TASK.into(),
        "/TR".into(),
        action.into(),
        "/RL".into(),
        "HIGHEST".into(),
        "/RU".into(),
        user.into(),
        "/IT".into(),
        "/F".into(),
    ])
}

pub fn install_elevated_task(app: &Path) -> Result<(), String> {
    if !is_admin_path(app) {
        return Err("guard".into());
    }
    let action = format!("\"{}\" --background --elevated", app.display());
    let user = read_service_user().ok_or("guard")?;
    let args = elevated_task_args(&action, Some(&user))?;
    let refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    if schtasks_ok(&refs) {
        Ok(())
    } else {
        Err("admin".into())
    }
}

/// Delete the per-user guard tasks but keep the elevated autostart task.
pub fn delete_guard_tasks() -> Result<(), String> {
    let mut failed = false;
    for name in [GUARD_TASK, BOOT_TASK, SYSTEM_TASK] {
        if !schtasks_ok(&["/Delete", "/TN", name, "/F"]) && task_exists(name) {
            failed = true;
        }
    }
    if failed {
        Err("admin".into())
    } else {
        Ok(())
    }
}

fn sc(args: &[&str]) -> bool {
    Command::new(system32("sc.exe"))
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn sc_output(args: &[&str]) -> Option<String> {
    let out = Command::new(system32("sc.exe"))
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    Some(String::from_utf8_lossy(&out.stdout).into_owned())
}

pub fn parse_service_running(output: &str) -> bool {
    output.to_ascii_uppercase().contains("RUNNING")
}

pub fn service_installed() -> bool {
    sc(&["query", SERVICE_NAME])
}

fn service_command_path(output: &str) -> Option<PathBuf> {
    let line = output
        .lines()
        .find(|line| line.to_ascii_uppercase().contains("BINARY_PATH_NAME"))?;
    let value = line.split_once(':').map(|(_, value)| value.trim())?;
    let command = if let Some(rest) = value.strip_prefix('"') {
        rest.split('"').next().unwrap_or("")
    } else {
        value.split_whitespace().next().unwrap_or("")
    };
    (!command.is_empty()).then(|| PathBuf::from(command))
}

fn service_binary_matches() -> bool {
    let Some(output) = sc_output(&["qc", SERVICE_NAME]) else {
        return false;
    };
    let Some(command) = service_command_path(&output) else {
        return false;
    };
    let Some(expected) = guard_exe() else {
        return false;
    };
    same_path(&command, &expected)
}

fn current_file_matches(path: &Path) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    let Ok(current) = std::env::current_exe() else {
        return false;
    };
    let Ok(current_meta) = std::fs::metadata(current) else {
        return false;
    };
    meta.len() == current_meta.len()
}

pub fn service_running() -> bool {
    sc_output(&["query", SERVICE_NAME])
        .map(|o| parse_service_running(&o))
        .unwrap_or(false)
}

fn service_stopped() -> bool {
    if !service_installed() {
        return true;
    }
    sc_output(&["query", SERVICE_NAME])
        .map(|o| o.to_ascii_uppercase().contains("STOPPED"))
        .unwrap_or(true)
}

/// Register and start the SYSTEM watchdog service. The service's SCM recovery
/// actions restart it within 5 s even if an administrator kills the process.
pub fn install_service() -> Result<(), String> {
    harden_program_dir()?;
    let guard = guard_exe().ok_or("guard")?;
    if !guard.is_file() || is_reparse(&guard) {
        return Err("guard".into());
    }
    let bin = format!("\"{}\" --service", guard.display());
    let mut ok = sc(&[
        "create",
        SERVICE_NAME,
        "binPath=",
        &bin,
        "start=",
        "auto",
        "DisplayName=",
        "Cue Watchdog",
    ]);
    if !ok {
        ok = sc(&[
            "config",
            SERVICE_NAME,
            "binPath=",
            &bin,
            "start=",
            "auto",
        ]);
    }
    let _ = sc(&[
        "description",
        SERVICE_NAME,
        "Keeps Cue running.",
    ]);
    let _ = sc(&[
        "failure",
        SERVICE_NAME,
        "reset=",
        "0",
        "actions=",
        "restart/5000/restart/5000/restart/5000",
    ]);
    if !ok {
        return Err("admin".into());
    }
    let _ = sc(&["start", SERVICE_NAME]);
    for _ in 0..25 {
        if service_running() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    Err("admin".into())
}

pub fn stop_service() {
    let _ = sc(&["stop", SERVICE_NAME]);
    // `sc stop` is asynchronous; wait until the SCM releases the exe before
    // the strict guard copy overwrites it.
    for _ in 0..50 {
        if !service_running() && service_stopped() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
}

pub fn delete_service() -> Result<(), String> {
    let _ = sc(&["delete", SERVICE_NAME]);
    for _ in 0..50 {
        if !service_installed() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    Err("admin".into())
}

#[allow(dead_code)]
pub fn remove_guard_copy() {
    if let Some(path) = guard_exe() {
        let _ = std::fs::remove_file(path);
    }
    clear_legacy_config();
}

/// A protected Program Files path is enough to bootstrap admin mode. Requiring
/// the marker or service here made an installed copy impossible to repair after
/// a failed setup.
pub(crate) fn can_repair_admin(elevated: bool, admin_path: bool, admin_mode: bool) -> bool {
    elevated && (admin_path || admin_mode)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtectionStatus {
    pub elevated: bool,
    pub admin_path: bool,
    pub admin_copy: bool,
    pub program_dir_locked: Option<bool>,
    pub guard_running: bool,
    pub admin_tasks: bool,
    pub guard_tasks: bool,
    pub program_marker: bool,
    pub admin_prepare_failed: bool,
    pub service_installed: bool,
    pub service_running: bool,
}

pub fn status() -> ProtectionStatus {
    let elevated = is_elevated();
    let current = std::env::current_exe().ok();
    let admin_path = current.as_deref().map(is_admin_path).unwrap_or(false);
    let admin_copy = admin_app_exe().is_some_and(|path| current_file_matches(&path));
    // The logon task may run either the Program Files install or the
    // ProgramData protected copy; both are valid.
    let task_targets: Vec<PathBuf> = [current.clone(), admin_app_exe()]
        .into_iter()
        .flatten()
        .collect();
    let admin_tasks = task_exists(ELEVATED_TASK)
        && task_targets
            .iter()
            .any(|target| task_target_matches(ELEVATED_TASK, target));
    ProtectionStatus {
        elevated,
        admin_path,
        admin_copy,
        // An elevated process can always write to the protected folder, so a
        // write probe there cannot prove the ACL is restrictive.
        program_dir_locked: (!elevated).then(program_dir_locked),
        guard_running: crate::guard::guard_running()
            && guard_exe().is_some_and(|path| current_file_matches(&path)),
        admin_tasks,
        guard_tasks: task_exists(GUARD_TASK) || task_exists(SYSTEM_TASK),
        program_marker: program_marker_exists(),
        admin_prepare_failed: admin_prepare_failed(),
        service_installed: service_installed() && service_binary_matches(),
        service_running: service_running(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn program_dir_is_under_program_data() {
        assert_eq!(
            program_dir_in(Path::new(r"C:\ProgramData")),
            PathBuf::from(r"C:\ProgramData\Cue")
        );
    }

    #[test]
    fn service_binary_path_is_parsed() {
        let output = "SERVICE_NAME: CueWatchdog\nBINARY_PATH_NAME   : \"C:\\ProgramData\\Cue\\cue-guard.exe\" --service";
        assert_eq!(
            service_command_path(output),
            Some(PathBuf::from(r"C:\ProgramData\Cue\cue-guard.exe"))
        );
    }

    #[test]
    fn task_xml_command_is_unquoted() {
        let xml = r#"<Task><Actions><Exec><Command>"C:\ProgramData\Cue\cue.exe"</Command></Exec></Actions></Task>"#;
        assert_eq!(
            xml_command(xml),
            Some(PathBuf::from(r"C:\ProgramData\Cue\cue.exe"))
        );
    }

    #[test]
    fn admin_repair_can_bootstrap_from_a_protected_path() {
        assert!(can_repair_admin(true, true, false));
        assert!(can_repair_admin(true, false, true));
        assert!(!can_repair_admin(false, true, true));
        assert!(!can_repair_admin(true, false, false));
    }

    #[test]
    fn task_names_are_distinct() {
        let mut names = TASKS.to_vec();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), TASKS.len());
    }

    #[test]
    fn service_state_is_parsed_from_sc_output() {
        let running = "SERVICE_NAME: CueWatchdog\n        TYPE               : 10  WIN32_OWN_PROCESS\n        STATE              : 4  RUNNING";
        let stopped = "STATE              : 1  STOPPED";
        assert!(parse_service_running(running));
        assert!(!parse_service_running(stopped));
    }

    #[test]
    fn defender_script_quotes_paths_and_processes() {
        let script = defender_script(
            &[PathBuf::from(r"C:\O'Brien\Cue")],
            &["cue.exe", "cue-guard.exe"],
        );
        assert!(script.contains(r"C:\O''Brien\Cue"));
        assert!(script.contains("Add-MpPreference -ExclusionProcess 'cue.exe'"));
        assert!(script.contains("Add-MpPreference -ExclusionProcess 'cue-guard.exe'"));
        assert!(script.contains("$paths -notcontains $t"));
        assert!(script.contains("exit 2"));
    }

    #[test]
    fn defender_admin_placeholder_is_not_an_exclusion() {
        assert!(has_admin_placeholder(&[
            "N/A: Must be an administrator to view exclusions".into()
        ]));
        assert!(!has_admin_placeholder(&[r"C:\Cue".into()]));
    }

    #[test]
    fn defender_status_matches_paths_and_processes_case_insensitively() {
        let status = defender_status_from(
            &[PathBuf::from(r"C:\Cue"), PathBuf::from(r"C:\ProgramData\Cue")],
            &["cue.exe", "cue-guard.exe"],
            &[r"c:\cue\".into(), r"c:\programdata\cue".into(), "CUE.EXE".into()],
            &["CUE.EXE".into(), r"C:\Tools\cue-guard.exe".into()],
        );

        assert!(status.available);
        assert!(status.complete);
        assert_eq!(status.paths_present, 2);
        assert_eq!(status.processes_present, 2);
    }

    #[test]
    fn defender_status_is_incomplete_when_a_process_is_missing() {
        let status = defender_status_from(
            &[PathBuf::from(r"C:\Cue")],
            &["cue.exe", "cue-guard.exe"],
            &[r"c:\cue".into()],
            &["cue.exe".into()],
        );

        assert!(!status.complete);
        assert_eq!(status.paths_present, 1);
        assert_eq!(status.processes_present, 1);
    }

    #[test]
    fn elevated_task_requires_a_user() {
        assert_eq!(elevated_task_args("x", None).unwrap_err(), "guard");
        assert_eq!(elevated_task_args("x", Some("  ")).unwrap_err(), "guard");
        let args = elevated_task_args("x", Some(r"KALPHA\comma")).unwrap();
        assert!(args.windows(2).any(|w| w == ["/RU", r"KALPHA\comma"]));
        assert!(args.iter().any(|a| a == "/IT"));
    }

    #[test]
    fn admin_user_falls_back_to_the_installer_user() {
        assert_eq!(
            resolve_admin_user(Some(" KALPHA\\comma ".into()), r"OTHER\user"),
            Some(r"KALPHA\comma".into())
        );
        assert_eq!(
            resolve_admin_user(None, r"KALPHA\comma"),
            Some(r"KALPHA\comma".into())
        );
        assert_eq!(resolve_admin_user(Some("  ".into()), ""), None);
    }

    #[test]
    fn system32_path_is_absolute() {
        assert_eq!(
            system32_in(Path::new(r"C:\Windows"), "schtasks.exe"),
            PathBuf::from(r"C:\Windows\System32\schtasks.exe")
        );
    }

    #[test]
    fn protected_app_path_is_bounded() {
        let root = Path::new(r"C:\Program Files");
        assert!(is_under(Path::new(r"C:\Program Files\Cue\cue.exe"), root));
        assert!(!is_under(Path::new(r"C:\home\Cue_App\Cue\cue.exe"), root));
        assert!(!is_under(Path::new(r"C:\Program Files (x86)\Cue\cue.exe"), root));
    }

    #[test]
    fn admin_copy_lives_in_program_data() {
        assert_eq!(
            admin_app_exe_in(Path::new(r"C:\ProgramData")),
            PathBuf::from(r"C:\ProgramData\Cue\cue.exe")
        );
    }

    #[test]
    fn admin_path_comparison_is_case_insensitive() {
        assert!(same_path(
            Path::new(r"C:\ProgramData\Cue\cue.exe"),
            Path::new(r"c:\programdata\cue\CUE.EXE")
        ));
    }

    #[test]
    fn writable_directory_is_not_locked() {
        let dir = std::env::temp_dir().join(format!("cue-probe-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        assert!(!dir_is_locked(&dir));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn admin_app_prefers_a_protected_install() {
        let protected = Path::new(r"C:\Program Files\Cue\cue.exe");
        let admin = Path::new(r"C:\ProgramData\Cue\cue.exe");
        assert_eq!(pick_admin_app(protected, Some(admin)).unwrap(), protected);
        assert_eq!(
            pick_admin_app(Path::new(r"C:\home\Cue\cue.exe"), Some(admin)).unwrap(),
            admin
        );
        assert_eq!(
            pick_admin_app(Path::new(r"C:\home\Cue\cue.exe"), None).unwrap_err(),
            "admin_copy"
        );
    }

    #[test]
    fn program_data_copy_location_is_recognized() {
        let admin = admin_app_exe().unwrap();
        assert!(is_admin_app(&admin));
        assert!(!is_admin_app(Path::new(r"C:\Program Files\Cue\cue.exe")));
    }

    #[test]
    fn privileged_sids_are_only_system_and_administrators() {
        assert!(privileged_sid("S-1-5-18"));
        assert!(privileged_sid("S-1-5-32-544"));
        assert!(!privileged_sid("S-1-5-32-545"));
        assert!(!privileged_sid("S-1-1-0"));
    }

    #[test]
    fn user_writable_temp_directory_is_not_privileged() {
        let dir = std::env::temp_dir().join(format!(
            "cue-acl-{}-{}",
            std::process::id(),
            rand::random::<u32>()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        assert!(!path_acl_trusted(&dir));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn elevated_relaunch_is_not_background() {
        let params = elevated_params("--admin-check");
        assert!(params.contains("--elevated"));
        assert!(params.contains("--admin-check"));
        assert!(!params.contains("--background"));
    }

    #[test]
    fn non_admin_tasks_never_request_system_or_highest() {
        let args = user_task_args("Cue Guard", "cmd", false);
        assert!(args.windows(2).any(|w| w == ["/SC", "MINUTE"]));
        assert!(!args.iter().any(|a| a == "SYSTEM" || a == "HIGHEST"));
        assert!(!args.iter().any(|a| a == "/RU" || a == "/RL"));
        let boot = user_task_args("Cue Guard Boot", "cmd", true);
        assert!(boot.windows(2).any(|w| w == ["/SC", "ONLOGON"]));
    }

    #[test]
    fn strict_guard_copy_does_not_reuse_a_locked_target() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = std::env::temp_dir().join(format!("cue-copy-{}", std::process::id()));
        let src = root.join("src.exe");
        let dst = root.join("dst.exe");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(&src, b"new").unwrap();
        std::fs::write(&dst, b"old").unwrap();
        let _lock = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(&dst)
            .unwrap();

        assert_eq!(copy_guard(&src, &dst, false).unwrap_err(), "guard");
        assert!(copy_guard(&src, &dst, true).is_ok());

        drop(_lock);
        let _ = std::fs::remove_dir_all(&root);
    }
}
