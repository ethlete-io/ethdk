mod call_status;
#[cfg(target_os = "linux")]
pub mod cef_signals;
mod child_env;
mod console_log;
#[cfg(debug_assertions)]
mod debug_hooks;
mod design;
mod design_action_log;
mod design_roots;
mod design_server;
mod error;
mod help;
#[cfg(unix)]
mod shutdown;
#[cfg(not(unix))]
mod shutdown {
    pub struct Signals;

    pub fn listen() -> Option<Signals> {
        None
    }

    pub fn end_on(_signals: Option<Signals>, _app: &tauri::AppHandle) {}

    pub fn exit_with_signal_code() {}
}
mod studio_code;
mod studio_open;
mod traffic_lights;
mod update;
#[cfg(target_os = "macos")]
mod webview_rebuild;
mod window_chrome;
#[cfg(target_os = "linux")]
mod window_chrome_wayland;

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

use tauri::Manager;

/// The top level of the repository the host was started in. Every git command runs from there, so a
/// path it prints is relative to the repository and not to the crate directory.
fn repository_root() -> Option<PathBuf> {
    static ROOT: OnceLock<Option<PathBuf>> = OnceLock::new();

    ROOT.get_or_init(read_repository_root).clone()
}

fn read_repository_root() -> Option<PathBuf> {
    let output = Command::new("git")
        .args(["rev-parse", "--show-toplevel"])
        .output()
        .ok()?;

    if !output.status.success() {
        return None;
    }

    let path = String::from_utf8_lossy(&output.stdout).trim().to_owned();

    if path.is_empty() {
        None
    } else {
        Some(PathBuf::from(path))
    }
}

fn git(args: &[&str]) -> Result<std::process::Output, String> {
    let root = repository_root().ok_or_else(|| "The host does not run inside a git repository.".to_owned())?;

    Command::new("git")
        .current_dir(root)
        .args(args)
        .output()
        .map_err(|error| format!("Unable to run git: {error}"))
}

async fn off_main<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn workspace_root() -> String {
    off_main(|| {
        repository_root()
            .map(|root| root.to_string_lossy().into_owned())
            .unwrap_or_default()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn workspace_status() -> String {
    off_main(|| match git(&["status", "--short"]) {
        Ok(output) => String::from_utf8_lossy(&output.stdout).trim().to_owned(),
        Err(message) => message,
    })
    .await
    .unwrap_or_else(|message| message)
}

#[tauri::command]
async fn workspace_check() -> String {
    off_main(|| match git(&["diff", "--check"]) {
        Ok(output) if output.status.success() => "git diff --check passed.".to_owned(),
        Ok(output) => String::from_utf8_lossy(&output.stdout).trim().to_owned(),
        Err(message) => message,
    })
    .await
    .unwrap_or_else(|message| message)
}

#[tauri::command]
async fn workspace_diff() -> String {
    off_main(|| match git(&["diff", "--stat"]) {
        Ok(output) => String::from_utf8_lossy(&output.stdout).trim().to_owned(),
        Err(message) => message,
    })
    .await
    .unwrap_or_else(|message| message)
}

/// A desktop launcher starts the app with a trimmed PATH, and then no agent CLI is found at all.
/// `fix_path_env` reads the login shell's PATH, but it *replaces* PATH with whatever that shell
/// printed - and a shell that also prints a clear-screen escape leaves PATH empty, so not even git
/// is reachable. Widen instead: what the shell adds goes in front, what the launcher gave stays.
fn widen_path() {
    let inherited = std::env::var_os("PATH").unwrap_or_default();

    let _ = fix_path_env::fix();

    let shell = std::env::var_os("PATH").unwrap_or_default();

    if let Some(widened) = widened(&shell, &inherited) {
        std::env::set_var("PATH", widened);
    }
}

fn widened(shell: &OsStr, inherited: &OsStr) -> Option<OsString> {
    let mut entries: Vec<PathBuf> = Vec::new();

    for entry in std::env::split_paths(shell).chain(std::env::split_paths(inherited)) {
        if entry.as_os_str().is_empty() || entries.contains(&entry) {
            continue;
        }

        entries.push(entry);
    }

    std::env::join_paths(entries).ok()
}

const PANIC_LOG: &str = "ethlete-studio-panics.log";

fn panic_report(thread: Option<&str>, message: &str, backtrace: &str) -> String {
    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or_default();

    format!(
        "Studio panic at unix {seconds} on thread {}: {message}\n{backtrace}\n",
        thread.unwrap_or("<unnamed>")
    )
}

fn append_panic_report(path: &std::path::Path, report: &str) {
    use std::io::Write;

    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(report.as_bytes());
    }
}

pub fn run() {
    let previous_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        previous_hook(info);
        let report = panic_report(
            std::thread::current().name(),
            &info.to_string(),
            &std::backtrace::Backtrace::force_capture().to_string(),
        );
        eprintln!("{report}");
        append_panic_report(&std::env::temp_dir().join(PANIC_LOG), &report);
    }));

    widen_path();
    child_env::remember();

    let signals = shutdown::listen();
    #[cfg(target_os = "linux")]
    cef_signals::hold();
    let builder = tauri::Builder::default();
    let builder = builder.runtime(cef_runtime());
    #[cfg(target_os = "macos")]
    let builder = builder.on_web_content_process_terminate(webview_rebuild::on_terminate);

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(design_server::DesignServers::default())
        .manage(call_status::StatusWatch::default())
        .manage(studio_open::OpenWatch::default())
        .manage(update::PendingUpdate::default())
        .manage(window_chrome::ChromeWatch::default())
        .setup(|app| {
            #[cfg(target_os = "linux")]
            cef_signals::release();
            shutdown::end_on(signals, app.handle());
            #[cfg(debug_assertions)]
            debug_hooks::open_root(app.handle());
            console_log::start(app.handle())?;
            register_design_runtime(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            call_status::design_status_watch,
            studio_open::design_open_watch,
            design::design_project,
            design_action_log::design_action_refused,
            design_roots::design_roots,
            design_roots::design_roots_add,
            design_roots::design_roots_forget,
            design_roots::design_roots_search,
            design_roots::design_scan,
            design_server::design_server_start,
            design_server::design_server_state,
            design_server::design_server_stop,
            design_server::design_server_restart,
            design_server::design_server_rebuild,
            design_server::design_mcp_entry,
            design_server::design_claude_plugin,
            help::help_open,
            studio_code::studio_code_state,
            studio_code::studio_quit_for_rebuild,
            update::update_ready,
            update::update_restart,
            window_chrome::window_chrome_watch,
            workspace_check,
            workspace_diff,
            workspace_root,
            workspace_status
        ])
        .build(tauri::generate_context!())
        .expect("Ethlete Studio failed to run")
        .run(|handle, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                design_server::stop_every(&handle.state::<design_server::DesignServers>());
                studio_code::stop_frontend();
                update::install_pending(&handle.state::<update::PendingUpdate>());
                handle.state::<window_chrome::ChromeWatch>().stop();
                drain_cef();
            }
        });
    shutdown::exit_with_signal_code();
}

