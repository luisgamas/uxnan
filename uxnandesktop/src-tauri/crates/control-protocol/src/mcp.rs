//! The MCP face of the catalog — one implementation for both places an agent
//! reaches it through MCP: the app's own `/mcp` route (an agent the app
//! launched, or one the bridge runs for a chat) and `uxnan-cli mcp`, the stdio
//! server an agent started anywhere else is configured with once.
//!
//! Everything about a message that is not carrying out a tool call is decided
//! here: the `initialize` answer (with the paragraph that tells the agent what
//! the tools are for), `ping`, `tools/list` (the catalog, in MCP's shape), and
//! the errors for anything else. A `tools/call` is handed back to the caller as
//! [`Incoming::Call`] with its catalog entry already looked up; the app runs it
//! through its dispatcher, `uxnan-cli` through the RPC route, and both wrap the
//! outcome with [`tool_result`]. So the two transports cannot answer
//! differently: they are the same function with a different way to call.
//!
//! A failed tool call is reported **in-band** (`isError: true` with the reason
//! as text), the way MCP wants tool failures surfaced, so the agent reads why.

use serde_json::{json, Value};

use crate::catalog::{self, Entry};

/// The MCP protocol revision answered when a client does not name one. A
/// client that does gets its own version echoed back.
pub const DEFAULT_PROTOCOL_VERSION: &str = "2025-06-18";

/// The server's name as agents see it. Kept from the browser-only days, so the
/// per-launch configs the app writes keep working unchanged.
pub const SERVER_NAME: &str = "uxnan-browser";

/// Who is on the other end, which decides what the agent is told at
/// `initialize`. The tools are the same; what `current` means is not.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Audience {
    /// An agent in a terminal Uxnan launched (its per-launch token), or one the
    /// Uxnan bridge runs for a chat: `current` names its own terminal or folder.
    Launched,
    /// An agent started anywhere else, through `uxnan-cli mcp` with the control
    /// token: it runs in no Uxnan terminal.
    Outside,
}

/// What a launched agent is told: the one paragraph that makes the tools make
/// sense together.
const LAUNCHED: &str = "You are running inside Uxnan Desktop, which offers you tools to read and operate it. Call `uxnan_status` first to learn what is enabled. Use `worktree_*`, `terminal_*` and `agent_*` to see the projects, terminals and agents Uxnan holds (`current` names your own terminal and worktree); `file_open` / `file_diff` to show the person a file or a change; `browser_*` to preview and test web apps and dev servers you build in your workspace's own browser page (`browser_open` it, `browser_snapshot` to read it and get element refs, `browser_click` / `browser_type` / `browser_press` to use it, `browser_screenshot` to see it, `browser_console` for its errors, `browser_reload` after code changes); `source_show`, `change_checks` and `change_threads` to read your branch's change request, its CI and its unresolved review threads. If you are a step of a Uxnan orchestration run, report your final output with `orchestration_report_result` (agentId = your UXNAN_AGENT_ID) so the run captures it for the next step. If you coordinate a run (`run_create`), do not loop on `inbox_check`: after starting workers, end your turn — when a worker reports, asks a question, fails or gets stuck, Uxnan sends you one short note (typed at your prompt once you are idle, or as a new chat message), and you read the inbox then.";

/// What an agent outside Uxnan is told.
const OUTSIDE: &str = "You reach Uxnan Desktop — the person's development environment, holding their projects, worktrees, terminals and agents — from outside it. Call `uxnan_status` first to learn what is enabled. You run in no Uxnan terminal, so the selector `current` names nothing: list first (`project_list`, `worktree_list`, `terminal_list`, `chat_list`) and name things as `id:<id>`, `path:<folder>`, `branch:<name>` or `name:<project>`. `file_open` / `file_diff` show the person a file or a change; `source_show`, `change_checks` and `change_threads` read a worktree's change request, its CI and its review threads; `worktree_create`, `terminal_create`, `chat_start` and `worker_start` give a subtask its own space. You are not woken by a run's inbox: when you coordinate a run, read it with `inbox_check` and `wait: true`.";

/// The `instructions` for `audience`.
pub fn instructions(audience: Audience) -> &'static str {
    match audience {
        Audience::Launched => LAUNCHED,
        Audience::Outside => OUTSIDE,
    }
}

/// The tool list advertised on `tools/list`: the catalog, in MCP's shape — a
/// tool's name is the entry's `tool`, its description the entry's `summary`,
/// its input schema the entry's `params`, its output schema the entry's
/// `result`. Nothing is defined twice.
pub fn tool_catalog() -> Value {
    Value::Array(
        catalog::catalog()
            .into_iter()
            .map(|e| {
                json!({
                    "name": e.tool,
                    "description": e.summary,
                    "inputSchema": e.params,
                    "outputSchema": e.result,
                })
            })
            .collect(),
    )
}

