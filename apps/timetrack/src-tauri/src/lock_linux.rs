//! The desktop's own lock, as logind reports it.
//!
//! It is the trigger the idle timer cannot be: idleness is only seen while the window source is
//! running, and a user who locks the screen and walks off has said exactly what they mean.

use crate::lock;
use futures_util::StreamExt;
use tauri::{AppHandle, Runtime};
use zbus::{Connection, MatchRule, MessageStream, OwnedObjectPath};

const LOGIND: &str = "org.freedesktop.login1";
const MANAGER_PATH: &str = "/org/freedesktop/login1";
const MANAGER: &str = "org.freedesktop.login1.Manager";
const SESSION: &str = "org.freedesktop.login1.Session";

/// What logind said about this machine's session.
#[derive(Debug, PartialEq)]
enum Said {
    Locked,
    Unlocked,
}

fn said(member: &str) -> Option<Said> {
    match member {
        "Lock" => Some(Said::Locked),
        "Unlock" => Some(Said::Unlocked),
        _ => None,
    }
}

/// The session whose lock is this user's, tried three ways.
///
/// `GetSessionByPID` is the obvious one and the least reliable: it answers from the caller's cgroup, and
/// an app started from a terminal, a service or a development server sits outside the graphical
/// session's — on this machine it fails outright. So `XDG_SESSION_ID` is tried first, and the user's own
/// `Display` session last, which is the seat they are actually sitting at.
async fn session_path(connection: &Connection) -> zbus::Result<OwnedObjectPath> {
    if let Ok(id) = std::env::var("XDG_SESSION_ID") {
        if let Ok(path) = by_id(connection, &id).await {
            return Ok(path);
        }
    }

    if let Ok(path) = by_pid(connection).await {
        return Ok(path);
    }

    display_session(connection).await
}

async fn by_id(connection: &Connection, id: &str) -> zbus::Result<OwnedObjectPath> {
    connection
        .call_method(Some(LOGIND), MANAGER_PATH, Some(MANAGER), "GetSession", &(id))
        .await?
        .body()
        .deserialize()
}

async fn by_pid(connection: &Connection) -> zbus::Result<OwnedObjectPath> {
    connection
        .call_method(
            Some(LOGIND),
            MANAGER_PATH,
            Some(MANAGER),
            "GetSessionByPID",
            &(std::process::id()),
        )
        .await?
        .body()
        .deserialize()
}

async fn display_session(connection: &Connection) -> zbus::Result<OwnedObjectPath> {
    let user: OwnedObjectPath = connection
        .call_method(
            Some(LOGIND),
            MANAGER_PATH,
            Some(MANAGER),
            "GetUser",
            &(unsafe { libc::getuid() }),
        )
        .await?
        .body()
        .deserialize()?;
    let display: (String, OwnedObjectPath) = connection
        .call_method(
            Some(LOGIND),
            user.as_ref(),
            Some("org.freedesktop.DBus.Properties"),
            "Get",
            &("org.freedesktop.login1.User", "Display"),
        )
        .await?
        .body()
        .deserialize::<zbus::Variant>()?
        .downcast()?;

    Ok(display.1)
}

async fn session_signals(connection: &Connection, path: &OwnedObjectPath) -> zbus::Result<MessageStream> {
    let rule = MatchRule::builder()
        .msg_type(zbus::message::Type::Signal)
        .sender(LOGIND)
        .path(path.as_ref())
        .interface(SESSION)
        .build()?;

    MessageStream::for_match_rule(rule, connection, None).await
}

async fn follow(mut signals: MessageStream, mut report: impl FnMut(Said)) {
    while let Some(message) = signals.next().await {
        let Ok(message) = message else { continue };

        if let Some(said) = message.header().member().and_then(|member| said(member)) {
            report(said);
        }
    }
}

