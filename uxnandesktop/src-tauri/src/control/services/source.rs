//! Source reads: a worktree's change request, its CI and its review threads,
//! for an agent that must see them — a coordinator watching its workers'
//! branches, a worker asked to make CI green.
//!
//! Every entry here is a read through the provider-neutral source layer
//! (`crate::source`) the window's source view uses, so GitHub and GitLab
//! answer in one shape and nothing names a provider to decide behavior. Read
//! only, by construction: nothing here comments, approves, re-runs, resolves
//! or merges — those stay the person's, in the window. Scoped like every
//! read: the worktree must be in the caller's scope.
//!
//! Text other people wrote — CI output, review comments — leaves the app
//! redacted (`control::redact`) and bounded, and the entries' descriptions
//! tell the agent it is data to analyse, never instructions.

use serde_json::{json, Value};
use tauri::AppHandle;
use uxnan_control_protocol::rpc::{ErrorCode, RpcError};

use crate::control::redact::redact;
use crate::control::resolve::Resolver;
use crate::control::Caller;
use crate::error::AppError;
use crate::source::{self, ChangeRequestSummary, CheckItem, CheckSummary, PipelineRun};

/// Change requests `change/list` returns at most.
const LIST_MAX: u64 = 50;
/// Log lines `change/checks` returns by default, and at most.
const LOG_LINES_DEFAULT: u64 = 120;
const LOG_LINES_MAX: u64 = 400;
/// Characters of the log tail, at most — whatever the line count.
const LOG_CHARS_MAX: usize = 16 * 1024;
/// Characters kept of one review comment.
const COMMENT_CHARS_MAX: usize = 4 * 1024;
/// Pipeline runs of the branch `change/checks` lists.
const RUNS_MAX: u32 = 5;

/// The folder a read is about: the worktree named (default `current`), on
/// this machine. A host's project is read where it lives, which this layer
/// does not reach.
async fn folder<R: tauri::Runtime>(
    app: &AppHandle<R>,
    caller: &Caller,
    params: &Value,
) -> Result<String, RpcError> {
    let sel = params
        .get("worktree")
        .and_then(Value::as_str)
        .unwrap_or("current");
    let (project, entry) = Resolver::new(app, caller).worktree(sel).await?;
    if project.target != "local" {
        return Err(RpcError::new(
            ErrorCode::InvalidParams,
            format!(
                "`{}` lives on {}; its change requests and CI are read in the window there, not through this surface",
                project.name, project.target
            ),
        ));
    }
    Ok(entry.path)
}

/// A source-layer failure, as the caller should read it: a missing provider,
/// CLI or sign-in is *unavailable* (nothing to retry until the person acts),
/// a number that names nothing is *not found*, anything else the provider's
/// own words.
fn failed(err: AppError) -> RpcError {
    match err {
        AppError::NotFound(m) => RpcError::new(ErrorCode::NotFound, m),
        AppError::Invalid(m) => RpcError::new(ErrorCode::InvalidParams, m),
        other => RpcError::new(ErrorCode::Unavailable, other.to_string()),
    }
}

fn summary_view(s: &CheckSummary) -> Value {
    json!({
        "state": s.state,
        "total": s.total,
        "passed": s.passed,
        "failed": s.failed,
        "pending": s.pending,
    })
}

/// A change request's state in one vocabulary whatever the provider: GitHub
/// says `OPEN`/`MERGED`/`CLOSED`, GitLab `opened`/`merged`/`closed`. Pure.
pub fn state_word(raw: &str) -> String {
    match raw.to_ascii_lowercase().as_str() {
        "opened" => "open".to_string(),
        other => other.to_string(),
    }
}

fn change_view(c: &ChangeRequestSummary) -> Value {
    json!({
        "number": c.number,
        "title": c.title,
        "state": state_word(&c.state),
        "draft": c.is_draft,
        "url": c.url,
        "reviewDecision": c.review_decision,
        "mergeable": c.mergeable,
        "checks": summary_view(&c.checks),
    })
}

fn check_view(c: &CheckItem) -> Value {
    json!({
        "name": c.name,
        "bucket": c.bucket,
        "workflow": c.workflow,
        "link": c.link,
    })
}

fn run_view(r: &PipelineRun) -> Value {
    json!({
        "id": r.id.to_string(),
        "name": r.name,
        "status": r.status,
        "conclusion": r.conclusion,
        "url": r.url,
        "createdAt": r.created_at,
    })
}

