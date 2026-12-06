//! The MCP transport of the catalog — how an agent the app launched discovers
//! and calls the control surface with nothing to install (spec `02d` §1.6).
//!
//! The ADE points each agent it launches at this endpoint (`mcpinject.rs`), so
//! the agent lists the tools with their descriptions like any native capability
//! and drives the browser, reads the app's state or reports to a run without
//! reading a doc first. The tool list **is** the catalog, and what a message
//! asks for is decided by `uxnan_control_protocol::mcp` — the same code
//! `uxnan-cli mcp` answers with over stdio — so this file only carries a tool
//! call out through the dispatcher and speaks HTTP. Nothing is defined twice.
//!
//! ## Transport
//! A minimal, spec-correct **Streamable HTTP** MCP endpoint at `/mcp` on the
//! app's local server. The surface is small and synchronous, so the JSON-RPC
//! handshake (`initialize` → `tools/list` → `tools/call`) is implemented
//! directly and answered with `application/json`; no SSE / streaming. This
//! avoids a heavyweight MCP SDK whose macro API churns between releases.

use axum::{
    body::Bytes,
    http::{header, StatusCode},
    response::{IntoResponse, Response},
};
use serde_json::Value;
use tauri::AppHandle;
use uxnan_control_protocol::mcp::{self as proto, Audience, Incoming};

use super::Caller;

/// What the agent is told at `initialize` depends on who it is: a process the
/// app launched (or the bridge runs for a chat) has a terminal or a folder that
/// `current` names; the person's own shell — `uxnan-cli mcp` with the control
/// token — has neither.
fn audience(caller: &Caller) -> Audience {
    match caller {
        Caller::Launch { .. } | Caller::Bridge { .. } => Audience::Launched,
        Caller::Control => Audience::Outside,
    }
}

/// Handle one JSON-RPC message. Returns `Some(response)` for a request (something
/// with an `id`) and `None` for a notification (no `id` → no reply, per spec).
async fn handle_message<R: tauri::Runtime>(
    app: &AppHandle<R>,
    caller: &Caller,
    msg: &Value,
) -> Option<Value> {
    match proto::route(msg, audience(caller), env!("CARGO_PKG_VERSION")) {
        Incoming::Notification => None,
        Incoming::Reply(reply) => Some(reply),
        Incoming::Call {
            id,
            entry,
            arguments,
        } => {
            let outcome = super::dispatch(app, caller, entry.method, &arguments)
                .await
                .map_err(|e| e.message);
            Some(proto::ok_response(id, proto::tool_result(outcome)))
        }
    }
}

/// Handle one authorized `POST /mcp`: parse the JSON-RPC body (single message
/// or a batch array), dispatch each, and reply. A body with only notifications
/// gets a `202 Accepted` with no content; anything with a request replies
/// `200` with the JSON-RPC response(s).
pub async fn handle<R: tauri::Runtime>(
    app: &AppHandle<R>,
    caller: Caller,
    body: Bytes,
) -> Response {
    let Ok(parsed) = serde_json::from_slice::<Value>(&body) else {
        return (
            StatusCode::BAD_REQUEST,
            axum::Json(proto::err_response(Value::Null, -32700, "parse error")),
        )
            .into_response();
    };

    if let Some(batch) = parsed.as_array() {
        let mut out = Vec::new();
        for msg in batch {
            if let Some(resp) = handle_message(app, &caller, msg).await {
                out.push(resp);
            }
        }
        if out.is_empty() {
            return StatusCode::ACCEPTED.into_response();
        }
        return json_response(Value::Array(out));
    }

    match handle_message(app, &caller, &parsed).await {
        Some(resp) => json_response(resp),
        None => StatusCode::ACCEPTED.into_response(),
    }
}

/// A `200 OK` JSON-RPC response with the MCP-friendly content type.
fn json_response(value: Value) -> Response {
    (
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/json")],
        serde_json::to_string(&value).unwrap_or_else(|_| "{}".into()),
    )
        .into_response()
}

/// A `GET /mcp` with no server-initiated stream to offer: MCP allows the server
/// to decline the optional SSE channel with `405`. We only serve request/response.
pub fn handle_get() -> Response {
    (StatusCode::METHOD_NOT_ALLOWED, "sse stream not supported").into_response()
}
