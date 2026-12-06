//! `uxnan-cli mcp` — the catalog as an MCP server over stdio, for an agent
//! that was not launched by Uxnan.
//!
//! The app's own MCP route lives on an ephemeral port behind a token minted on
//! every start, so a config that names them stops working the next time the
//! app starts. This server is what such an agent is configured with instead,
//! once (`claude mcp add uxnan -- uxnan-cli mcp`): it holds no token and no
//! port. Every tool call finds the running app afresh — from the terminal's
//! environment inside a Uxnan terminal, from the discovery file anywhere else,
//! exactly as every other `uxnan-cli` command does — and goes over the RPC
//! route with that caller's token, so the scope is what it always was: a
//! process Uxnan launched reaches its own project, the person's shell every
//! project. A restart of the app between two calls is invisible to the agent;
//! a call while the app is closed is an in-band tool error that says so.
//!
//! What a message means is decided by `uxnan_control_protocol::mcp` — the same
//! code the app's `/mcp` route answers with — so `initialize`, `tools/list` and
//! the errors are identical on both transports, and they work even while the
//! app is closed (the catalog is compiled into both).
//!
//! The wire is MCP's stdio transport: one JSON-RPC message (or batch) per line
//! on stdin, one per line on stdout, nothing else on stdout. Tool calls run on
//! their own threads, so a call that waits (`inbox_check` with `wait`) never
//! holds up a `ping`.

use std::io::{BufRead, Write};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::Value;
use uxnan_control_client as client;
use uxnan_control_protocol::catalog::Entry;
use uxnan_control_protocol::mcp::{self as proto, Audience, Incoming};
use uxnan_control_protocol::rpc::ErrorCode;

/// The longest one tool call may take. The app bounds every wait it offers
/// at 15 s and a page load at the same; this only stops a hung socket.
const CALL_TIMEOUT: Duration = Duration::from_secs(120);

/// Carry one tool call out: what the agent gets back as the call's outcome.
pub type Caller = dyn Fn(&Entry, &Value) -> Result<Value, String> + Send + Sync;

/// The real caller: find the app, call it, and — when the token was refused
/// because the app restarted between the lookup and the call — find it again
/// once.
pub fn call_app(entry: &Entry, arguments: &Value) -> Result<Value, String> {
    let attempt = || {
        let endpoint = client::discover()?;
        client::call(&endpoint, entry.method, arguments.clone(), CALL_TIMEOUT)
    };
    match attempt() {
        Err(e) if e.code == ErrorCode::ScopeDenied && e.message.contains("restarted") => {
            attempt().map_err(|e| e.message)
        }
        other => other.map_err(|e| e.message),
    }
}

/// Who this server speaks for: inside a terminal Uxnan launched, that
/// terminal's agent; anywhere else, an agent outside Uxnan.
pub fn audience() -> Audience {
    if client::inside_uxnan() {
        Audience::Launched
    } else {
        Audience::Outside
    }
}

/// Serve until `input` ends. Every response is one line on `output`.
pub fn serve<R: BufRead, W: Write + Send + 'static>(
    input: R,
    output: W,
    audience: Audience,
    caller: Arc<Caller>,
) {
    let out = Arc::new(Mutex::new(output));
    let mut workers = Vec::new();
    for line in input.lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let message: Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => {
                write_line(
                    &out,
                    &proto::err_response(Value::Null, -32700, "parse error"),
                );
                continue;
            }
        };
        if let Some(batch) = message.as_array() {
            // A batch is answered as one array, so its calls are made in turn.
            let replies: Vec<Value> = batch
                .iter()
                .filter_map(|m| answer(m, audience, &caller))
                .collect();
            if !replies.is_empty() {
                write_line(&out, &Value::Array(replies));
            }
            continue;
        }
        match proto::route(&message, audience, env!("CARGO_PKG_VERSION")) {
            Incoming::Notification => {}
            Incoming::Reply(reply) => write_line(&out, &reply),
            Incoming::Call {
                id,
                entry,
                arguments,
            } => {
                let out = out.clone();
                let caller = caller.clone();
                workers.push(std::thread::spawn(move || {
                    let outcome = caller(&entry, &arguments);
                    write_line(&out, &proto::ok_response(id, proto::tool_result(outcome)));
                }));
            }
        }
    }
    // The client closed stdin: let the calls in flight answer, then stop.
    for worker in workers {
        let _ = worker.join();
    }
}

