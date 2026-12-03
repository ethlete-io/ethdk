use std::fs;
use std::path::{Path, PathBuf};

pub(super) fn path(identifier: &str) -> PathBuf {
    cache_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join(identifier)
        .join("cef")
}

#[cfg(target_os = "linux")]
fn cache_dir() -> Option<PathBuf> {
    std::env::var_os("XDG_CACHE_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| std::env::home_dir().map(|home| home.join(".cache")))
}

#[cfg(target_os = "macos")]
fn cache_dir() -> Option<PathBuf> {
    std::env::home_dir().map(|home| home.join("Library/Caches"))
}

pub(super) fn exit_if_locked(profile: &Path) {
    if let Some((pid, executable)) = lock_owner(profile) {
        eprintln!("Timetrack is already running from {executable:?} (PID {pid}), so quit it first.");
        std::process::exit(1);
    }
}

fn lock_owner(profile: &Path) -> Option<(i32, PathBuf)> {
    let target = fs::read_link(profile.join("SingletonLock")).ok()?;
    let (host, pid) = target.to_str()?.rsplit_once('-')?;
    if gethostname::gethostname() != host {
        return None;
    }

    let pid: i32 = pid.parse().ok()?;
    if pid <= 0 {
        return None;
    }

    executable_path(pid).map(|path| (pid, path))
}

#[cfg(target_os = "linux")]
fn executable_path(pid: i32) -> Option<PathBuf> {
    fs::read_link(format!("/proc/{pid}/exe")).ok()
}

#[cfg(target_os = "macos")]
fn executable_path(pid: i32) -> Option<PathBuf> {
    use std::os::unix::ffi::OsStrExt;

    let mut buffer = [0; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    let length = unsafe { libc::proc_pidpath(pid, buffer.as_mut_ptr().cast(), buffer.len() as u32) };
    if length <= 0 {
        return None;
    }

    let path = std::ffi::CStr::from_bytes_until_nul(&buffer).ok()?;
    Some(PathBuf::from(std::ffi::OsStr::from_bytes(path.to_bytes())))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;

    fn owner_for_lock(host: &str, pid: i32) -> Option<(i32, PathBuf)> {
        let profile = std::env::temp_dir().join(format!("timetrack-cef-profile-{:016x}", rand::random::<u64>()));
        fs::create_dir(&profile).unwrap();
        symlink(format!("{host}-{pid}"), profile.join("SingletonLock")).unwrap();
        let owner = lock_owner(&profile);
        fs::remove_dir_all(&profile).unwrap();
        owner
    }

    #[test]
    fn finds_the_executable_from_a_live_local_lock() {
        let pid = std::process::id() as i32;
        let owner = owner_for_lock(&gethostname::gethostname().to_string_lossy(), pid);
        assert_eq!(owner, Some((pid, std::env::current_exe().unwrap())));
    }

    #[test]
    fn ignores_a_stale_lock() {
        assert_eq!(
            owner_for_lock(&gethostname::gethostname().to_string_lossy(), i32::MAX),
            None
        );
    }

    #[test]
    fn ignores_a_lock_from_another_host() {
        let other_host = format!("{}-other", gethostname::gethostname().to_string_lossy());
        assert_eq!(owner_for_lock(&other_host, std::process::id() as i32), None);
    }
}