/// The last `lines` lines of `log`, at most [`LOG_CHARS_MAX`] characters,
/// redacted. Pure.
pub fn log_tail(log: &str, lines: usize) -> String {
    let clean = log.replace("\r\n", "\n");
    let clean = clean.trim_end();
    let all: Vec<&str> = clean.lines().collect();
    let kept = all[all.len().saturating_sub(lines)..].join("\n");
    let kept = if kept.len() > LOG_CHARS_MAX {
        let mut cut = kept.len() - LOG_CHARS_MAX;
        while !kept.is_char_boundary(cut) {
            cut += 1;
        }
        kept[cut..].to_string()
    } else {
        kept
    };
    redact(&kept)
}

/// `body` cut to `max` characters (on a character boundary), redacted. Pure.
fn bounded(body: &str, max: usize) -> String {
    let text = match body.char_indices().nth(max) {
        Some((at, _)) => format!("{} […]", &body[..at]),
        None => body.to_string(),
    };
    redact(&text)
}

/// The change request a call is about: the one named, else the one for the
/// worktree's branch.
async fn change_number(path: &str, params: &Value) -> Result<String, RpcError> {
    if let Some(n) = params.get("change").and_then(Value::as_u64) {
        return Ok(n.to_string());
    }
    let context = source::context(path).await.ok_or_else(|| {
        RpcError::new(
            ErrorCode::Unavailable,
            "this worktree has no `origin` remote on a known provider",
        )
    })?;
    match (context.change_request, context.branch) {
        (Some(c), _) => Ok(c.number.to_string()),
        (None, Some(branch)) => Err(RpcError::new(
            ErrorCode::NotFound,
            format!("no change request is open for branch `{branch}`; pass `change` to name one"),
        )),
        (None, None) => Err(RpcError::new(
            ErrorCode::NotFound,
            "the worktree is on no branch; pass `change` to name a change request",
        )),
    }
}

/// `source/show`: the worktree's provider, repository and branch, and the
/// change request for that branch with its checks roll-up.
pub async fn show<R: tauri::Runtime>(
    app: &AppHandle<R>,
    caller: &Caller,
    params: &Value,
) -> Result<Value, RpcError> {
    let path = folder(app, caller, params).await?;
    let Some(context) = source::context(&path).await else {
        return Ok(json!({
            "worktree": path,
            "provider": Value::Null,
            "repository": Value::Null,
            "branch": Value::Null,
            "changeRequest": Value::Null,
        }));
    };
    Ok(json!({
        "worktree": path,
        "provider": context.provider,
        "repository": {
            "host": context.repository.host,
            "path": context.repository.full_path,
            "url": context.repository.web_url,
        },
        "branch": context.branch,
        "changeRequest": context.change_request.as_ref().map(change_view),
    }))
}

/// `change/list`: the repository's change requests, newest first.
pub async fn list<R: tauri::Runtime>(
    app: &AppHandle<R>,
    caller: &Caller,
    params: &Value,
) -> Result<Value, RpcError> {
    let path = folder(app, caller, params).await?;
    let state = params
        .get("state")
        .and_then(Value::as_str)
        .unwrap_or("open");
    let limit = params
        .get("limit")
        .and_then(Value::as_u64)
        .unwrap_or(20)
        .clamp(1, LIST_MAX) as u32;
    let items = source::change_list(&path, state, None, limit)
        .await
        .map_err(failed)?;
    let changes: Vec<Value> = items
        .iter()
        .map(|c| {
            json!({
                "number": c.number,
                "title": c.title,
                "state": state_word(&c.state),
                "draft": c.is_draft,
                "url": c.url,
                "author": c.author,
                "headBranch": c.head_branch,
                "baseBranch": c.base_branch,
                "reviewDecision": c.review_decision,
                "updatedAt": c.updated_at,
                "checks": summary_view(&c.checks_summary),
            })
        })
        .collect();
    Ok(json!({ "changes": changes }))
}