/// Answer one message of a batch on this thread.
fn answer(message: &Value, audience: Audience, caller: &Arc<Caller>) -> Option<Value> {
    match proto::route(message, audience, env!("CARGO_PKG_VERSION")) {
        Incoming::Notification => None,
        Incoming::Reply(reply) => Some(reply),
        Incoming::Call {
            id,
            entry,
            arguments,
        } => Some(proto::ok_response(
            id,
            proto::tool_result(caller(&entry, &arguments)),
        )),
    }
}

/// One message, one line, flushed — stdout carries nothing else.
fn write_line<W: Write>(out: &Mutex<W>, value: &Value) {
    let Ok(text) = serde_json::to_string(value) else {
        return;
    };
    if let Ok(mut w) = out.lock() {
        let _ = writeln!(w, "{text}");
        let _ = w.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// A writer the test can read back after the server is done.
    #[derive(Clone, Default)]
    struct Sink(Arc<Mutex<Vec<u8>>>);
    impl Write for Sink {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(buf);
            Ok(buf.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    fn run(lines: &[Value], caller: Arc<Caller>) -> Vec<Value> {
        let input = lines
            .iter()
            .map(|l| l.to_string())
            .collect::<Vec<_>>()
            .join("\n");
        let sink = Sink::default();
        serve(
            std::io::Cursor::new(input.into_bytes()),
            sink.clone(),
            Audience::Outside,
            caller,
        );
        let text = String::from_utf8(sink.0.lock().unwrap().clone()).unwrap();
        text.lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect()
    }

    #[test]
    fn the_handshake_is_answered_without_the_app_and_calls_go_to_the_caller() {
        let caller: Arc<Caller> = Arc::new(|entry: &Entry, args: &Value| {
            Ok(json!({ "method": entry.method, "args": args }))
        });
        let out = run(
            &[
                json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {} }),
                json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
                json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }),
                json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call",
                        "params": { "name": "worktree_list", "arguments": { "project": "name:x" } } }),
            ],
            caller,
        );
        // The notification gets no line; the rest one each.
        assert_eq!(out.len(), 3);
        let by_id = |id: i64| out.iter().find(|m| m["id"] == id).unwrap().clone();
        assert!(by_id(1)["result"]["instructions"]
            .as_str()
            .unwrap()
            .contains("from outside"));
        assert!(by_id(2)["result"]["tools"].as_array().unwrap().len() > 10);
        let call = by_id(3);
        assert_eq!(call["result"]["isError"], false);
        let text: Value =
            serde_json::from_str(call["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
        assert_eq!(text["method"], "worktree/list");
        assert_eq!(text["args"]["project"], "name:x");
    }

    #[test]
    fn a_failed_call_is_in_band_and_garbage_is_a_parse_error() {
        let caller: Arc<Caller> =
            Arc::new(|_: &Entry, _: &Value| Err("Uxnan Desktop is not running".to_string()));
        let input = "not json\n\n{\"jsonrpc\":\"2.0\",\"id\":9,\"method\":\"tools/call\",\"params\":{\"name\":\"uxnan_status\"}}\n";
        let sink = Sink::default();
        serve(
            std::io::Cursor::new(input.as_bytes().to_vec()),
            sink.clone(),
            Audience::Outside,
            caller,
        );
        let text = String::from_utf8(sink.0.lock().unwrap().clone()).unwrap();
        let lines: Vec<Value> = text
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0]["error"]["code"], -32700);
        assert_eq!(lines[1]["id"], 9);
        assert_eq!(lines[1]["result"]["isError"], true);
        assert_eq!(
            lines[1]["result"]["content"][0]["text"],
            "Uxnan Desktop is not running"
        );
    }

    #[test]
    fn a_batch_is_answered_as_one_array() {
        let caller: Arc<Caller> = Arc::new(|_: &Entry, _: &Value| Ok(json!({ "ok": true })));
        let out = run(
            &[json!([
                { "jsonrpc": "2.0", "id": 1, "method": "ping" },
                { "jsonrpc": "2.0", "method": "notifications/initialized" },
                { "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": "uxnan_status" } }
            ])],
            caller,
        );
        assert_eq!(out.len(), 1);
        let batch = out[0].as_array().unwrap();
        assert_eq!(batch.len(), 2);
        assert_eq!(batch[1]["result"]["isError"], false);
    }
}