/// A JSON-RPC success.
pub fn ok_response(id: Value, result: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "result": result })
}

/// A JSON-RPC error.
pub fn err_response(id: Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

/// A tool result carrying one text block.
pub fn text_result(text: String, is_error: bool) -> Value {
    json!({
        "content": [ { "type": "text", "text": text } ],
        "isError": is_error
    })
}

/// Wrap what a tool call came to. A successful result carrying an `image`
/// object (`{ mimeType, data, … }`, e.g. `browser/screenshot`) becomes an MCP
/// image block — what a model can look at — followed by the rest of the result
/// as text, with the base64 left out so it is not sent twice. A failure is the
/// reason, as text, marked `isError`.
pub fn tool_result(outcome: Result<Value, String>) -> Value {
    let result = match outcome {
        Ok(result) => result,
        Err(message) => return text_result(message, true),
    };
    let image = result.get("image").and_then(|img| {
        Some((
            img.get("mimeType")?.as_str()?.to_string(),
            img.get("data")?.as_str()?.to_string(),
        ))
    });
    let Some((mime, data)) = image else {
        let text = serde_json::to_string(&result).unwrap_or_else(|_| "{}".into());
        return text_result(text, false);
    };
    let mut rest = result.clone();
    if let Some(img) = rest.get_mut("image").and_then(|i| i.as_object_mut()) {
        img.remove("data");
    }
    json!({
        "content": [
            { "type": "image", "data": data, "mimeType": mime },
            { "type": "text", "text": serde_json::to_string(&rest).unwrap_or_else(|_| "{}".into()) }
        ],
        "isError": false
    })
}

/// What one incoming JSON-RPC message asks for.
#[derive(Debug)]
pub enum Incoming {
    /// A notification (no `id`): nothing to answer.
    Notification,
    /// Answered without calling anything: the response to send.
    Reply(Value),
    /// A tool call to carry out; answer with
    /// `ok_response(id, tool_result(outcome))`.
    Call {
        id: Value,
        /// Boxed: an entry carries its schemas, much larger than a reply.
        entry: Box<Entry>,
        arguments: Value,
    },
}

/// Read one message. `version` is the server's own version, for `serverInfo`.
pub fn route(msg: &Value, audience: Audience, version: &str) -> Incoming {
    let method = msg.get("method").and_then(|m| m.as_str()).unwrap_or("");
    // Notifications (e.g. `notifications/initialized`) carry no id and get no reply.
    let Some(id) = msg.get("id").cloned() else {
        return Incoming::Notification;
    };
    let reply = match method {
        "initialize" => {
            let protocol = msg
                .get("params")
                .and_then(|p| p.get("protocolVersion"))
                .and_then(|v| v.as_str())
                .unwrap_or(DEFAULT_PROTOCOL_VERSION)
                .to_string();
            ok_response(
                id,
                json!({
                    "protocolVersion": protocol,
                    "capabilities": { "tools": { "listChanged": false } },
                    "serverInfo": {
                        "name": SERVER_NAME,
                        "version": version,
                        "title": "Uxnan Desktop"
                    },
                    "instructions": instructions(audience)
                }),
            )
        }
        "ping" => ok_response(id, json!({})),
        "tools/list" => ok_response(id, json!({ "tools": tool_catalog() })),
        "tools/call" => {
            let params = msg.get("params");
            let name = params
                .and_then(|p| p.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if name.is_empty() {
                err_response(id, -32602, "missing tool name")
            } else if let Some(entry) = catalog::by_tool(name) {
                let arguments = params
                    .and_then(|p| p.get("arguments"))
                    .cloned()
                    .unwrap_or_else(|| json!({}));
                return Incoming::Call {
                    id,
                    entry: Box::new(entry),
                    arguments,
                };
            } else {
                ok_response(id, text_result(format!("unknown tool: {name}"), true))
            }
        }
        "" => err_response(id, -32600, "invalid request: no method"),
        other => err_response(id, -32601, &format!("method not found: {other}")),
    };
    Incoming::Reply(reply)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_image_result_becomes_an_image_block() {
        let out = tool_result(Ok(json!({
            "url": "http://localhost:1",
            "image": { "mimeType": "image/png", "width": 2, "height": 1, "data": "iVBOR" }
        })));
        let content = out["content"].as_array().unwrap();
        assert_eq!(content[0]["type"], "image");
        assert_eq!(content[0]["data"], "iVBOR");
        assert_eq!(content[0]["mimeType"], "image/png");
        let text: Value = serde_json::from_str(content[1]["text"].as_str().unwrap()).unwrap();
        assert_eq!(text["image"]["width"], 2);
        assert!(text["image"].get("data").is_none());
        // Anything else stays a text block.
        let plain = tool_result(Ok(json!({ "ok": true })));
        assert_eq!(plain["content"][0]["type"], "text");
        assert_eq!(plain["isError"], false);
    }

    #[test]
    fn a_failure_is_reported_in_band() {
        let err = tool_result(Err("nope".into()));
        assert_eq!(err["isError"], true);
        assert_eq!(err["content"][0]["text"], "nope");
    }

    /// The tool list is the catalog, one for one, in MCP's shape.
    #[test]
    fn the_tool_list_is_the_catalog() {
        let tools = tool_catalog();
        let tools = tools.as_array().unwrap();
        let entries = catalog::catalog();
        assert_eq!(tools.len(), entries.len());
        for (t, e) in tools.iter().zip(entries.iter()) {
            assert_eq!(t["name"], e.tool);
            assert_eq!(t["description"], e.summary);
            assert_eq!(t["inputSchema"], e.params);
            assert_eq!(t["outputSchema"], e.result);
        }
    }

    /// The tools agents already rely on keep their names: a renamed tool is a
    /// broken agent config.
    #[test]
    fn the_original_tools_keep_their_names() {
        let names: Vec<String> = tool_catalog()
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["name"].as_str().unwrap().to_string())
            .collect();
        for n in [
            "browser_open",
            "browser_navigate",
            "browser_reload",
            "browser_back",
            "browser_forward",
            "browser_status",
            "orchestration_report_result",
            "orchestration_report_progress",
        ] {
            assert!(names.iter().any(|x| x == n), "{n} missing");
        }
    }

    #[test]
    fn initialize_echoes_the_version_and_tells_each_audience_its_own_story() {
        let msg = json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                          "params": { "protocolVersion": "2025-03-26" } });
        let Incoming::Reply(r) = route(&msg, Audience::Outside, "9.9.9") else {
            panic!("initialize is answered here");
        };
        assert_eq!(r["id"], 1);
        assert_eq!(r["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(r["result"]["serverInfo"]["version"], "9.9.9");
        let outside = r["result"]["instructions"].as_str().unwrap();
        assert!(outside.contains("`current` names nothing"));
        assert!(outside.contains("not woken"));
        let Incoming::Reply(r) = route(&msg, Audience::Launched, "1") else {
            panic!()
        };
        let launched = r["result"]["instructions"].as_str().unwrap();
        assert!(launched.contains("`current` names your own terminal"));
        assert!(launched.contains("do not loop on `inbox_check`"));
        // No version asked: the default.
        let bare = json!({ "jsonrpc": "2.0", "id": 2, "method": "initialize" });
        let Incoming::Reply(r) = route(&bare, Audience::Launched, "1") else {
            panic!()
        };
        assert_eq!(r["result"]["protocolVersion"], DEFAULT_PROTOCOL_VERSION);
    }

    #[test]
    fn a_tool_call_comes_back_with_its_entry_and_everything_else_is_answered() {
        let call = json!({ "jsonrpc": "2.0", "id": "c", "method": "tools/call",
                           "params": { "name": "worktree_list", "arguments": { "project": "current" } } });
        match route(&call, Audience::Launched, "1") {
            Incoming::Call {
                id,
                entry,
                arguments,
            } => {
                assert_eq!(id, "c");
                assert_eq!(entry.method, "worktree/list");
                assert_eq!(arguments["project"], "current");
            }
            other => panic!("expected a call, got {other:?}"),
        }
        // No arguments is an empty object, not null.
        let bare = json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "uxnan_status" } });
        let Incoming::Call { arguments, .. } = route(&bare, Audience::Outside, "1") else {
            panic!()
        };
        assert_eq!(arguments, json!({}));

        let unknown = json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "shell_exec" } });
        let Incoming::Reply(r) = route(&unknown, Audience::Outside, "1") else {
            panic!()
        };
        assert_eq!(r["result"]["isError"], true);

        let nameless = json!({ "jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {} });
        let Incoming::Reply(r) = route(&nameless, Audience::Outside, "1") else {
            panic!()
        };
        assert_eq!(r["error"]["code"], -32602);

        let note = json!({ "jsonrpc": "2.0", "method": "notifications/initialized" });
        assert!(matches!(
            route(&note, Audience::Outside, "1"),
            Incoming::Notification
        ));

        let other = json!({ "jsonrpc": "2.0", "id": 6, "method": "resources/list" });
        let Incoming::Reply(r) = route(&other, Audience::Outside, "1") else {
            panic!()
        };
        assert_eq!(r["error"]["code"], -32601);

        let Incoming::Reply(r) = route(
            &json!({ "jsonrpc": "2.0", "id": 7, "method": "ping" }),
            Audience::Outside,
            "1",
        ) else {
            panic!()
        };
        assert_eq!(r["result"], json!({}));
        let Incoming::Reply(r) = route(
            &json!({ "jsonrpc": "2.0", "id": 8, "method": "tools/list" }),
            Audience::Outside,
            "1",
        ) else {
            panic!()
        };
        assert!(!r["result"]["tools"].as_array().unwrap().is_empty());
    }
}