/// Workaround: tauri-runtime-cef calls `cef::shutdown` right after the last `OnBeforeClose`
/// (crates/tauri-runtime-cef/src/runtime.rs:3411 at tauri rev 9d1a5b176), before the closed
/// Chrome-style browser's deletion task has run; `CefShutdown` then crashes in
/// `BrowserManagerService::Shutdown`. Remove it once tauri-runtime-cef waits for the browser's
/// destruction before `cef::shutdown`. Pumps CEF the way its external-pump sample does:
/// https://github.com/chromiumembedded/cef/blob/master/tests/shared/browser/main_message_loop_external_pump_linux.cc
fn drain_cef() {
    for _ in 0..10 {
        tauri_runtime_cef::cef::do_message_loop_work();
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

/// The page fetches the design server on a loopback address. Chromium's Local Network Access holds
/// that request until a permission prompt is answered, and on Windows CEF shows none, so the fetch
/// never settles.
fn cef_runtime() -> tauri_runtime_cef::Cef {
    use tauri_runtime_cef::cef::{ContentSettingTypes, ContentSettingValues};

    let runtime = tauri_runtime_cef::Cef::default()
        .secret_storage(console_log::secret_storage())
        .default_content_setting(ContentSettingTypes::LOOPBACK_NETWORK, ContentSettingValues::ALLOW);

    #[cfg(debug_assertions)]
    let runtime = match debug_hooks::cdp_port() {
        Some(port) => {
            debug_hooks::forget_disallowed_port();
            runtime
                .remote_debugging(tauri_runtime_cef::RemoteDebugging::Port {
                    port,
                    allowed_origins: vec![],
                })
                .global_preference("devtools.remote_debugging.allowed", true)
        }
        None => runtime,
    };

    runtime
}

fn register_design_runtime(app: &tauri::AppHandle) {
    let app_data = if cfg!(windows) {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .filter(|dir| dir.is_absolute())
            .map(|dir| dir.join(&app.config().identifier))
    } else {
        app.path().app_data_dir().ok()
    };
    let Some(app_data) = app_data else {
        return;
    };

    let entry = app
        .path()
        .resource_dir()
        .ok()
        .map(|dir| dir.join("cli-runtime/src/bin.js"))
        .filter(|entry| entry.is_file());
    #[cfg(debug_assertions)]
    let entry =
        entry.or_else(|| Some(studio_code::repo_root().join("dist/apps/ethlete-studio/cli-runtime/src/bin.js")));

    if let Some(entry) = entry {
        if let Err(error) = record_design_runtime(&app_data, &entry) {
            eprintln!("Could not record the Studio design runtime: {error}");
        }
    }
}

fn record_design_runtime(app_data: &Path, entry: &Path) -> std::io::Result<()> {
    if !entry.is_file() {
        return Ok(());
    }

    #[derive(serde::Serialize)]
    struct DesignRuntime {
        entry: PathBuf,
    }

    let record = serde_json::to_vec(&DesignRuntime {
        entry: std::path::absolute(entry)?,
    })?;
    let path = app_data.join("design-runtime.json");
    let temp = app_data.join(format!("design-runtime.{}.tmp", std::process::id()));

    std::fs::create_dir_all(app_data)?;
    let result = std::fs::write(&temp, record).and_then(|()| std::fs::rename(&temp, path));
    if result.is_err() {
        let _ = std::fs::remove_file(temp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_the_shipped_design_runtime_only_when_it_exists() {
        let root = std::env::temp_dir().join(format!("studio-design-runtime-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let app_data = root.join("data/io.ethlete.studio");
        let record = app_data.join("design-runtime.json");
        let entry = root.join("portable studio/cli-runtime/src/bin.js");

        record_design_runtime(&app_data, &entry).unwrap();
        assert!(!record.exists());

        std::fs::create_dir_all(entry.parent().unwrap()).unwrap();
        std::fs::write(&entry, "").unwrap();
        record_design_runtime(&app_data, &entry).unwrap();

        let json: serde_json::Value = serde_json::from_slice(&std::fs::read(&record).unwrap()).unwrap();
        assert_eq!(json, serde_json::json!({ "entry": entry }));

        let moved = root.join("moved studio/cli-runtime/src/bin.js");
        std::fs::create_dir_all(moved.parent().unwrap()).unwrap();
        std::fs::rename(&entry, &moved).unwrap();
        record_design_runtime(&app_data, &moved).unwrap();

        let json: serde_json::Value = serde_json::from_slice(&std::fs::read(&record).unwrap()).unwrap();
        assert_eq!(json, serde_json::json!({ "entry": moved }));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_panic_report_is_appended_after_the_earlier_ones() {
        let path = std::env::temp_dir().join(format!("studio-panic-test-{}.log", std::process::id()));
        let _ = std::fs::remove_file(&path);

        append_panic_report(&path, &panic_report(Some("tokio-rt-worker"), "first", "frame a"));
        append_panic_report(&path, &panic_report(None, "second", "frame b"));

        let log = std::fs::read_to_string(&path).unwrap();
        let _ = std::fs::remove_file(&path);

        assert!(log.contains("on thread tokio-rt-worker: first\nframe a\n"));
        assert!(log.contains("on thread <unnamed>: second\nframe b\n"));
        assert!(log.find("first").unwrap() < log.find("second").unwrap());
    }

    #[test]
    fn a_widened_path_keeps_every_entry_whole_once() {
        let shell = std::env::join_paths(["/opt/homebrew/bin", "/usr/bin"]).unwrap();
        let inherited = std::env::join_paths(["/usr/bin", "/bin"]).unwrap();
        let path = widened(&shell, &inherited).unwrap();

        assert_eq!(
            std::env::split_paths(&path).collect::<Vec<_>>(),
            ["/opt/homebrew/bin", "/usr/bin", "/bin"].map(PathBuf::from)
        );
    }

    #[cfg(windows)]
    #[test]
    fn a_widened_windows_path_keeps_its_drive_letters() {
        let shell = OsString::from(r"C:\Windows;C:\Program Files\nodejs");
        let inherited = OsString::from(r"C:\Windows;D:\tools");

        assert_eq!(
            widened(&shell, &inherited).unwrap(),
            OsString::from(r"C:\Windows;C:\Program Files\nodejs;D:\tools")
        );
    }

    #[test]
    fn the_page_may_reach_the_design_server_on_loopback_without_a_prompt() {
        let runtime = format!("{:?}", cef_runtime());
        let settings = runtime.split_once("content_settings:").unwrap().1;
        let settings = &settings[..settings.find(']').unwrap()];

        assert!(
            settings.contains("LOOPBACK_NETWORK") && settings.contains("ALLOW"),
            "content settings: {settings}"
        );
    }

    fn registered_commands() -> Vec<String> {
        let source = include_str!("lib.rs");
        let list = source
            .split_once("generate_handler![")
            .expect("lib.rs registers commands")
            .1
            .split_once(']')
            .expect("the command list ends")
            .0;

        list.split(',')
            .map(|entry| entry.trim().rsplit("::").next().unwrap_or_default().to_owned())
            .filter(|entry| !entry.is_empty())
            .collect()
    }

    #[test]
    fn every_registered_command_has_a_generated_permission() {
        let build = include_str!("../build.rs");

        for command in registered_commands() {
            assert!(
                build.contains(&format!("\"{command}\"")),
                "build.rs does not list {command}"
            );
        }
    }

    #[test]
    fn every_registered_command_is_allowed_by_the_capability() {
        let capability = include_str!("../capabilities/default.json");

        for command in registered_commands() {
            let permission = format!("\"allow-{}\"", command.replace('_', "-"));

            assert!(
                capability.contains(&permission),
                "the default capability does not allow {command}"
            );
        }
    }
}
