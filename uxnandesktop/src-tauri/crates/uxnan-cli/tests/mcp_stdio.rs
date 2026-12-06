//! `uxnan-cli mcp` as an agent runtime meets it: the real binary on stdio,
//! against stand-in apps found through a real discovery file — which the test
//! rewrites between calls, the way an app restart does. The one-time config
//! has to survive that: the second call must reach the second app, with the
//! second token, and a call while no app runs must say so in-band.
//!
//! Unix only: the stand-in discovery file names this test process as the app,
//! and the client checks that process the way it does on Unix.
#![cfg(unix)]

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde_json::{json, Value};

/// A stand-in app: answers one RPC request with `status`-like JSON naming
/// itself, and hands the raw request back to the test.
fn stand_in(name: &'static str) -> (String, mpsc::Receiver<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        for sock in listener.incoming() {
            let Ok(mut sock) = sock else { break };
            let mut raw = Vec::new();
            let mut buf = [0u8; 4096];
            loop {
                let n = sock.read(&mut buf).unwrap_or(0);
                if n == 0 {
                    break;
                }
                raw.extend_from_slice(&buf[..n]);
                if let Some(split) = raw.windows(4).position(|w| w == b"\r\n\r\n") {
                    let head = String::from_utf8_lossy(&raw[..split]).to_string();
                    let len: usize = head
                        .lines()
                        .find_map(|l| l.strip_prefix("Content-Length: "))
                        .and_then(|v| v.trim().parse().ok())
                        .unwrap_or(0);
                    if raw.len() >= split + 4 + len {
                        break;
                    }
                }
            }
            let body = json!({ "jsonrpc": "2.0", "id": 1, "result": { "app": name } }).to_string();
            let reply = format!(
                "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = sock.write_all(reply.as_bytes());
            let _ = tx.send(String::from_utf8_lossy(&raw).to_string());
        }
    });
    (origin, rx)
}

/// The test process itself stands in for the app's process: alive, with a
/// real start time, so the client's liveness check passes.
fn write_discovery(dir: &Path, endpoint: &str, token: &str) {
    let pid = std::process::id();
    let mut system = sysinfo::System::new();
    let spid = sysinfo::Pid::from_u32(pid);
    system.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::Some(&[spid]),
        true,
        sysinfo::ProcessRefreshKind::nothing(),
    );
    let start = system.process(spid).unwrap().start_time();
    let file = dir.join("control.json");
    std::fs::write(
        &file,
        json!({
            "protocolVersion": 1, "appVersion": "test", "pid": pid, "processStart": start,
            "endpoint": endpoint, "token": token
        })
        .to_string(),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
}

#[cfg(unix)]
#[test]
fn one_config_survives_an_app_restart() {
    let dir = std::env::temp_dir().join(format!("uxnan-cli-mcp-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let (first, first_requests) = stand_in("first");
    let (second, second_requests) = stand_in("second");
    write_discovery(&dir, &first, "token-one");

    let mut child = Command::new(env!("CARGO_BIN_EXE_uxnan-cli"))
        .arg("mcp")
        .env("UXNAN_DATA_DIR", &dir)
        .env_remove("UXNAN_HOOK_URL")
        .env_remove("UXNAN_HOOK_TOKEN")
        .env_remove("UXNAN_AGENT_ID")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let mut ask = |message: Value| -> Value {
        writeln!(stdin, "{message}").unwrap();
        stdin.flush().unwrap();
        let mut line = String::new();
        stdout.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    };
    let call = |id: i64| json!({ "jsonrpc": "2.0", "id": id, "method": "tools/call", "params": { "name": "uxnan_status", "arguments": {} } });

    let init = ask(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                           "params": { "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": "t", "version": "1" } } }));
    assert_eq!(init["result"]["serverInfo"]["title"], "Uxnan Desktop");
    let tools = ask(json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }));
    assert!(tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .any(|t| t["name"] == "uxnan_status"));

    // The first app answers, with its own token.
    let r = ask(call(3));
    assert_eq!(r["result"]["isError"], false, "{r}");
    assert!(r["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("first"));
    let request = first_requests.recv_timeout(Duration::from_secs(5)).unwrap();
    assert!(request.starts_with("POST /control/v1/rpc "));
    assert!(request.contains("Authorization: Bearer token-one\r\n"));
    assert!(request.contains(r#""method":"status""#));

    // The app restarts: a new port, a new token. Same config, same process.
    write_discovery(&dir, &second, "token-two");
    let r = ask(call(4));
    assert!(r["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("second"));
    let request = second_requests
        .recv_timeout(Duration::from_secs(5))
        .unwrap();
    assert!(request.contains("Authorization: Bearer token-two\r\n"));

    // The app is closed: the agent reads why, and the server keeps running.
    std::fs::remove_file(dir.join("control.json")).unwrap();
    let r = ask(call(5));
    assert_eq!(r["result"]["isError"], true);
    assert!(r["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("not running"));
    let r = ask(json!({ "jsonrpc": "2.0", "id": 6, "method": "ping" }));
    assert_eq!(r["id"], 6);

    drop(stdin);
    assert!(child.wait().unwrap().success());
    let _ = std::fs::remove_dir_all(&dir);
}