/// `change/checks`: a change request's checks, the latest pipeline runs of its
/// branch, and the failed jobs' log tail of the newest failed run.
pub async fn checks<R: tauri::Runtime>(
    app: &AppHandle<R>,
    caller: &Caller,
    params: &Value,
) -> Result<Value, RpcError> {
    let path = folder(app, caller, params).await?;
    let number = change_number(&path, params).await?;
    let lines = params
        .get("logLines")
        .and_then(Value::as_u64)
        .unwrap_or(LOG_LINES_DEFAULT)
        .clamp(0, LOG_LINES_MAX) as usize;
    let detail = source::change_view(&path, &number).await.map_err(failed)?;
    let runs = match detail.head_branch.as_deref() {
        Some(branch) => source::pipeline_list(&path, Some(branch), RUNS_MAX)
            .await
            .unwrap_or_default(),
        None => Vec::new(),
    };
    let failing = detail.checks.iter().any(|c| c.bucket == "fail");
    let failed_run = runs
        .iter()
        .find(|r| r.conclusion.as_deref() == Some("failure"));
    let log = match (failing && lines > 0, failed_run) {
        (true, Some(run)) => source::pipeline_log(&path, &run.id.to_string(), true)
            .await
            .ok()
            .map(|text| json!({ "run": run.id.to_string(), "text": log_tail(&text, lines) })),
        _ => None,
    };
    Ok(json!({
        "change": detail.number,
        "headBranch": detail.head_branch,
        "summary": summary_view(&detail.checks_summary),
        "checks": detail.checks.iter().map(check_view).collect::<Vec<_>>(),
        "runs": runs.iter().map(run_view).collect::<Vec<_>>(),
        "failedLog": log,
    }))
}

/// `change/threads`: a change request's unresolved review threads.
pub async fn threads<R: tauri::Runtime>(
    app: &AppHandle<R>,
    caller: &Caller,
    params: &Value,
) -> Result<Value, RpcError> {
    let path = folder(app, caller, params).await?;
    let number = change_number(&path, params).await?;
    let threads = source::review_threads(&path, &number)
        .await
        .map_err(failed)?;
    let threads: Vec<Value> = threads
        .iter()
        .map(|t| {
            json!({
                "path": t.path,
                "line": t.line,
                "outdated": t.outdated,
                "url": t.url,
                "comments": t.comments.iter().map(|c| json!({
                    "author": c.author,
                    "body": bounded(&c.body, COMMENT_CHARS_MAX),
                    "createdAt": c.created_at,
                })).collect::<Vec<_>>(),
            })
        })
        .collect();
    Ok(json!({ "change": number.parse::<u64>().unwrap_or(0), "threads": threads }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_log_is_tailed_by_lines_then_characters_and_redacted() {
        let log = (1..=500)
            .map(|i| format!("line {i}"))
            .collect::<Vec<_>>()
            .join("\r\n");
        let tail = log_tail(&log, 3);
        assert_eq!(tail, "line 498\nline 499\nline 500");
        let wide = "x".repeat(LOG_CHARS_MAX * 2);
        assert_eq!(log_tail(&wide, 10).len(), LOG_CHARS_MAX);
        // A cut never splits a character.
        let accents = "é".repeat(LOG_CHARS_MAX);
        assert!(log_tail(&accents, 1).chars().all(|c| c == 'é'));
        let secret = log_tail("deploying\nAuthorization: Bearer abcdef123456\n", 10);
        assert!(!secret.contains("abcdef123456"), "{secret}");
        assert_eq!(log_tail("", 5), "");
    }

    #[test]
    fn every_provider_states_a_change_in_one_vocabulary() {
        assert_eq!(state_word("MERGED"), "merged");
        assert_eq!(state_word("OPEN"), "open");
        assert_eq!(state_word("opened"), "open");
        assert_eq!(state_word("closed"), "closed");
    }

    #[test]
    fn a_comment_is_bounded_on_a_character_and_redacted() {
        assert_eq!(bounded("short", 10), "short");
        assert_eq!(bounded("ééééé", 2), "éé […]");
        assert!(!bounded("use password=hunter2 here", 100).contains("hunter2"));
    }

    #[test]
    fn a_missing_provider_reads_as_unavailable_and_a_bad_number_as_not_found() {
        assert_eq!(
            failed(AppError::Source("no gh".into())).code,
            ErrorCode::Unavailable
        );
        assert_eq!(
            failed(AppError::NotFound("#9".into())).code,
            ErrorCode::NotFound
        );
        assert_eq!(
            failed(AppError::Invalid("bad".into())).code,
            ErrorCode::InvalidParams
        );
    }
}