async fn listen<R: Runtime>(app: &AppHandle<R>) -> zbus::Result<()> {
    let connection = Connection::system().await?;
    let path = session_path(&connection).await?;
    let signals = session_signals(&connection, &path).await?;

    follow(signals, |said| match said {
        // The desktop unlocking is not our unlock: ours takes the account password, and following
        // the session's would make this the weaker of the two gates. It only restarts the idle wait.
        Said::Unlocked => {
            if let Some(state) = tauri::Manager::try_state::<lock::WindowLock>(app) {
                state.came_back();
            }
        }
        Said::Locked => lock::lock(app),
    })
    .await;

    Ok(())
}

/// Watches the session on its own thread, and gives up quietly where there is no logind to watch.
///
/// A desktop with no session manager is not a broken one — it simply never reports a lock, and the idle
/// timer is then the only trigger.
pub fn start<R: Runtime>(app: AppHandle<R>) {
    std::thread::spawn(move || match zbus::block_on(listen(&app)) {
        Ok(()) => eprintln!("timetrack: the session lock is no longer being watched: the system bus connection ended"),
        Err(error) => eprintln!("timetrack: the session lock is not being watched: {error}"),
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::os::unix::net::UnixStream;
    use zbus::Message;

    const SESSION_PATH: &str = "/org/freedesktop/login1/session/_32";

    fn signal(interface: &str, member: &str) -> Vec<u8> {
        Message::signal(SESSION_PATH, interface, member)
            .build(&())
            .unwrap()
            .data()
            .to_vec()
    }

    fn with_unknown_header_field(mut message: Vec<u8>) -> Vec<u8> {
        let fields_start = 16;
        let fields_len = u32::from_le_bytes(message[12..fields_start].try_into().unwrap()) as usize;

        message.resize((fields_start + fields_len).next_multiple_of(8), 0);
        message.extend([200, 1, b'y', 0, 7]);
        let fields_len = (message.len() - fields_start) as u32;
        message[12..fields_start].copy_from_slice(&fields_len.to_le_bytes());
        message.resize(message.len().next_multiple_of(8), 0);

        message
    }

    fn accept_login(bus: &mut UnixStream) {
        bus.write_all(b"OK 0123456789abcdef0123456789abcdef\r\nAGREE_UNIX_FD\r\n")
            .unwrap();

        let mut received = Vec::new();
        while !received.ends_with(b"BEGIN\r\n") {
            let mut byte = [0];
            bus.read_exact(&mut byte).unwrap();
            received.push(byte[0]);
        }
    }

    #[test]
    fn still_reports_a_lock_after_a_signal_with_an_unknown_header_field() {
        let (ours, mut bus) = UnixStream::pair().unwrap();
        let login = std::thread::spawn(move || {
            accept_login(&mut bus);
            bus
        });
        let mut reported = Vec::new();

        zbus::block_on(async {
            let connection = zbus::connection::Builder::unix_stream(ours)
                .p2p()
                .build()
                .await
                .unwrap();
            let path = OwnedObjectPath::try_from(SESSION_PATH).unwrap();
            let signals = session_signals(&connection, &path).await.unwrap();
            let mut bus = login.join().unwrap();

            bus.write_all(&with_unknown_header_field(signal("org.example.Other", "Odd")))
                .unwrap();
            bus.write_all(&signal(SESSION, "Lock")).unwrap();
            drop(bus);

            follow(signals, |said| reported.push(said)).await;
        });

        assert_eq!(reported, [Said::Locked]);
    }

    #[test]
    fn reads_the_two_signals_a_session_lock_sends() {
        assert!(matches!(said("Lock"), Some(Said::Locked)));
        assert!(matches!(said("Unlock"), Some(Said::Unlocked)));
    }

    #[test]
    fn ignores_every_other_thing_a_session_announces() {
        for member in ["PropertiesChanged", "Terminate", "SetIdleHint", "Lockdown"] {
            assert!(said(member).is_none());
        }
    }
}
