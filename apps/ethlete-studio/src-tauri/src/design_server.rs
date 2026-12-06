use std::collections::HashMap;
use std::future::Future;
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};
use tokio::process::{Child, ChildStdin};

use crate::design::{port_of, read_config};
use crate::error::{StudioError, StudioResult};

/// Where this repository builds the design tool. Used only when the app ships no copy, and
/// `ETHLETE_CLI` overrules it.
const CLI_ENTRY: &str = "dist/libs/studio/src/bin.js";

/// The product name `tauri.conf.json` gives the app. Tauri builds the resource directory out of it
/// on Linux, so the two must stay equal.
const PRODUCT_NAME: &str = "Ethlete Studio";

/// The entry of the design tool the app carries, under Tauri's resource directory, as
/// `RUNTIME_ENTRY` in tools/scripts/design-cli-runtime.mjs writes it. It brings its own
/// `node_modules`, so it draws a checkout that installs no design tooling at all.
const SHIPPED_CLI: &str = "cli-runtime/src/bin.js";
const SHIPPED_CLAUDE_PLUGIN: &str = "claude-plugin";
const CLAUDE_PLUGIN_MARKETPLACE: &str = ".claude-plugin/marketplace.json";

/// Enough of the server's output to read a failure, short enough to send on every poll.
const LOG_LINES: usize = 40;

/// A cold start builds the design page, so the first answer takes far longer than a restart.
const START_TIMEOUT: Duration = Duration::from_secs(90);
// A cli older than `design stamp` reads `stamp` as a checkout path and serves it until killed.
const STAMP_TIMEOUT: Duration = Duration::from_secs(5);

const STAMP_PATH: &str = "/__design/stamp";

const POLL: Duration = Duration::from_millis(250);

const STOP_GRACE: Duration = Duration::from_secs(3);

const DESIGN_SOURCE_DIRS: [&str; 2] = ["src", "design"];

const CLI_CORE_SOURCE_DIRS: [&str; 1] = ["src"];

const DESIGN_SOURCE_FILES: [&str; 1] = ["package.json"];

const BUILD_INFO: &str = "dist/libs/studio/build-info.json";

const SHIPPED_BUILD_INFO: &str = "dist/apps/ethlete-studio/cli-runtime/build-info.json";

/// Renews the runtime, which a development build starts in place of `dist/libs/studio` once it exists.
const CLI_BUILD: [&str; 3] = ["nx", "run", "ethlete-studio:cli-runtime"];

/// Written by `libs/studio/src/lib/design/crash-log.ts`, one entry per crash.
const CRASH_LOG: &str = ".ethlete/cache/design-server-crash.log";

const CRASH_SEPARATOR: &str = "\n---\n";

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ServerState {
    pub port: u16,
    pub listening: bool,
    /// True when this Studio started the server. Only then can Studio stop it again.
    pub managed: bool,
    /// True when something listens that this Studio did not start.
    pub foreign: bool,
    /// True when the listening server was started from a different cli than the one on disk now,
    /// or reports no stamp at all.
    pub stale: bool,
    /// Why `stale` is set, `None` while it is not.
    pub stale_reason: Option<StaleReason>,
    /// True when a server this Studio started has since ended. Its last output stays in `log`.
    pub exited: bool,
    /// The crash-log entry of the exited server, when it died of an uncaught error.
    pub crash: Option<ServerCrash>,
    /// `None` when the log is still the one the caller named by `log_revision`.
    pub log: Option<Vec<String>>,
    pub log_revision: u64,
    /// The step a start or restart is in, `None` when none runs.
    pub phase: Option<StartPhase>,
    /// Milliseconds spent in `phase`, 0 without one.
    pub phase_ms: u64,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum StaleReason {
    /// This repository's design build was built from other sources than `libs/studio` holds now.
    CliBuildOutdated,
    /// The server answers no stamp, or another one than the cli Studio would start it with.
    Stamp,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum StartPhase {
    Starting,
    CliBuild,
    AppBuild,
}

impl StartPhase {
    fn named(name: &str) -> Option<Self> {
        match name {
            "cli-build" => Some(Self::CliBuild),
            "app-build" => Some(Self::AppBuild),
            _ => None,
        }
    }
}

struct PhaseGuard {
    servers: DesignServers,
    checkout: String,
}

impl Drop for PhaseGuard {
    fn drop(&mut self) {
        if let Ok(mut phases) = self.servers.phases.lock() {
            phases.remove(&self.checkout);
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ServerCrash {
    pub time: String,
    pub pid: u32,
    pub port: u16,
    pub path: String,
    pub stack: Vec<String>,
}

#[derive(Default)]
struct Log {
    lines: Vec<String>,
    revision: u64,
}

static LOG_REVISION: AtomicU64 = AtomicU64::new(1);

impl Log {
    fn new(lines: Vec<String>) -> Self {
        Self {
            lines,
            revision: LOG_REVISION.fetch_add(1, Ordering::Relaxed),
        }
    }

    fn push(&mut self, line: String) {
        self.lines.push(line);

        let overflow = self.lines.len().saturating_sub(LOG_LINES);

        self.lines.drain(..overflow);
        self.revision = LOG_REVISION.fetch_add(1, Ordering::Relaxed);
    }
}

struct Server {
    child: Child,
    _stdin: Option<ChildStdin>,
    log: Arc<Mutex<Log>>,
    cli_sha: Option<String>,
    pid: Option<u32>,
    crash: Option<Option<ServerCrash>>,
}

#[derive(Default, Clone)]
pub struct DesignServers {
    table: Arc<Mutex<HashMap<String, Server>>>,
    /// Stale verdicts per checkout and port, kept until the port stops answering or Studio starts a server on it.
    verdicts: Arc<Mutex<HashMap<(String, u16), bool>>>,
    phases: Arc<Mutex<HashMap<String, (StartPhase, Instant)>>>,
}

impl DesignServers {
    fn begin(&self, checkout: &str) -> PhaseGuard {
        self.set_phase(checkout, StartPhase::Starting);

        PhaseGuard {
            servers: self.clone(),
            checkout: checkout.to_owned(),
        }
    }

    fn set_phase(&self, checkout: &str, phase: StartPhase) {
        if let Ok(mut phases) = self.phases.lock() {
            if phases.get(checkout).map(|(current, _)| *current) != Some(phase) {
                phases.insert(checkout.to_owned(), (phase, Instant::now()));
            }
        }
    }

    fn phase_of(&self, checkout: &str) -> (Option<StartPhase>, u64) {
        let phases = match self.phases.lock() {
            Ok(phases) => phases,
            Err(_) => return (None, 0),
        };

        match phases.get(checkout) {
            Some((phase, since)) => (Some(*phase), since.elapsed().as_millis() as u64),
            None => (None, 0),
        }
    }

    pub fn cli_sha(&self) -> Option<String> {
        self.table
            .lock()
            .ok()?
            .values()
            .find_map(|server| server.cli_sha.clone())
    }
}

fn port_of_checkout(checkout: &str) -> StudioResult<u16> {
    read_config(checkout)
        .map(|config| port_of(&config))
        .map_err(StudioError::Rejected)
}

/// Vite binds the IPv6 loopback alone, so a probe of 127.0.0.1 answers that a running server is
/// stopped and Studio starts a second one on a port already in use.
const LOOPBACK: [IpAddr; 2] = [IpAddr::V6(Ipv6Addr::LOCALHOST), IpAddr::V4(Ipv4Addr::LOCALHOST)];

async fn listening(port: u16) -> bool {
    for host in LOOPBACK {
        let probe = tokio::net::TcpStream::connect(SocketAddr::new(host, port));

        if matches!(tokio::time::timeout(POLL, probe).await, Ok(Ok(_))) {
            return true;
        }
    }

    false
}

async fn state(
    servers: &DesignServers,
    checkout: &str,
    port: u16,
    known_log: Option<u64>,
) -> StudioResult<ServerState> {
    let listening = listening(port).await;
    let mut table = servers.table.lock().map_err(|_| StudioError::Poisoned)?;
    let mut lines = Vec::new();
    let mut log_revision = 0;
    let mut managed = false;
    let mut exited = false;
    let mut crash = None;
    let (phase, phase_ms) = servers.phase_of(checkout);

    if let Some(server) = table.get_mut(checkout) {
        let log = server.log.lock().map_err(|_| StudioError::Poisoned)?;

        log_revision = log.revision;

        if known_log != Some(log_revision) {
            lines = log.lines.clone();
        }

        drop(log);
        managed = matches!(server.child.try_wait(), Ok(None));
        exited = !managed;

        if exited {
            let pid = server.pid;

            crash = server
                .crash
                .get_or_insert_with(|| pid.and_then(|pid| read_crash(checkout, pid, port)))
                .clone();
        }
    }

    Ok(ServerState {
        port,
        listening,
        managed,
        foreign: listening && !managed,
        stale: false,
        stale_reason: None,
        exited,
        crash,
        log: (known_log != Some(log_revision)).then_some(lines),
        log_revision,
        phase,
        phase_ms,
    })
}

fn read_crash(checkout: &str, pid: u32, port: u16) -> Option<ServerCrash> {
    let path = Path::new(checkout).join(CRASH_LOG);
    let text = std::fs::read_to_string(&path).ok()?;

    crash_of(&text, pid, port, &path.to_string_lossy())
}

/// The newest entry of a crash log that the server with `pid` on `port` wrote. Entries of earlier
/// servers stay in the log and match neither.
fn crash_of(text: &str, pid: u32, port: u16, path: &str) -> Option<ServerCrash> {
    text.rsplit(CRASH_SEPARATOR).find_map(|entry| {
        let (head, first) = entry.split_once(": ")?;
        let mut words = head.split(' ');
        let (time, "pid", entry_pid, "port", entry_port, None) = (
            words.next()?,
            words.next()?,
            words.next()?,
            words.next()?,
            words.next()?,
            words.next(),
        ) else {
            return None;
        };

        if entry_pid.parse::<u32>().ok()? != pid || entry_port.parse::<u16>().ok()? != port {
            return None;
        }

        let stack = first.trim_end_matches('\n').lines().map(str::to_owned).collect();

        Some(ServerCrash {
            time: time.to_owned(),
            pid,
            port,
            path: path.to_owned(),
            stack,
        })
    })
}

fn served_stamp(port: u16) -> Option<serde_json::Value> {
    for host in LOOPBACK {
        let Ok(mut stream) = TcpStream::connect_timeout(&SocketAddr::new(host, port), POLL) else {
            continue;
        };

        let _ = stream.set_read_timeout(Some(STOP_GRACE));
        let request = format!("GET {STAMP_PATH} HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\n\r\n");

        if stream.write_all(request.as_bytes()).is_err() {
            continue;
        }

        let mut answer = String::new();

        if stream.read_to_string(&mut answer).is_err() {
            continue;
        }

        let (head, body) = answer.split_once("\r\n\r\n")?;

        if !head.starts_with("HTTP/1.1 200") && !head.starts_with("HTTP/1.0 200") {
            return None;
        }

        let stamp: serde_json::Value = serde_json::from_str(body.trim()).ok()?;

        return (stamp.get("version")?.is_string() && stamp.get("build")?.is_string()).then_some(stamp);
    }

    None
}

async fn own_stamp(checkout: &str) -> Option<serde_json::Value> {
    let entry = cli_entry(Path::new(checkout))?;

    let output = tokio::time::timeout(
        STAMP_TIMEOUT,
        crate::child_env::command("node")
            .arg(entry)
            .arg("design")
            .arg("stamp")
            .current_dir(checkout)
            .stdin(Stdio::null())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .ok()?
    .ok()?;

    serde_json::from_slice(&output.stdout).ok()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Verdict {
    Current,
    Stale,
    /// The server answered no stamp yet. It reads as stale, but a server still starting answers later.
    Unanswered,
}

/// A listening server is stale when it answers no stamp, or one that differs from the stamp of the
/// cli Studio would start it with. A cli that cannot print its own stamp cannot be compared with.
async fn is_stale(checkout: &str, port: u16) -> Verdict {
    let Ok(Some(served)) = tokio::task::spawn_blocking(move || served_stamp(port)).await else {
        return Verdict::Unanswered;
    };

    match own_stamp(checkout).await {
        Some(own) if stamps_differ(&own, &served) => Verdict::Stale,
        _ => Verdict::Current,
    }
}

/// The served stamp carries more fields than `design stamp` prints; only the version and build name the cli.
fn stamps_differ(own: &serde_json::Value, served: &serde_json::Value) -> bool {
    ["version", "build"]
        .iter()
        .any(|field| own.get(field) != served.get(field))
}

fn forget_verdict(servers: &DesignServers, checkout: &str, port: u16) -> StudioResult<()> {
    servers
        .verdicts
        .lock()
        .map_err(|_| StudioError::Poisoned)?
        .remove(&(checkout.to_owned(), port));

    Ok(())
}

async fn judged_with<F, J, G, O>(
    servers: &DesignServers,
    checkout: &str,
    port: u16,
    known_log: Option<u64>,
    outdated: O,
    judge: J,
) -> StudioResult<ServerState>
where
    J: FnOnce() -> F,
    F: Future<Output = Verdict>,
    O: FnOnce() -> G,
    G: Future<Output = bool>,
{
    let mut current = state(servers, checkout, port, known_log).await?;

    if !current.listening {
        forget_verdict(servers, checkout, port)?;

        return Ok(current);
    }

    if outdated().await {
        current.stale = true;
        current.stale_reason = Some(StaleReason::CliBuildOutdated);

        return Ok(current);
    }

    let key = (checkout.to_owned(), port);
    let cached = servers
        .verdicts
        .lock()
        .map_err(|_| StudioError::Poisoned)?
        .get(&key)
        .copied();

    current.stale = match cached {
        Some(stale) => stale,
        None => {
            let verdict = judge().await;
            let stale = verdict != Verdict::Current;

            if verdict != Verdict::Unanswered {
                servers
                    .verdicts
                    .lock()
                    .map_err(|_| StudioError::Poisoned)?
                    .insert(key, stale);
            }

            stale
        }
    };
    current.stale_reason = current.stale.then_some(StaleReason::Stamp);

    Ok(current)
}

async fn judged(
    servers: &DesignServers,
    checkout: &str,
    port: u16,
    known_log: Option<u64>,
) -> StudioResult<ServerState> {
    judged_with(
        servers,
        checkout,
        port,
        known_log,
        || async { cfg!(debug_assertions) && tokio::task::spawn_blocking(built_cli_outdated).await.unwrap_or(false) },
        || is_stale(checkout, port),
    )
    .await
}

fn built_cli_outdated() -> bool {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");

    cli_build_is_stale(&root.join("libs/studio"), &built_cli_info(&root))
}

/// The build-info of the copy a development build starts: the runtime once one is built, else `dist/libs/studio`.
fn built_cli_info(root: &Path) -> PathBuf {
    let shipped = root.join(SHIPPED_BUILD_INFO);

    match shipped.is_file() {
        true => shipped,
        false => root.join(BUILD_INFO),
    }
}

/// A missing or unreadable build-info.json is not stale: there is no build to compare with.
fn cli_build_is_stale(design_root: &Path, build_info: &Path) -> bool {
    let Ok(text) = std::fs::read_to_string(build_info) else {
        return false;
    };
    let Ok(info) = serde_json::from_str::<Value>(&text) else {
        return false;
    };

    info.get("sourceHash").and_then(Value::as_str) != Some(design_source_hash_at_head(design_root).as_str())
}

fn git_output(dir: &Path, args: &[&str]) -> Option<Vec<u8>> {
    let output = std::process::Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .ok()?;

    output.status.success().then_some(output.stdout)
}

fn blobs_at_head(dir: &Path, listed: &[(String, String)]) -> Option<Vec<Vec<u8>>> {
    use std::io::{BufRead, Read, Write};

    let mut child = std::process::Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["cat-file", "--batch"])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .ok()?;

    let mut stdin = child.stdin.take()?;
    let requests: String = listed.iter().map(|(sha, _)| format!("{sha}\n")).collect();
    let writer = std::thread::spawn(move || stdin.write_all(requests.as_bytes()));

    let mut out = std::io::BufReader::new(child.stdout.take()?);
    let mut blobs = Vec::with_capacity(listed.len());

    for _ in listed {
        let mut header = String::new();

        out.read_line(&mut header).ok()?;

        let size: usize = header.split_whitespace().nth(2)?.parse().ok()?;
        let mut content = vec![0; size];

        out.read_exact(&mut content).ok()?;
        out.read_line(&mut String::new()).ok()?;
        blobs.push(content);
    }

    writer.join().ok()?.ok()?;
    child.wait().ok()?;

    Some(blobs)
}

/// The sources `design_source_hash` reads, as HEAD commits them, in the order it feeds them. None outside a git checkout or when HEAD holds none of them.
fn design_sources_at_head(design_root: &Path) -> Option<Vec<(String, Vec<u8>)>> {
    let top = PathBuf::from(
        String::from_utf8(git_output(design_root, &["rev-parse", "--show-toplevel"])?)
            .ok()?
            .trim(),
    );
    let relative = design_root
        .canonicalize()
        .ok()?
        .strip_prefix(top.canonicalize().ok()?)
        .ok()?
        .to_path_buf();
    let core_relative = relative.parent()?.join("cli-core");
    let slash = |path: &Path| posix_path(&path.to_string_lossy(), std::path::MAIN_SEPARATOR);

    let mut groups: Vec<(PathBuf, PathBuf, String)> = DESIGN_SOURCE_DIRS
        .iter()
        .map(|dir| (relative.join(dir), relative.clone(), String::new()))
        .collect();

    groups.extend(CLI_CORE_SOURCE_DIRS.iter().map(|dir| {
        (
            core_relative.join(dir),
            core_relative.clone(),
            "../cli-core/".to_string(),
        )
    }));

    let manifests: Vec<PathBuf> = DESIGN_SOURCE_FILES.iter().map(|name| relative.join(name)).collect();

    let mut args = vec![
        "ls-tree".to_string(),
        "-r".to_string(),
        "-z".to_string(),
        "--full-tree".to_string(),
        "HEAD".to_string(),
        "--".to_string(),
    ];

    args.extend(groups.iter().map(|(dir, _, _)| slash(dir)));
    args.extend(manifests.iter().map(|file| slash(file)));

    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let listing = String::from_utf8(git_output(design_root, &arg_refs)?).ok()?;

    let tree: Vec<(String, String, String)> = listing
        .split('\0')
        .filter_map(|entry| {
            let (meta, path) = entry.split_once('\t')?;
            let mut fields = meta.split(' ');
            let mode = fields.next()?;
            let sha = fields.nth(1)?;

            (mode != "120000").then(|| (path.to_string(), sha.to_string(), mode.to_string()))
        })
        .collect();

    let mut entries: Vec<(String, String)> = Vec::new();

    for (dir, root, prefix) in &groups {
        let dir = slash(dir);
        let root = slash(root);

        let mut files: Vec<(String, String)> = tree
            .iter()
            .filter(|(path, _, _)| path.starts_with(&format!("{dir}/")))
            .filter(|(path, _, _)| !path.split('/').any(|part| part == "node_modules"))
            .filter(|(path, _, _)| !path.ends_with(".spec.ts") && !path.ends_with(".md"))
            .map(|(path, sha, _)| {
                let key = format!("{prefix}{}", path.strip_prefix(&format!("{root}/")).unwrap_or(path));

                (key, sha.clone())
            })
            .collect();

        files.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));
        entries.extend(files);
    }

    for (name, file) in DESIGN_SOURCE_FILES.iter().zip(&manifests) {
        let file = slash(file);

        if let Some((_, sha, _)) = tree.iter().find(|(path, _, _)| *path == file) {
            entries.push((name.to_string(), sha.clone()));
        }
    }

    if entries.is_empty() {
        return None;
    }

    let shas: Vec<(String, String)> = entries.iter().map(|(key, sha)| (sha.clone(), key.clone())).collect();
    let blobs = blobs_at_head(design_root, &shas)?;

    Some(entries.into_iter().map(|(key, _)| key).zip(blobs).collect())
}

/// The hash the runtime records: of the sources as HEAD commits them, so an uncommitted edit is not a stale build. Outside a git checkout it hashes the files on disk.
fn design_source_hash_at_head(design_root: &Path) -> String {
    let Some(entries) = design_sources_at_head(design_root) else {
        return design_source_hash(design_root);
    };

    let mut hash = Sha256::new();

    for (key, content) in entries {
        hash.update(key.as_bytes());
        hash.update([0]);
        hash.update(content);
        hash.update([0]);
    }

    hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect()
}

fn source_files(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    entries
        .flatten()
        .filter(|entry| entry.file_name() != "node_modules")
        .filter(|entry| entry.file_type().is_ok_and(|kind| !kind.is_symlink()))
        .flat_map(|entry| {
            let path = entry.path();

            if path.is_dir() {
                source_files(&path)
            } else {
                vec![path]
            }
        })
        .filter(|file| {
            let name = file.to_string_lossy();

            !name.ends_with(".spec.ts") && !name.ends_with(".md")
        })
        .collect()
}

fn posix_path(path: &str, separator: char) -> String {
    path.split(separator).collect::<Vec<_>>().join("/")
}

/// Mirrors `designSourceHash` in libs/cli-core/src/lib/source-hash.ts.
fn design_source_hash(design_root: &Path) -> String {
    let mut hash = Sha256::new();

    let core_root = design_root.join("..").join("cli-core");
    let roots = DESIGN_SOURCE_DIRS
        .iter()
        .map(|dir| (design_root.join(dir), design_root.to_path_buf(), PathBuf::new()))
        .chain(
            CLI_CORE_SOURCE_DIRS
                .iter()
                .map(|dir| (core_root.join(dir), core_root.clone(), Path::new("..").join("cli-core"))),
        );

    for (path, root, prefix) in roots {
        if !path.exists() {
            continue;
        }

        let mut files: Vec<(String, PathBuf)> = source_files(&path)
            .into_iter()
            .map(|file| {
                let relative = prefix.join(file.strip_prefix(&root).unwrap_or(&file));

                (posix_path(&relative.to_string_lossy(), std::path::MAIN_SEPARATOR), file)
            })
            .collect();

        files.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));

        for (key, file) in files {
            let Ok(content) = std::fs::read(&file) else {
                continue;
            };

            hash.update(key.as_bytes());
            hash.update([0]);
            hash.update(content);
            hash.update([0]);
        }
    }

    for name in DESIGN_SOURCE_FILES {
        let Ok(content) = std::fs::read(design_root.join(name)) else {
            continue;
        };

        hash.update(name.as_bytes());
        hash.update([0]);
        hash.update(content);
        hash.update([0]);
    }

    hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect()
}

#[cfg(unix)]
fn pids_on_port(port: u16) -> Vec<i32> {
    let lsof = std::process::Command::new("lsof")
        .args(["-nP", "-t", &format!("-iTCP:{port}"), "-sTCP:LISTEN"])
        .output();

    if let Ok(output) = lsof {
        let pids: Vec<i32> = String::from_utf8_lossy(&output.stdout)
            .lines()
            .filter_map(|line| line.trim().parse().ok())
            .collect();

        if !pids.is_empty() {
            return pids;
        }
    }

    let Ok(output) = std::process::Command::new("ss")
        .args(["-H", "-ltnp", "sport", "=", &format!(":{port}")])
        .output()
    else {
        return Vec::new();
    };

    parse_ss_pids(&String::from_utf8_lossy(&output.stdout))
}

#[cfg(unix)]
fn parse_ss_pids(text: &str) -> Vec<i32> {
    let mut pids: Vec<i32> = text
        .split("pid=")
        .skip(1)
        .filter_map(|rest| {
            let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();

            digits.parse().ok()
        })
        .collect();

    pids.sort_unstable();
    pids.dedup();
    pids
}

/// Ends whatever listens on the port, started by Studio or not. Only the listening process is
/// signalled, never one picked by its command line, since every design server shares that.
#[cfg(unix)]
async fn stop_port(port: u16) {
    let pids = tokio::task::spawn_blocking(move || pids_on_port(port))
        .await
        .unwrap_or_default();

    for signal in [libc::SIGTERM, libc::SIGKILL] {
        for pid in &pids {
            // SAFETY: kill only reads the id, and the id was read from the port's own listener.
            unsafe {
                libc::kill(*pid, signal);
            }
        }

        let deadline = Instant::now() + STOP_GRACE;

        while Instant::now() < deadline && listening(port).await {
            tokio::time::sleep(POLL).await;
        }

        if !listening(port).await {
            return;
        }
    }
}

#[cfg(not(unix))]
async fn stop_port(_port: u16) {}

fn collect<R: AsyncRead + Unpin + Send + 'static>(source: R, log: Arc<Mutex<Log>>) {
    tokio::spawn(async move {
        let mut lines = BufReader::new(source).lines();

        while let Ok(Some(line)) = lines.next_line().await {
            let Ok(mut log) = log.lock() else {
                return;
            };

            log.push(line);
        }
    });
}

fn reachable_cli(checkout: &str) -> StudioResult<(PathBuf, Option<String>)> {
    entry_of(Path::new(checkout), shipped_cli).ok_or_else(|| {
        StudioError::Rejected(format!(
            "No copy of the design tool is reachable for {checkout}. Build one with \
             `npx nx build studio`, or point ETHLETE_CLI at a design entry."
        ))
    })
}

fn spawn(servers: &DesignServers, checkout: &str, mut preface: Vec<String>) -> StudioResult<()> {
    let (entry, reason) = reachable_cli(checkout)?;

    preface.extend(reason);
    spawn_from(servers, checkout, &entry, preface, None)
}

/// Starts the checkout's server. Started from this repository, it runs from a copy of the committed
/// CLI build, never from the build agents rewrite in the working tree. A development build switches
/// the frontend server to the build of the last committed frontend for every checkout.
struct Prepared {
    cli: Option<(crate::studio_code::CliCopy, Vec<String>)>,
    app_copy: Option<crate::studio_code::AppCopy>,
}

async fn prepare(servers: &DesignServers, checkout: &str) -> StudioResult<Prepared> {
    let repo_build = crate::studio_code::repo_build(Path::new(checkout));
    let on_phase = |name: &str| {
        if let Some(phase) = StartPhase::named(name) {
            servers.set_phase(checkout, phase);
        }
    };
    let cli = match repo_build.cli {
        true => Some(crate::studio_code::cli_copy(&on_phase).await?),
        false => None,
    };
    let app_copy = match repo_build.app {
        true => Some(crate::studio_code::app_copy(&on_phase).await?),
        false => None,
    };

    if cli.is_some() || app_copy.is_some() {
        servers.set_phase(checkout, StartPhase::Starting);
    }

    Ok(Prepared { cli, app_copy })
}

fn launch(
    servers: &DesignServers,
    checkout: &str,
    prepared: Prepared,
) -> StudioResult<Option<crate::studio_code::AppCopy>> {
    match prepared.cli {
        None => spawn(servers, checkout, Vec::new())?,
        Some((copy, preface)) => spawn_from(servers, checkout, &copy.entry, preface, Some(copy.sha))?,
    }

    Ok(prepared.app_copy)
}

async fn start(servers: &DesignServers, checkout: &str) -> StudioResult<Option<crate::studio_code::AppCopy>> {
    let prepared = prepare(servers, checkout).await?;

    launch(servers, checkout, prepared)
}

/// Studio runs the design tool itself, so a checkout needs no script and no design tooling of its
/// own. Node is the one thing the machine must still carry.
fn spawn_from(
    servers: &DesignServers,
    checkout: &str,
    entry: &Path,
    preface: Vec<String>,
    cli_sha: Option<String>,
) -> StudioResult<()> {
    let mut command = crate::child_env::command("node");

    command
        .arg(entry)
        .arg("design")
        .arg(checkout)
        .current_dir(checkout)
        .env("ETHLETE_DESIGN_EXIT_ON_STDIN_CLOSE", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    // The server exits when its stdin closes, so Studio must hold the pipe for the server's whole
    // life: its death by any route, SIGKILL included, is what closes it.
    // The server starts a bundler, which starts workers of its own, so a stop has to reach the
    // whole group. Its own group is what makes that reachable.
    #[cfg(unix)]
    command.process_group(0);

    let mut child = command.spawn().map_err(|error| match error.kind() {
        std::io::ErrorKind::NotFound => StudioError::NotInstalled("node".to_owned()),
        _ => StudioError::Io(error),
    })?;

    let stdin = child.stdin.take();
    let pid = child.id();
    let log = Arc::new(Mutex::new(Log::new(preface)));

    if let Some(stdout) = child.stdout.take() {
        collect(stdout, log.clone());
    }

    if let Some(stderr) = child.stderr.take() {
        collect(stderr, log.clone());
    }

    servers.table.lock().map_err(|_| StudioError::Poisoned)?.insert(
        checkout.to_owned(),
        Server {
            child,
            _stdin: stdin,
            log,
            cli_sha,
            pid,
            crash: None,
        },
    );

    Ok(())
}

async fn await_listening(servers: &DesignServers, checkout: &str, port: u16) {
    let deadline = Instant::now() + START_TIMEOUT;

    while Instant::now() < deadline {
        if listening(port).await {
            return;
        }

        if state(servers, checkout, port, None).await.is_ok_and(|read| read.exited) {
            return;
        }

        tokio::time::sleep(POLL).await;
    }
}

#[cfg(unix)]
fn signal_group(child: &Child) {
    let Some(pid) = child.id().and_then(|id| i32::try_from(id).ok()) else {
        return;
    };

    // SAFETY: kill only reads the id. The negative value addresses the child's own process group,
    // which the spawn created, so no other process can be reached by it.
    unsafe {
        libc::kill(-pid, libc::SIGTERM);
    }
}

#[cfg(not(unix))]
fn signal_group(_child: &Child) {}

pub async fn end(child: &mut Child) {
    signal_group(child);

    let deadline = Instant::now() + STOP_GRACE;

    while Instant::now() < deadline {
        if matches!(child.try_wait(), Ok(Some(_))) {
            return;
        }

        tokio::time::sleep(POLL).await;
    }

    let _ = child.start_kill();
    let _ = child.wait().await;
}

/// Every server this Studio started, stopped. The window is gone when the app exits, so nothing
/// can reach the Stop control any more and a left-over server would hold the port.
pub fn stop_every(servers: &DesignServers) {
    let Ok(mut table) = servers.table.lock() else {
        return;
    };

    for (_, mut server) in table.drain() {
        signal_group(&server.child);

        let _ = server.child.start_kill();
    }
}

#[tauri::command]
pub async fn design_server_state(
    servers: tauri::State<'_, DesignServers>,
    checkout: String,
    log_revision: Option<u64>,
) -> StudioResult<ServerState> {
    let port = port_of_checkout(&checkout)?;

    judged(servers.inner(), &checkout, port, log_revision).await
}

/// Starts the checkout's design server and answers once it accepts connections. A server that
/// already listens is left alone, whoever started it.
#[tauri::command]
pub async fn design_server_start(
    app: tauri::AppHandle,
    servers: tauri::State<'_, DesignServers>,
    checkout: String,
) -> StudioResult<ServerState> {
    let port = port_of_checkout(&checkout)?;
    let current = state(servers.inner(), &checkout, port, None).await?;

    if current.listening || current.managed {
        return Ok(current);
    }

    let phase = servers.begin(&checkout);
    let app_copy = start(servers.inner(), &checkout).await?;
    forget_verdict(servers.inner(), &checkout, port)?;
    await_listening(servers.inner(), &checkout, port).await;
    drop(phase);

    let answer = state(servers.inner(), &checkout, port, None).await;

    if let Some(copy) = app_copy {
        crate::studio_code::reload_on_switch(&app, &copy).await;
    }

    answer
}

/// Stops the server this Studio started. A server somebody else started stays up.
#[tauri::command]
pub async fn design_server_stop(
    servers: tauri::State<'_, DesignServers>,
    checkout: String,
) -> StudioResult<ServerState> {
    let port = port_of_checkout(&checkout)?;
    let taken = servers
        .table
        .lock()
        .map_err(|_| StudioError::Poisoned)?
        .remove(&checkout);

    if let Some(mut server) = taken {
        end(&mut server.child).await;
    }

    state(servers.inner(), &checkout, port, None).await
}

async fn restart(
    servers: &DesignServers,
    checkout: &str,
    port: u16,
    prepared: impl std::future::Future<Output = StudioResult<Prepared>>,
) -> StudioResult<Option<crate::studio_code::AppCopy>> {
    let prepared = prepared.await?;
    let taken = servers
        .table
        .lock()
        .map_err(|_| StudioError::Poisoned)?
        .remove(checkout);

    if let Some(mut server) = taken {
        end(&mut server.child).await;
    }

    if listening(port).await {
        stop_port(port).await;
    }

    if listening(port).await {
        return Err(StudioError::Rejected(format!(
            "Port {port} is still in use after stopping its listener."
        )));
    }

    let app_copy = launch(servers, checkout, prepared)?;
    forget_verdict(servers, checkout, port)?;
    await_listening(servers, checkout, port).await;

    Ok(app_copy)
}

/// Builds the design tool copy first, then stops whatever listens on the checkout's port and starts
/// the server Studio owns. A failed build leaves the running server alone.
#[tauri::command]
pub async fn design_server_restart(
    app: tauri::AppHandle,
    servers: tauri::State<'_, DesignServers>,
    checkout: String,
) -> StudioResult<ServerState> {
    let phase = servers.begin(&checkout);

    restarted(&app, servers.inner(), &checkout, phase).await
}

async fn restarted(
    app: &tauri::AppHandle,
    servers: &DesignServers,
    checkout: &str,
    phase: PhaseGuard,
) -> StudioResult<ServerState> {
    let port = port_of_checkout(checkout)?;
    let app_copy = restart(servers, checkout, port, prepare(servers, checkout)).await?;
    drop(phase);

    let answer = judged(servers, checkout, port, None).await;

    if let Some(copy) = app_copy {
        crate::studio_code::reload_on_switch(app, &copy).await;
    }

    answer
}

#[tauri::command]
pub async fn design_server_rebuild(
    app: tauri::AppHandle,
    servers: tauri::State<'_, DesignServers>,
    checkout: String,
) -> StudioResult<ServerState> {
    let phase = servers.begin(&checkout);

    servers.set_phase(&checkout, StartPhase::CliBuild);
    build_cli().await?;

    restarted(&app, servers.inner(), &checkout, phase).await
}

async fn build_cli() -> StudioResult<()> {
    let output = crate::child_env::command("npx")
        .args(CLI_BUILD)
        .current_dir(crate::studio_code::repo_root())
        .env("NX_NO_CLOUD", "true")
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|error| match error.kind() {
            std::io::ErrorKind::NotFound => StudioError::NotInstalled("npx".to_owned()),
            _ => StudioError::Io(error),
        })?;

    if output.status.success() {
        return Ok(());
    }

    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    let lines: Vec<&str> = text.lines().collect();

    Err(StudioError::Rejected(format!(
        "npx {} failed.\n{}",
        CLI_BUILD.join(" "),
        lines[lines.len().saturating_sub(LOG_LINES)..].join("\n")
    )))
}

fn resource_dir() -> Option<PathBuf> {
    let package = tauri::utils::PackageInfo {
        name: PRODUCT_NAME.to_owned(),
        version: env!("CARGO_PKG_VERSION").parse().ok()?,
        authors: "",
        description: "",
        crate_name: env!("CARGO_PKG_NAME"),
    };

    tauri::utils::platform::resource_dir(&package, &tauri::Env::default()).ok()
}

/// The copy of the design tool this app ships, else in a development build the copy
/// `nx cli-runtime` built; `None` when neither exists.
fn shipped_cli() -> Option<PathBuf> {
    let path = resource_dir()?.join(SHIPPED_CLI);

    if path.is_file() {
        return Some(path);
    }

    let built = crate::studio_code::repo_root()
        .join("dist/apps/ethlete-studio")
        .join(SHIPPED_CLI);

    (cfg!(all(debug_assertions, not(test))) && built.is_file()).then_some(built)
}

fn version_of(entry: &Path) -> Option<String> {
    let manifest = entry.parent()?.parent()?.join("package.json");
    let parsed: Value = serde_json::from_str(&std::fs::read_to_string(manifest).ok()?).ok()?;

    parsed.get("version")?.as_str().map(str::to_owned)
}

fn entry_of(checkout: &Path, shipped: impl FnOnce() -> Option<PathBuf>) -> Option<(PathBuf, Option<String>)> {
    if let Some(named) = std::env::var_os("ETHLETE_CLI") {
        let path = PathBuf::from(named);

        return path.is_file().then_some((path, None));
    }

    let own = Some(checkout.join(CLI_ENTRY)).filter(|path| path.is_file());

    let Some(shipped) = shipped() else {
        return own.map(|own| (own, None));
    };
    let reason = own.map(|own| {
        format!(
            "design tool: the app's copy {}, not the checkout's {}",
            version_of(&shipped).unwrap_or_else(|| "of no readable version".to_owned()),
            own.display(),
        )
    });

    Some((shipped, reason))
}

/// The `et` entry point that draws and checks a checkout: an explicit override, else the copy the
/// app ships, else the copy this repository builds.
pub fn cli_entry(checkout: &Path) -> Option<PathBuf> {
    entry_of(checkout, shipped_cli).map(|(entry, _)| entry)
}

fn mcp_entry_of(shipped: Option<PathBuf>, built: PathBuf, development: bool) -> Option<PathBuf> {
    shipped.or_else(|| (development && built.is_file()).then_some(built))
}

/// The design tool entry an agent's MCP client runs as `node <entry> design mcp`: the copy the app
/// ships, else in a development build this repository's build; `None` when neither exists.
#[tauri::command]
pub fn design_mcp_entry() -> Option<String> {
    mcp_entry_of(
        shipped_cli(),
        crate::studio_code::repo_root().join(CLI_ENTRY),
        cfg!(debug_assertions),
    )
    .map(|entry| entry.to_string_lossy().into_owned())
}

fn claude_plugin_of(shipped: Option<PathBuf>, repository: PathBuf, development: bool) -> Option<PathBuf> {
    [shipped, development.then_some(repository)]
        .into_iter()
        .flatten()
        .find(|dir| dir.join(CLAUDE_PLUGIN_MARKETPLACE).is_file())
}

/// The Claude plugin marketplace directory an agent installs `ethlete-studio` from: the copy the
/// app ships, else in a development build this repository's copy; `None` when neither exists.
#[tauri::command]
pub fn design_claude_plugin() -> Option<String> {
    claude_plugin_of(
        resource_dir().map(|dir| dir.join(SHIPPED_CLAUDE_PLUGIN)),
        crate::studio_code::repo_root()
            .join("apps/ethlete-studio")
            .join(SHIPPED_CLAUDE_PLUGIN),
        cfg!(debug_assertions),
    )
    .map(|dir| dir.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(unix)]
    use tokio::process::Command;

    fn fixture() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../libs/cli-core/fixtures/source-hash")
    }

    const CRASH_LOG_FIXTURE: &str = include_str!("fixtures/design-server-crash.log");

    #[test]
    fn a_crash_log_entry_of_the_exited_server_reads_as_its_crash() {
        let crash = crash_of(CRASH_LOG_FIXTURE, 3500017, 4482, "/c/crash.log").expect("a crash");

        assert_eq!(crash.time, "2026-11-14T17:29:26.442Z");
        assert_eq!(crash.pid, 3500017);
        assert_eq!(crash.port, 4482);
        assert_eq!(crash.path, "/c/crash.log");
        assert_eq!(crash.stack.first().map(String::as_str), Some("Error: write EPIPE"));
        assert_eq!(
            crash.stack.get(1).map(String::as_str),
            Some("    at afterWriteDispatched (node:internal/stream_base_commons:159:15)")
        );
        assert!(crash.stack.last().is_some_and(|line| !line.is_empty()));
    }

    #[test]
    fn a_crash_log_entry_of_another_server_is_ignored() {
        assert_eq!(crash_of(CRASH_LOG_FIXTURE, 3500018, 4482, "/c/crash.log"), None);
        assert_eq!(crash_of(CRASH_LOG_FIXTURE, 3500017, 4483, "/c/crash.log"), None);
    }

    #[test]
    fn the_newest_crash_log_entry_of_the_server_wins() {
        let newer = CRASH_LOG_FIXTURE
            .replace("2026-11-14T17:29:26.442Z", "2026-11-15T08:00:00.000Z")
            .replace("write EPIPE", "write EPIPE again");
        let log = format!("{CRASH_LOG_FIXTURE}{CRASH_SEPARATOR}{newer}");

        let crash = crash_of(&log, 3500017, 4482, "/c/crash.log").expect("a crash");

        assert_eq!(crash.time, "2026-11-15T08:00:00.000Z");
        assert_eq!(
            crash.stack.first().map(String::as_str),
            Some("Error: write EPIPE again")
        );
    }

    #[test]
    fn the_design_source_hash_matches_the_typescript_one() {
        let expected = std::fs::read_to_string(fixture().join("expected-design-hash.txt")).expect("an expected hash");

        assert_eq!(design_source_hash(&fixture().join("design")), expected.trim());
    }

    #[test]
    fn source_hash_paths_join_with_a_slash_whatever_the_platform_separator() {
        assert_eq!(posix_path("src\\a\\b.ts", '\\'), "src/a/b.ts");
        assert_eq!(posix_path("src/a/b.ts", '/'), "src/a/b.ts");
    }

    #[cfg(unix)]
    #[test]
    fn the_design_source_hash_skips_symlinks() {
        let root = std::env::temp_dir().join(format!("ethlete-studio-{}-b918", std::process::id()));
        let src = root.join("src");

        std::fs::create_dir_all(&src).expect("a directory");
        std::fs::write(src.join("a.ts"), "a").expect("a file");

        let before = design_source_hash(&root);

        std::os::unix::fs::symlink(src.join("a.ts"), src.join("link.ts")).expect("a link");
        std::os::unix::fs::symlink(&src, src.join("loop")).expect("a link");

        assert_eq!(design_source_hash(&root), before);

        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn a_cli_build_is_stale_when_its_recorded_hash_differs_from_the_sources() {
        let root = std::env::temp_dir().join(format!("ethlete-studio-{}-cli-build", std::process::id()));
        let info = root.join("build-info.json");
        let expected = std::fs::read_to_string(fixture().join("expected-design-hash.txt")).expect("an expected hash");

        std::fs::create_dir_all(&root).expect("a directory");

        let cli = fixture().join("design");

        assert!(!cli_build_is_stale(&cli, &info));

        std::fs::write(&info, format!(r#"{{"sourceHash":"{}"}}"#, expected.trim())).expect("a file");
        assert!(!cli_build_is_stale(&cli, &info));

        std::fs::write(&info, r#"{"sourceHash":"other"}"#).expect("a file");
        assert!(cli_build_is_stale(&cli, &info));

        std::fs::write(&info, "{}").expect("a file");
        assert!(cli_build_is_stale(&cli, &info));

        std::fs::remove_dir_all(&root).expect("cleaned up");
    }

    fn git_in(root: &Path, args: &[&str]) {
        let status = std::process::Command::new("git")
            .arg("-C")
            .arg(root)
            .args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .status()
            .expect("git runs");

        assert!(status.success(), "git {args:?}");
    }

    fn git_checkout_fixture(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("ethlete-studio-{}-{name}", std::process::id()));

        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("libs/studio/src")).expect("a directory");
        std::fs::create_dir_all(root.join("libs/cli-core/src")).expect("a directory");
        std::fs::write(root.join("libs/studio/src").join("a.ts"), "export const a = 1;").expect("a file");
        std::fs::write(root.join("libs/studio/package.json"), r#"{"version":"1.0.0"}"#).expect("a file");
        std::fs::write(root.join("libs/cli-core/src").join("c.ts"), "export const c = 1;").expect("a file");
        git_in(&root, &["init", "-q"]);
        git_in(&root, &["add", "."]);
        git_in(&root, &["commit", "-q", "-m", "init"]);

        root
    }

    #[test]
    fn the_head_hash_of_a_clean_checkout_is_the_hash_of_its_files() {
        let root = git_checkout_fixture("head-parity");
        let design = root.join("libs/studio");

        assert_eq!(design_source_hash_at_head(&design), design_source_hash(&design));

        std::fs::remove_dir_all(&root).expect("cleaned up");
    }

    #[test]
    fn a_cli_build_is_not_stale_for_an_uncommitted_edit_but_is_for_a_new_commit() {
        let root = git_checkout_fixture("head-stale");
        let design = root.join("libs/studio");
        let info = root.join("build-info.json");

        std::fs::write(&info, format!(r#"{{"sourceHash":"{}"}}"#, design_source_hash(&design))).expect("a file");
        assert!(!cli_build_is_stale(&design, &info));

        std::fs::write(design.join("src/a.ts"), "export const a = 2;").expect("a file");
        std::fs::write(design.join("src/new.ts"), "export {};").expect("a file");
        std::fs::write(root.join("libs/cli-core/src").join("c.ts"), "export const c = 2;").expect("a file");
        assert!(!cli_build_is_stale(&design, &info));

        git_in(&root, &["add", "."]);
        git_in(&root, &["commit", "-q", "-m", "change"]);
        assert!(cli_build_is_stale(&design, &info));

        std::fs::remove_dir_all(&root).expect("cleaned up");
    }

    #[test]
    fn a_cli_build_is_stale_after_an_edit_in_the_package_json_the_build_copies() {
        let root = std::env::temp_dir().join(format!("ethlete-studio-{}-cli-manifest", std::process::id()));
        let cli = root.join("cli");
        let info = root.join("build-info.json");

        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(cli.join("src")).expect("a directory");
        std::fs::write(cli.join("src/index.ts"), "export {};").expect("a file");
        std::fs::write(cli.join("package.json"), r#"{"version":"1.0.0"}"#).expect("a file");
        std::fs::write(&info, format!(r#"{{"sourceHash":"{}"}}"#, design_source_hash(&cli))).expect("a file");

        std::fs::write(cli.join("package.json"), r#"{"version":"2.0.0"}"#).expect("a file");

        assert!(cli_build_is_stale(&cli, &info));

        std::fs::remove_dir_all(&root).expect("cleaned up");
    }

    #[tokio::test]
    async fn a_checkout_nobody_started_reads_as_not_managed() {
        let servers = DesignServers::default();
        let read = state(&servers, "/nowhere", 65000, None).await.expect("a state");

        assert!(!read.managed);
        assert!(!read.listening);
        assert_eq!(read.port, 65000);
        assert_eq!(read.log, Some(Vec::new()));
    }

    #[tokio::test]
    async fn a_port_that_answers_on_the_ipv6_loopback_reads_as_listening() {
        let Ok(listener) = std::net::TcpListener::bind("[::1]:0") else {
            return;
        };

        assert!(listening(listener.local_addr().expect("an address").port()).await);
    }

    /// Below every default ephemeral range (Linux 32768, macOS and Windows 49152): a port in one can
    /// be held by any client socket, or its TIME_WAIT, and the fake design tool then fails to listen.
    const FIXED_PORTS: u16 = 25870;

    async fn assert_answered(servers: &DesignServers, checkout: &str, port: u16) {
        let read = state(servers, checkout, port, None).await.expect("a state");

        assert!(read.listening, "the design tool never answered: {:?}", read.log);
    }

    /// A checkout that builds a design tool which answers on one port, which is all Studio asks.
    fn fake_checkout(port: u16) -> String {
        let dir = std::env::temp_dir().join(format!("studio-design-server-{port}"));
        let entry = dir.join(CLI_ENTRY);

        std::fs::create_dir_all(entry.parent().expect("a parent")).expect("a temporary checkout");
        std::fs::write(
            &entry,
            format!("const {{ createServer }} = require('node:http');\nconst server = createServer((_, response) => response.end('ok')).listen({port});\nif (process.env.ETHLETE_DESIGN_EXIT_ON_STDIN_CLOSE === '1') process.stdin.on('end', () => server.close(() => process.exit(0))).resume();\n"),
        )
        .expect("a design tool");

        dir.to_string_lossy().into_owned()
    }

    async fn await_stopped(port: u16) {
        for _ in 0..20 {
            if !listening(port).await {
                return;
            }

            tokio::time::sleep(POLL).await;
        }
    }

    #[test]
    fn a_phase_is_set_by_begin_and_gone_when_the_guard_drops() {
        let servers = DesignServers::default();

        assert_eq!(servers.phase_of("a"), (None, 0));

        let guard = servers.begin("a");

        assert_eq!(servers.phase_of("a").0, Some(StartPhase::Starting));
        assert_eq!(servers.phase_of("b"), (None, 0));

        drop(guard);

        assert_eq!(servers.phase_of("a"), (None, 0));
    }

    #[test]
    fn a_marker_switches_the_phase_and_its_elapsed_time_grows() {
        let servers = DesignServers::default();
        let _guard = servers.begin("a");

        servers.set_phase("a", StartPhase::named("cli-build").expect("a known phase"));

        let (phase, first) = servers.phase_of("a");

        assert_eq!(phase, Some(StartPhase::CliBuild));

        std::thread::sleep(Duration::from_millis(20));

        assert!(servers.phase_of("a").1 > first);
        assert_eq!(StartPhase::named("unknown"), None);
    }

    #[test]
    fn a_phase_serializes_in_kebab_case() {
        let names: Vec<String> = [StartPhase::Starting, StartPhase::CliBuild, StartPhase::AppBuild]
            .iter()
            .map(|phase| serde_json::to_string(phase).expect("a name"))
            .collect();

        assert_eq!(names, ["\"starting\"", "\"cli-build\"", "\"app-build\""]);
    }

    #[tokio::test]
    async fn the_state_reports_the_phase_and_its_elapsed_time() {
        const PORT: u16 = FIXED_PORTS + 11;

        let checkout = fake_checkout(PORT);
        let servers = DesignServers::default();
        let idle = state(&servers, &checkout, PORT, None).await.expect("a state");

        assert_eq!((idle.phase, idle.phase_ms), (None, 0));

        let guard = servers.begin(&checkout);

        tokio::time::sleep(Duration::from_millis(20)).await;

        let busy = state(&servers, &checkout, PORT, None).await.expect("a state");

        assert_eq!(busy.phase, Some(StartPhase::Starting));
        assert!(busy.phase_ms >= 20);

        drop(guard);

        assert_eq!(
            state(&servers, &checkout, PORT, None).await.expect("a state").phase,
            None
        );
    }

    #[tokio::test]
    async fn a_restart_whose_build_fails_keeps_the_running_server() {
        const PORT: u16 = FIXED_PORTS + 10;

        let checkout = fake_checkout(PORT);
        let servers = DesignServers::default();

        spawn(&servers, &checkout, Vec::new()).expect("the design tool runs");
        await_listening(&servers, &checkout, PORT).await;
        assert_answered(&servers, &checkout, PORT).await;

        let failed = restart(&servers, &checkout, PORT, async {
            Err(StudioError::Rejected("the build failed".to_owned()))
        })
        .await;

        assert!(failed.is_err());
        assert!(listening(PORT).await);

        let taken = servers.table.lock().expect("the table").remove(&checkout);

        end(&mut taken.expect("the server").child).await;
        await_stopped(PORT).await;
        let _ = std::fs::remove_dir_all(&checkout);
    }

    #[tokio::test]
    async fn a_server_that_crashed_reads_as_exited_with_its_own_crash_log_entry() {
        const PORT: u16 = FIXED_PORTS + 6;

        let dir = std::env::temp_dir().join(format!("studio-design-server-{PORT}"));
        let entry = dir.join(CLI_ENTRY);
        let log = dir.join(CRASH_LOG);

        std::fs::create_dir_all(entry.parent().expect("a parent")).expect("a temporary checkout");
        std::fs::create_dir_all(log.parent().expect("a parent")).expect("a cache folder");
        std::fs::write(&log, CRASH_LOG_FIXTURE).expect("an older crash");
        std::fs::write(
            &entry,
            format!("require('node:fs').appendFileSync({log:?}, `\n---\n2026-11-16T09:00:00.000Z pid ${{process.pid}} port {PORT}: Error: boom\n    at serve`);\nprocess.exit(1);\n"),
        )
        .expect("a design tool");

        let checkout = dir.to_string_lossy().into_owned();
        let servers = DesignServers::default();

        spawn(&servers, &checkout, Vec::new()).expect("the design tool runs");
        await_listening(&servers, &checkout, PORT).await;

        let read = state(&servers, &checkout, PORT, None).await.expect("a state");
        let crash = read.crash.expect("a crash");

        assert!(read.exited);
        assert_eq!(crash.time, "2026-11-16T09:00:00.000Z");
        assert_eq!(crash.port, PORT);
        assert_eq!(crash.stack, ["Error: boom", "    at serve"]);
        assert_eq!(crash.path, log.to_string_lossy());

        let _ = std::fs::remove_dir_all(&checkout);
    }

    #[tokio::test]
    async fn a_server_that_dies_at_start_reads_as_exited_with_its_last_output() {
        const PORT: u16 = FIXED_PORTS + 5;

        let dir = std::env::temp_dir().join(format!("studio-design-server-{PORT}"));
        let entry = dir.join(CLI_ENTRY);

        std::fs::create_dir_all(entry.parent().expect("a parent")).expect("a temporary checkout");
        std::fs::write(
            &entry,
            "console.error(\"Error: EMFILE: too many open files, watch '/x'\");\nprocess.exit(1);\n",
        )
        .expect("a design tool");

        let checkout = dir.to_string_lossy().into_owned();
        let servers = DesignServers::default();

        spawn(&servers, &checkout, Vec::new()).expect("the design tool runs");
        await_listening(&servers, &checkout, PORT).await;

        let mut read = state(&servers, &checkout, PORT, None).await.expect("a state");

        for _ in 0..20 {
            if read.log.as_ref().is_some_and(|log| !log.is_empty()) {
                break;
            }

            tokio::time::sleep(POLL).await;
            read = state(&servers, &checkout, PORT, None).await.expect("a state");
        }

        assert!(read.exited);
        assert!(!read.managed);
        assert!(read.log.iter().flatten().any(|line| line.contains("EMFILE")));

        let _ = std::fs::remove_dir_all(&checkout);
    }

    #[tokio::test]
    async fn a_checkout_is_served_by_its_design_tool_and_the_stop_reaches_the_whole_group() {
        const PORT: u16 = FIXED_PORTS + 2;

        let checkout = fake_checkout(PORT);
        let servers = DesignServers::default();

        spawn(&servers, &checkout, Vec::new()).expect("the design tool runs");
        await_listening(&servers, &checkout, PORT).await;

        assert_answered(&servers, &checkout, PORT).await;
        assert!(state(&servers, &checkout, PORT, None).await.expect("a state").managed);

        let taken = servers.table.lock().expect("the table").remove(&checkout);

        end(&mut taken.expect("the server").child).await;
        await_stopped(PORT).await;

        assert!(!listening(PORT).await, "the server the design tool started is still up");
        assert!(!state(&servers, &checkout, PORT, None).await.expect("a state").managed);

        let _ = std::fs::remove_dir_all(&checkout);
    }

    #[tokio::test]
    async fn the_app_leaves_no_server_behind_when_it_exits() {
        const PORT: u16 = FIXED_PORTS + 3;

        let checkout = fake_checkout(PORT);
        let servers = DesignServers::default();

        spawn(&servers, &checkout, Vec::new()).expect("the design tool runs");
        await_listening(&servers, &checkout, PORT).await;

        assert_answered(&servers, &checkout, PORT).await;

        stop_every(&servers);
        await_stopped(PORT).await;

        assert!(!listening(PORT).await, "a server outlived the app");
        assert!(!state(&servers, &checkout, PORT, None).await.expect("a state").managed);

        let _ = std::fs::remove_dir_all(&checkout);
    }

    #[tokio::test]
    async fn a_server_stops_when_the_app_dies_without_stopping_it() {
        const PORT: u16 = FIXED_PORTS + 7;

        let checkout = fake_checkout(PORT);
        let servers = DesignServers::default();

        spawn(&servers, &checkout, Vec::new()).expect("the design tool runs");
        await_listening(&servers, &checkout, PORT).await;

        assert_answered(&servers, &checkout, PORT).await;

        servers
            .table
            .lock()
            .expect("the servers")
            .get_mut(&checkout)
            .expect("a server")
            ._stdin
            .take();
        await_stopped(PORT).await;

        assert!(!listening(PORT).await, "a server outlived its stdin");

        stop_every(&servers);
        let _ = std::fs::remove_dir_all(&checkout);
    }

    #[test]
    fn a_checkout_no_design_tool_can_be_found_for_is_refused() {
        let bare = std::env::temp_dir().join(format!("studio-design-server-bare-{}", std::process::id()));

        std::fs::create_dir_all(&bare).expect("a temporary checkout");

        let refused = spawn(&DesignServers::default(), &bare.to_string_lossy(), Vec::new());

        assert!(matches!(refused, Err(StudioError::Rejected(_))));

        let _ = std::fs::remove_dir_all(&bare);
    }

    #[cfg(unix)]
    #[test]
    fn the_pids_are_read_out_of_ss_output() {
        let text = "LISTEN 0 511 [::1]:4402 [::]:* users:((\"node\",pid=4242,fd=19),(\"node\",pid=4243,fd=20))\n";

        assert_eq!(parse_ss_pids(text), vec![4242, 4243]);
        assert!(parse_ss_pids("").is_empty());
    }

    const CAPTURED_STAMP: &str = r#"{"version":"3.0.0-next.28","build":"652c69c9dd2d","stamp":{"version":"3.0.0-next.28","build":"652c69c9dd2d"},"apiLevel":8,"builtAt":1794413247021,"projectRoot":"/home/tom/dev/ethlete-sdk","installed":{"stamp":{"version":"3.0.0-next.28","build":"efa41b631129"},"builtAt":1794413226278},"pid":901644,"owner":"terminal","cliRoot":"/home/tom/dev/ethlete-sdk/dist/libs/cli/src/lib/design"}"#;

    #[test]
    fn a_stamp_is_read_from_a_server_and_a_server_without_one_reads_as_none() {
        let serve = |body: &'static str, status: &'static str| {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("a listener");
            let port = listener.local_addr().expect("an address").port();

            std::thread::spawn(move || {
                if let Ok((mut stream, _)) = listener.accept() {
                    let mut buffer = [0u8; 512];
                    let _ = stream.read(&mut buffer);
                    let _ = write!(stream, "HTTP/1.1 {status}\r\nConnection: close\r\n\r\n{body}");
                }
            });

            port
        };

        let stamped = serve("{\"version\":\"1.0.0\",\"build\":\"abc\"}", "200 OK");
        let bare = serve("<html></html>", "200 OK");
        let missing = serve("{}", "404 Not Found");

        assert_eq!(
            served_stamp(stamped),
            Some(serde_json::json!({ "version": "1.0.0", "build": "abc" }))
        );
        assert_eq!(served_stamp(bare), None);
        assert_eq!(served_stamp(missing), None);
    }

    #[test]
    fn a_served_stamp_with_more_fields_than_the_own_stamp_is_not_stale() {
        let served: serde_json::Value = serde_json::from_str(CAPTURED_STAMP).expect("the captured stamp");
        let own = serde_json::json!({ "version": "3.0.0-next.28", "build": "652c69c9dd2d" });
        let older = serde_json::json!({ "version": "3.0.0-next.28", "build": "efa41b631129" });

        assert!(!stamps_differ(&own, &served));
        assert!(stamps_differ(&older, &served));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_server_somebody_else_started_is_ended_by_the_port_it_listens_on() {
        const PORT: u16 = FIXED_PORTS + 4;

        let checkout = fake_checkout(PORT);
        let entry = Path::new(&checkout).join(CLI_ENTRY);
        let mut foreign = Command::new("node")
            .arg(entry)
            .kill_on_drop(true)
            .spawn()
            .expect("a server");

        await_listening(&DesignServers::default(), &checkout, PORT).await;

        let read = state(&DesignServers::default(), &checkout, PORT, None)
            .await
            .expect("a state");

        assert!(read.listening && read.foreign && !read.managed);

        stop_port(PORT).await;
        await_stopped(PORT).await;

        assert!(!listening(PORT).await, "the foreign server is still up");

        let _ = foreign.wait().await;
        let _ = std::fs::remove_dir_all(&checkout);
    }

    #[tokio::test]
    async fn the_log_keeps_only_the_last_lines() {
        let printed: String = (0..LOG_LINES + 10).map(|line| format!("{line}\n")).collect();
        let log = Arc::new(Mutex::new(Log::default()));

        collect(std::io::Cursor::new(printed.into_bytes()), log.clone());

        for _ in 0..40 {
            if log.lock().expect("the log").lines.len() == LOG_LINES {
                break;
            }

            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        let held = log.lock().expect("the log");

        assert_eq!(held.lines.len(), LOG_LINES);
        assert_eq!(held.lines[0], "10");
    }

    #[tokio::test]
    async fn the_log_is_sent_only_when_it_changed_since_the_named_revision() {
        let checkout = fake_checkout(FIXED_PORTS + 8);
        let servers = DesignServers::default();

        spawn(&servers, &checkout, vec!["first".to_owned()]).expect("the design tool runs");

        let first = state(&servers, &checkout, FIXED_PORTS + 8, None)
            .await
            .expect("a state");

        assert_eq!(first.log, Some(vec!["first".to_owned()]));

        let again = state(&servers, &checkout, FIXED_PORTS + 8, Some(first.log_revision))
            .await
            .expect("a state");

        assert_eq!(again.log, None);
        assert_eq!(again.log_revision, first.log_revision);

        servers
            .table
            .lock()
            .expect("the table")
            .get(&checkout)
            .expect("a server")
            .log
            .lock()
            .expect("the log")
            .push("second".to_owned());

        let changed = state(&servers, &checkout, FIXED_PORTS + 8, Some(first.log_revision))
            .await
            .expect("a state");

        assert_eq!(changed.log, Some(vec!["first".to_owned(), "second".to_owned()]));
        assert_ne!(changed.log_revision, first.log_revision);

        stop_every(&servers);
        let _ = std::fs::remove_dir_all(&checkout);
    }

    async fn not_outdated() -> bool {
        false
    }

    #[tokio::test]
    async fn an_outdated_cli_build_names_itself_until_the_build_is_renewed() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("a listener");
        let port = listener.local_addr().expect("an address").port();
        let servers = DesignServers::default();
        let root = std::env::temp_dir().join(format!("ethlete-studio-{}-outdated-cli", std::process::id()));
        let cli = root.join("cli");
        let info = root.join("build-info.json");

        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(cli.join("src")).expect("a directory");
        std::fs::write(cli.join("src/index.ts"), "export {};").expect("a file");
        std::fs::write(&info, format!(r#"{{"sourceHash":"{}"}}"#, design_source_hash(&cli))).expect("a file");

        let judge = || {
            judged_with(
                &servers,
                "/checkout",
                port,
                None,
                || async { cli_build_is_stale(&cli, &info) },
                || async { Verdict::Current },
            )
        };

        let built = judge().await.expect("a state");

        assert!(!built.stale);
        assert_eq!(built.stale_reason, None);

        std::fs::write(cli.join("src/index.ts"), "export const changed = 1;").expect("a file");

        let changed = judge().await.expect("a state");

        assert!(changed.stale);
        assert_eq!(changed.stale_reason, Some(StaleReason::CliBuildOutdated));

        std::fs::write(&info, format!(r#"{{"sourceHash":"{}"}}"#, design_source_hash(&cli))).expect("a file");

        let rebuilt = judge().await.expect("a state");

        assert!(!rebuilt.stale);
        assert_eq!(rebuilt.stale_reason, None);

        std::fs::remove_dir_all(&root).expect("cleaned up");
        drop(listener);
    }

    #[test]
    fn the_stale_reason_reaches_the_frontend_by_name() {
        assert_eq!(
            serde_json::to_value(StaleReason::CliBuildOutdated).expect("json"),
            serde_json::json!("cli-build-outdated")
        );
    }

    #[tokio::test]
    async fn the_stale_verdict_is_judged_once_per_server_start() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("a listener");
        let port = listener.local_addr().expect("an address").port();
        let servers = DesignServers::default();
        let judged = std::sync::atomic::AtomicUsize::new(0);
        let judge = |verdict: Verdict| {
            judged.fetch_add(1, Ordering::SeqCst);
            async move { verdict }
        };

        let first = judged_with(&servers, "/checkout", port, None, not_outdated, || {
            judge(Verdict::Stale)
        })
        .await
        .expect("a state");
        let second = judged_with(&servers, "/checkout", port, None, not_outdated, || {
            judge(Verdict::Current)
        })
        .await
        .expect("a state");

        assert!(first.stale && second.stale);
        assert_eq!(judged.load(Ordering::SeqCst), 1);

        forget_verdict(&servers, "/checkout", port).expect("forgotten");

        let restarted = judged_with(&servers, "/checkout", port, None, not_outdated, || {
            judge(Verdict::Current)
        })
        .await
        .expect("a state");

        assert!(!restarted.stale);
        assert_eq!(judged.load(Ordering::SeqCst), 2);

        const STOPPED: u16 = FIXED_PORTS + 9;

        servers
            .verdicts
            .lock()
            .expect("the verdicts")
            .insert(("/checkout".to_owned(), STOPPED), true);

        let stopped = judged_with(&servers, "/checkout", STOPPED, None, not_outdated, || {
            judge(Verdict::Stale)
        })
        .await
        .expect("a state");

        assert!(!stopped.listening);
        assert_eq!(judged.load(Ordering::SeqCst), 2);
        assert!(!servers
            .verdicts
            .lock()
            .expect("the verdicts")
            .contains_key(&("/checkout".to_owned(), STOPPED)));
        drop(listener);
    }

    #[tokio::test]
    async fn a_server_that_answered_no_stamp_yet_is_judged_again() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("a listener");
        let port = listener.local_addr().expect("an address").port();
        let servers = DesignServers::default();

        let starting = judged_with(&servers, "/checkout", port, None, not_outdated, || async {
            Verdict::Unanswered
        })
        .await
        .expect("a state");
        let answered = judged_with(&servers, "/checkout", port, None, not_outdated, || async {
            Verdict::Current
        })
        .await
        .expect("a state");

        assert!(starting.stale);
        assert!(!answered.stale);
        drop(listener);
    }

    fn ground(name: &str) -> PathBuf {
        let ground = std::env::temp_dir().join(format!("ethlete-studio-cli-entry-{}-{name}", std::process::id()));

        let _ = std::fs::remove_dir_all(&ground);
        std::fs::create_dir_all(&ground).expect("a temporary ground");

        ground
    }

    #[test]
    fn a_checkout_without_the_cli_falls_back_to_the_copy_the_app_ships() {
        let shipped = ground("shipped").join("index.js");

        std::fs::write(&shipped, "").expect("a shipped entry point");

        assert_eq!(
            entry_of(&ground("bare"), || Some(shipped.clone())).map(|(entry, _)| entry),
            Some(shipped)
        );
    }

    #[test]
    fn without_a_shipped_copy_the_checkouts_own_cli_is_used() {
        let checkout = ground("own");
        let path = checkout.join(CLI_ENTRY);

        std::fs::create_dir_all(path.parent().expect("a parent")).expect("a directory");
        std::fs::write(&path, "").expect("an entry point");

        assert_eq!(entry_of(&checkout, || None).map(|(entry, _)| entry), Some(path));
    }

    #[test]
    fn an_installed_forwarder_is_never_the_design_tool() {
        let checkout = ground("forwarder");
        let forwarder = checkout.join("node_modules/@ethlete/cli/src/index.js");

        std::fs::create_dir_all(forwarder.parent().expect("a parent")).expect("a directory");
        std::fs::write(&forwarder, "").expect("a forwarder");

        assert_eq!(entry_of(&checkout, || None), None);
    }

    #[test]
    fn the_mcp_entry_is_the_bundled_copy_when_the_app_ships_one() {
        let root = ground("mcp-bundled");
        let bundled = root.join(SHIPPED_CLI);
        let built = root.join(CLI_ENTRY);
        for file in [&bundled, &built] {
            std::fs::create_dir_all(file.parent().expect("a parent")).expect("a directory");
            std::fs::write(file, "").expect("an entry point");
        }

        assert_eq!(
            mcp_entry_of(Some(bundled.clone()), built.clone(), true),
            Some(bundled.clone())
        );
        assert_eq!(mcp_entry_of(Some(bundled.clone()), built, false), Some(bundled));
    }

    #[test]
    fn the_mcp_entry_of_a_development_build_without_a_shipped_copy_is_the_repository_build() {
        let root = ground("mcp-dev");
        let built = root.join(CLI_ENTRY);

        assert_eq!(mcp_entry_of(None, built.clone(), true), None);

        std::fs::create_dir_all(built.parent().expect("a parent")).expect("a directory");
        std::fs::write(&built, "").expect("an entry point");

        assert_eq!(mcp_entry_of(None, built.clone(), true), Some(built.clone()));
        assert_eq!(mcp_entry_of(None, built, false), None);
    }

    #[test]
    fn the_shipped_copy_wins_over_the_checkouts_build() {
        let checkout = ground("built");
        let own = checkout.join(CLI_ENTRY);
        std::fs::create_dir_all(own.parent().expect("a parent")).expect("a directory");
        std::fs::write(&own, "").expect("an entry point");
        let root = ground("built-shipped");
        let shipped = root.join("src/bin.js");
        std::fs::create_dir_all(shipped.parent().expect("a parent")).expect("a directory");
        std::fs::write(&shipped, "").expect("a shipped entry point");
        std::fs::write(root.join("package.json"), r#"{"version":"3.0.0-next.44"}"#).expect("a manifest");

        let (entry, reason) = entry_of(&checkout, || Some(shipped.clone())).expect("an entry");

        assert_eq!(entry, shipped);
        assert!(reason.is_some_and(|reason| reason.contains("3.0.0-next.44")));
    }

    #[test]
    fn the_shipped_copy_is_where_the_tauri_config_puts_it() {
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).expect("the tauri config parses");

        assert_eq!(
            config.get("productName").and_then(Value::as_str),
            Some(PRODUCT_NAME),
            "PRODUCT_NAME no longer matches productName, so the resource directory is resolved wrongly"
        );

        let shipped_under = SHIPPED_CLI.split('/').next().expect("a first segment");
        let resources = config
            .pointer("/bundle/resources")
            .and_then(Value::as_object)
            .expect("the bundle ships resources");

        assert!(
            resources.values().any(|target| target.as_str() == Some(shipped_under)),
            "no resource is bundled as {shipped_under}, so SHIPPED_CLI points at nothing"
        );
    }

    #[test]
    fn the_shipped_claude_plugin_is_where_the_tauri_config_puts_it() {
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).expect("the tauri config parses");
        let resources = config
            .pointer("/bundle/resources")
            .and_then(Value::as_object)
            .expect("the bundle ships resources");

        assert_eq!(
            resources.get("../claude-plugin").and_then(Value::as_str),
            Some(SHIPPED_CLAUDE_PLUGIN),
            "the claude-plugin folder is not bundled as {SHIPPED_CLAUDE_PLUGIN}, so the dialog names no plugin"
        );
        assert!(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../claude-plugin")
                .join(CLAUDE_PLUGIN_MARKETPLACE)
                .is_file(),
            "the bundled claude-plugin folder has no {CLAUDE_PLUGIN_MARKETPLACE}"
        );
    }

    #[test]
    fn the_claude_plugin_is_the_shipped_copy_else_the_repository_copy_in_development() {
        let root = ground("claude-plugin");
        let shipped = root.join("shipped");
        let repository = root.join("repository");

        assert_eq!(claude_plugin_of(Some(shipped.clone()), repository.clone(), true), None);

        for dir in [&shipped, &repository] {
            let marketplace = dir.join(CLAUDE_PLUGIN_MARKETPLACE);
            std::fs::create_dir_all(marketplace.parent().expect("a parent")).expect("a directory");
            std::fs::write(marketplace, "{}").expect("a marketplace");
        }

        assert_eq!(
            claude_plugin_of(Some(shipped.clone()), repository.clone(), true),
            Some(shipped.clone())
        );
        assert_eq!(
            claude_plugin_of(None, repository.clone(), true),
            Some(repository.clone())
        );
        assert_eq!(claude_plugin_of(None, repository, false), None);
    }

    #[test]
    fn the_shipped_copy_names_the_entry_the_runtime_build_writes() {
        let script = include_str!("../../../../tools/scripts/design-cli-runtime.mjs");
        let entry = SHIPPED_CLI.split_once('/').expect("a resource folder").1;

        assert!(
            script.contains(&format!("RUNTIME_ENTRY = '{entry}'")),
            "design-cli-runtime.mjs writes no {entry}, so SHIPPED_CLI points at nothing"
        );
    }

    #[test]
    fn a_development_build_judges_the_runtime_once_one_is_built() {
        let root = ground("built-info");

        assert_eq!(built_cli_info(&root), root.join(BUILD_INFO));

        let shipped = root.join(SHIPPED_BUILD_INFO);
        std::fs::create_dir_all(shipped.parent().expect("a parent")).expect("a directory");
        std::fs::write(&shipped, "{}").expect("a build-info");

        assert_eq!(built_cli_info(&root), shipped);
    }
}
