//! GitHub adapter — the `gh`-CLI-backed implementation of the neutral source
//! domain (`super::model`). The screens never call this module: they call the
//! neutral commands, which dispatch here for a repository on github.com or on
//! a GitHub Enterprise host `gh` is signed in to.
//!
//! # Posture
//! Every call shells out to the **GitHub CLI (`gh`)** through the shared
//! runner (`super::cli`) — including `gh api` for the endpoints without a
//! dedicated subcommand. Consequences we rely on:
//! - **No token ever touches this process.** `gh` owns the OAuth token in the
//!   OS keychain; only sanitized status (login/scopes/host) is read.
//! - **The manual path == the agent path.** Anything an agent could automate
//!   here is the same `gh` command a human triggers.
//! - **Minimal surface.** No provider SDK, no bundled API client.
//!
//! `gh` resolves the repo from the working directory, so repo-scoped calls run
//! with `current_dir` set to the worktree path. **WSL repos are a known gap:**
//! a Windows `gh` can't see a `\\wsl.localhost\…` checkout.

use std::{path::Path, time::Duration};

use super::cli::{validate_arg_value, validate_number, Cli, CLI_TIMEOUT};
use super::model::*;
use crate::error::AppError;

/// Cloning transfers the complete repository and legitimately takes longer
/// than an API-shaped request.
const GH_CLONE_TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// Fields requested from `gh pr view` for a worktree's current-branch PR summary.
const PR_SUMMARY_FIELDS: &str =
    "number,title,state,isDraft,url,mergeable,reviewDecision,statusCheckRollup,headRefName";

/// Fields requested from `gh pr list`. Includes `statusCheckRollup` so each row can
/// show a CI status icon + a checks-summary popover without a per-row extra call.
const PR_LIST_FIELDS: &str = "number,title,state,isDraft,url,author,headRefName,\
    baseRefName,reviewDecision,updatedAt,statusCheckRollup";

/// Fields requested from `gh pr view <n>` for the full review tab. Kept to fields
/// valid across gh versions/GHES — a single unknown field makes gh reject the whole
/// call (that's what left the PR detail stuck "loading"). `mergeStateStatus` is
/// intentionally omitted (newer-gh only); `mergeable` covers the mergeability hint.
const PR_DETAIL_FIELDS: &str =
    "number,title,body,state,isDraft,url,author,baseRefName,headRefName,\
    additions,deletions,changedFiles,mergeable,reviewDecision,files,\
    statusCheckRollup,labels,assignees,createdAt,updatedAt,\
    comments,commits,reviews,reviewRequests";

/// Fields requested from `gh issue list`.
const ISSUE_LIST_FIELDS: &str = "number,title,state,url,author,labels,assignees,updatedAt,comments";

/// Fields requested from `gh issue view <n>`.
const ISSUE_DETAIL_FIELDS: &str =
    "number,title,body,state,url,author,labels,assignees,createdAt,updatedAt,comments";

/// Fields requested from `gh run list`.
const RUN_LIST_FIELDS: &str = "databaseId,name,displayTitle,status,conclusion,headBranch,\
    workflowName,event,createdAt,url";

/// Fields that say where a PR's head lives, for checking it out with an
/// upstream the user can push to.
const PR_HEAD_FIELDS: &str =
    "headRefName,headRepository,headRepositoryOwner,isCrossRepository,maintainerCanModify";

// ---------------------------------------------------------------------------
// gh runner
// ---------------------------------------------------------------------------

/// The GitHub CLI. Non-interactive: no prompts, no update notifier and **no
/// pager** — `gh pr diff` / `gh run view --log` default to one, which waits
/// for input and hangs a captured child.
pub const GH: Cli = Cli {
    program: "gh",
    env: &[
        ("GH_PROMPT_DISABLED", "1"),
        ("GH_NO_UPDATE_NOTIFIER", "1"),
        ("GH_PAGER", ""),
        ("PAGER", ""),
    ],
    env_remove: &[],
};

/// Whether `gh` is installed and resolvable on `PATH`.
pub fn gh_installed() -> bool {
    GH.installed()
}

async fn gh_raw(dir: Option<&str>, args: &[&str]) -> Result<std::process::Output, AppError> {
    GH.raw(dir, args, CLI_TIMEOUT).await
}

/// Run `gh`, returning trimmed stdout; a non-zero exit carries gh's stderr.
async fn gh(dir: Option<&str>, args: &[&str]) -> Result<String, AppError> {
    GH.run(dir, args, CLI_TIMEOUT).await
}

/// Run `gh` and parse stdout as JSON.
async fn gh_json(dir: Option<&str>, args: &[&str]) -> Result<serde_json::Value, AppError> {
    GH.json(dir, args).await
}

// ---------------------------------------------------------------------------
// Auth / status
// ---------------------------------------------------------------------------

/// Read the current GitHub sign-in status. Purely informational — no network
/// mutation, no token exposure.
///
/// Structured first, prose second: `gh auth status --json hosts` (gh ≥ 2.63)
/// answers with machine-readable state, so the human banner is only parsed on a
/// gh old enough to lack `--json` there. The project rule is to never interpret
/// human text where gh offers structured output — the prose path survives only
/// as the compatibility fallback, and both parsers are contract-tested against
/// captured real output.
pub async fn status() -> ProviderStatus {
    if !gh_installed() {
        return signed_out(false, "GitHub CLI (`gh`) is not installed".to_string());
    }
    // With `--json`, gh exits 0 even when logged out (the state is in the JSON),
    // so a non-zero exit or unparseable stdout means "this gh doesn't speak
    // --json here" — fall back to the prose parser below.
    if let Ok(out) = gh_raw(None, &["auth", "status", "--json", "hosts"]).await {
        if out.status.success() {
            match parse_auth_status_json(&String::from_utf8_lossy(&out.stdout)) {
                JsonAuthProbe::SignedIn(parsed) => return signed_in(parsed),
                JsonAuthProbe::SignedOut => {
                    return signed_out(true, "Not signed in — run `gh auth login`".to_string())
                }
                JsonAuthProbe::Unsupported => {}
            }
        }
    }
    // Fallback (gh < 2.63): `gh auth status` prints to stdout on success and
    // stderr when logged out; on some versions it's the reverse. Capture both
    // and parse whatever we got.
    let combined = match gh_raw(None, &["auth", "status"]).await {
        Ok(out) => {
            let mut s = String::from_utf8_lossy(&out.stdout).to_string();
            s.push('\n');
            s.push_str(&String::from_utf8_lossy(&out.stderr));
            s
        }
        Err(e) => return signed_out(true, e.to_string()),
    };
    match parse_auth_status(&combined) {
        Some(parsed) => signed_in(parsed),
        None => signed_out(true, "Not signed in — run `gh auth login`".to_string()),
    }
}

fn signed_in(parsed: AuthStatus) -> ProviderStatus {
    ProviderStatus {
        provider: SourceProviderId::Github,
        cli_installed: true,
        authenticated: true,
        hosts: parsed.hosts,
        login: Some(parsed.login),
        host: Some(parsed.host),
        scopes: parsed.scopes,
        message: None,
    }
}

fn signed_out(cli_installed: bool, message: String) -> ProviderStatus {
    ProviderStatus {
        provider: SourceProviderId::Github,
        cli_installed,
        authenticated: false,
        login: None,
        host: None,
        hosts: Vec::new(),
        scopes: Vec::new(),
        message: Some(message),
    }
}

/// The bits parsed out of `gh auth status`.
#[derive(Debug, PartialEq, Eq)]
struct AuthStatus {
    host: String,
    login: String,
    scopes: Vec<String>,
    /// Every host with a signed-in account (the active one first).
    hosts: Vec<String>,
}

/// What `gh auth status --json hosts` told us — or that it couldn't.
#[derive(Debug, PartialEq, Eq)]
enum JsonAuthProbe {
    /// stdout wasn't the expected JSON (a gh too old for `--json` here).
    Unsupported,
    /// Valid JSON, but no usable account (logged out, or every account errored).
    SignedOut,
    SignedIn(AuthStatus),
}

/// Parse `gh auth status --json hosts` output, e.g.
/// `{"hosts":{"github.com":[{"state":"success","active":true,"host":"github.com",
/// "login":"…","scopes":"repo, workflow", …}]}}`. Prefers the **active** account
/// with `state == "success"`, falling back to any successful one (a host can
/// hold several accounts; only one is active). Pure — contract-tested against a
/// captured real response.
fn parse_auth_status_json(output: &str) -> JsonAuthProbe {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(output) else {
        return JsonAuthProbe::Unsupported;
    };
    let Some(hosts_obj) = v.get("hosts").and_then(|h| h.as_object()) else {
        return JsonAuthProbe::Unsupported;
    };
    let accounts = hosts_obj
        .values()
        .filter_map(|entries| entries.as_array())
        .flatten()
        .filter(|a| a.get("state").and_then(|s| s.as_str()) == Some("success"));
    let mut fallback: Option<&serde_json::Value> = None;
    let mut active: Option<&serde_json::Value> = None;
    for account in accounts {
        if account.get("active").and_then(|b| b.as_bool()) == Some(true) && active.is_none() {
            active = Some(account);
        }
        if fallback.is_none() {
            fallback = Some(account);
        }
    }
    let Some(account) = active.or(fallback) else {
        return JsonAuthProbe::SignedOut;
    };
    let login = str_field(account, "login");
    let host = str_field(account, "host");
    if login.is_empty() || host.is_empty() {
        return JsonAuthProbe::SignedOut;
    }
    let mut hosts = vec![host.to_ascii_lowercase()];
    for (name, entries) in hosts_obj {
        let signed_in = entries.as_array().is_some_and(|accounts| {
            accounts
                .iter()
                .any(|a| a.get("state").and_then(|s| s.as_str()) == Some("success"))
        });
        let name = name.to_ascii_lowercase();
        if signed_in && !hosts.contains(&name) {
            hosts.push(name);
        }
    }
    JsonAuthProbe::SignedIn(AuthStatus {
        hosts,
        host,
        login,
        // A single comma-joined string ("gist, read:org, repo"), not an array.
        scopes: account
            .get("scopes")
            .and_then(|s| s.as_str())
            .unwrap_or("")
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect(),
    })
}

/// Parse `gh auth status` output. Recognizes the "Logged in to `<host>` account
/// `<login>`" line (current gh) and the older "Logged in to `<host>` as `<login>`"
/// phrasing, plus the "Token scopes: 'a', 'b'" line. Pure, so it's unit-tested
/// against real gh output shapes. Returns `None` when no logged-in line is found.
fn parse_auth_status(output: &str) -> Option<AuthStatus> {
    let mut host: Option<String> = None;
    let mut login: Option<String> = None;
    let mut scopes: Vec<String> = Vec::new();
    for raw in output.lines() {
        let line = raw.trim().trim_start_matches(['✓', '-', '*', ' ']).trim();
        if let Some(rest) = line.strip_prefix("Logged in to ") {
            // "<host> account <login> (...)" or "<host> as <login> (...)"
            let mut it = rest.split_whitespace();
            if let Some(h) = it.next() {
                host.get_or_insert(h.to_string());
            }
            if let Some(sep) = it.next() {
                if (sep == "account" || sep == "as") && login.is_none() {
                    if let Some(user) = it.next() {
                        login = Some(user.trim_matches(['(', ')']).to_string());
                    }
                }
            }
        } else if let Some(rest) = line.strip_prefix("Token scopes:") {
            scopes = rest
                .split(',')
                .map(|s| s.trim().trim_matches(['\'', '"', ' ']).to_string())
                .filter(|s| !s.is_empty())
                .collect();
        }
    }
    match (host, login) {
        (Some(host), Some(login)) => Some(AuthStatus {
            hosts: vec![host.to_ascii_lowercase()],
            host,
            login,
            scopes,
        }),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// Repo context (worktree-scoped)
// ---------------------------------------------------------------------------

fn item_kind_from_json(value: &serde_json::Value) -> ItemKind {
    if value.get("pull_request").is_some() {
        ItemKind::Change
    } else {
        ItemKind::WorkItem
    }
}

/// Resolve a project-scoped `#number` without requiring the caller to know
/// whether GitHub assigned it to a pull request or an issue (they share one
/// number space).
pub async fn item_kind(
    worktree_path: &str,
    repo: &RemoteRepository,
    number: &str,
) -> Result<ItemKind, AppError> {
    let number = validate_number(number)?;
    if number == "0" {
        return Err(AppError::Invalid(
            "work item number must be positive".into(),
        ));
    }
    let endpoint = format!("repos/{}/issues/{number}", repo.full_path);
    let value = gh_json(
        Some(worktree_path),
        &["api", "--hostname", &repo.host, &endpoint],
    )
    .await?;
    Ok(item_kind_from_json(&value))
}

/// The repo's default branch (e.g. `main`) as GitHub reports it. `None` on any
/// failure (logged out, offline) — the caller falls back to git's own answer.
pub async fn default_branch(worktree_path: &str) -> Option<String> {
    let v = gh_json(
        Some(worktree_path),
        &["repo", "view", "--json", "defaultBranchRef"],
    )
    .await
    .ok()?;
    let name = v
        .get("defaultBranchRef")
        .and_then(|r| r.get("name"))
        .and_then(|n| n.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    (!name.is_empty()).then_some(name)
}

/// Everything GitHub supports through `gh`.
pub fn capabilities() -> ProviderCapabilities {
    ProviderCapabilities {
        change_requests: true,
        change_write: true,
        review_verdicts: vec!["approve".into(), "request-changes".into(), "comment".into()],
        review_threads: true,
        reviewers: true,
        draft: true,
        merge: true,
        update_branch: vec!["merge".into(), "rebase".into()],
        auto_merge: true,
        admin_bypass: true,
        work_items: true,
        work_item_write: true,
        linked_branches: true,
        labels: true,
        assignees: true,
        pipelines: true,
        pipeline_rerun: true,
        pipeline_rerun_failed: true,
        pipeline_cancel: true,
        notifications: true,
        rate_limit: true,
        clone: true,
    }
}

/// The PR for the worktree's current branch, if one exists. Best-effort: any gh
/// error (no PR, not a repo, WSL) collapses to `None`.
pub async fn change_for_current(worktree_path: &str) -> Option<ChangeRequestSummary> {
    let v = gh_json(
        Some(worktree_path),
        &["pr", "view", "--json", PR_SUMMARY_FIELDS],
    )
    .await
    .ok()?;
    Some(pr_summary_from_json(&v))
}

/// Map a `gh pr view --json` object into a [`ChangeRequestSummary`].
fn pr_summary_from_json(v: &serde_json::Value) -> ChangeRequestSummary {
    ChangeRequestSummary {
        number: v.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
        title: str_field(v, "title"),
        state: str_field(v, "state"),
        is_draft: v.get("isDraft").and_then(|b| b.as_bool()).unwrap_or(false),
        url: str_field(v, "url"),
        review_decision: opt_str_field(v, "reviewDecision"),
        mergeable: opt_str_field(v, "mergeable"),
        checks: check_summary_from_rollup(v.get("statusCheckRollup")),
    }
}

// ---------------------------------------------------------------------------
// Checks roll-up
// ---------------------------------------------------------------------------

/// Classify a single `statusCheckRollup` entry into a bucket, handling both
/// CheckRun (`status`/`conclusion`) and StatusContext (`state`) shapes. Pure.
fn classify_check(entry: &serde_json::Value) -> &'static str {
    // StatusContext: has a `state` (SUCCESS/FAILURE/ERROR/PENDING/EXPECTED).
    if let Some(state) = entry.get("state").and_then(|s| s.as_str()) {
        return match state.to_ascii_uppercase().as_str() {
            "SUCCESS" => "pass",
            "FAILURE" | "ERROR" => "fail",
            "PENDING" | "EXPECTED" => "pending",
            _ => "skip",
        };
    }
    // CheckRun: COMPLETED + a conclusion, else in-progress/queued → pending.
    let status = entry
        .get("status")
        .and_then(|s| s.as_str())
        .unwrap_or("")
        .to_ascii_uppercase();
    if status != "COMPLETED" {
        return "pending";
    }
    match entry
        .get("conclusion")
        .and_then(|c| c.as_str())
        .unwrap_or("")
        .to_ascii_uppercase()
        .as_str()
    {
        "SUCCESS" => "pass",
        "FAILURE" | "TIMED_OUT" | "CANCELLED" | "ACTION_REQUIRED" | "STARTUP_FAILURE" => "fail",
        "NEUTRAL" | "SKIPPED" | "STALE" => "skip",
        _ => "pending",
    }
}

/// Roll a `statusCheckRollup` array up into counts + an overall state. Pure.
fn check_summary_from_rollup(rollup: Option<&serde_json::Value>) -> CheckSummary {
    let mut s = CheckSummary::default();
    let Some(arr) = rollup.and_then(|v| v.as_array()) else {
        s.state = "none".to_string();
        return s;
    };
    for entry in arr {
        s.total += 1;
        match classify_check(entry) {
            "pass" => s.passed += 1,
            "fail" => s.failed += 1,
            "pending" => s.pending += 1,
            _ => s.passed += 1, // skip/neutral counts as non-blocking
        }
    }
    s.state = if s.total == 0 {
        "none"
    } else if s.failed > 0 {
        "failure"
    } else if s.pending > 0 {
        "pending"
    } else {
        "success"
    }
    .to_string();
    s
}

/// Expand a `statusCheckRollup` array into individual rows for the review tab.
fn check_items_from_rollup(rollup: Option<&serde_json::Value>) -> Vec<CheckItem> {
    let Some(arr) = rollup.and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    arr.iter()
        .map(|e| CheckItem {
            name: e
                .get("name")
                .and_then(|v| v.as_str())
                .or_else(|| e.get("context").and_then(|v| v.as_str()))
                .unwrap_or("check")
                .to_string(),
            bucket: classify_check(e).to_string(),
            link: e
                .get("detailsUrl")
                .and_then(|v| v.as_str())
                .or_else(|| e.get("targetUrl").and_then(|v| v.as_str()))
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string()),
            workflow: opt_str_field(e, "workflowName"),
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Pull requests
// ---------------------------------------------------------------------------

/// List PRs for a repo (resolved from `worktree_path`'s origin). `search` is an
/// optional GitHub search fragment; `state` is `open|closed|merged|all`.
pub async fn pr_list(
    worktree_path: &str,
    state: &str,
    search: Option<&str>,
    limit: u32,
) -> Result<Vec<ChangeRequestListItem>, AppError> {
    let limit = limit.clamp(1, 100).to_string();
    let state = normalize_state(state);
    let mut args = vec![
        "pr",
        "list",
        "--json",
        PR_LIST_FIELDS,
        "--state",
        state,
        "--limit",
        &limit,
    ];
    if let Some(s) = search.map(str::trim).filter(|s| !s.is_empty()) {
        args.push("--search");
        args.push(s);
    }
    let v = gh_json(Some(worktree_path), &args).await?;
    Ok(v.as_array()
        .map(|arr| arr.iter().map(pr_list_item_from_json).collect())
        .unwrap_or_default())
}

fn pr_list_item_from_json(v: &serde_json::Value) -> ChangeRequestListItem {
    ChangeRequestListItem {
        number: v.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
        title: str_field(v, "title"),
        state: str_field(v, "state"),
        is_draft: v.get("isDraft").and_then(|b| b.as_bool()).unwrap_or(false),
        url: str_field(v, "url"),
        author: login_field(v, "author"),
        head_branch: opt_str_field(v, "headRefName"),
        base_branch: opt_str_field(v, "baseRefName"),
        review_decision: opt_str_field(v, "reviewDecision"),
        updated_at: opt_str_field(v, "updatedAt"),
        checks_summary: check_summary_from_rollup(v.get("statusCheckRollup")),
        checks: check_items_from_rollup(v.get("statusCheckRollup")),
    }
}

/// Fetch full detail for one PR.
pub async fn pr_view(worktree_path: &str, number: &str) -> Result<ChangeRequestDetail, AppError> {
    let number = validate_number(number)?;
    let v = gh_json(
        Some(worktree_path),
        &["pr", "view", &number, "--json", PR_DETAIL_FIELDS],
    )
    .await?;
    Ok(pr_detail_from_json(&v))
}

/// Map a `gh pr view --json` object into a [`PrDetail`]. Pure, so the whole
/// detail mapping is contract-tested against captured real output.
fn pr_detail_from_json(v: &serde_json::Value) -> ChangeRequestDetail {
    ChangeRequestDetail {
        number: v.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
        title: str_field(v, "title"),
        body: str_field(v, "body"),
        state: str_field(v, "state"),
        is_draft: v.get("isDraft").and_then(|b| b.as_bool()).unwrap_or(false),
        url: str_field(v, "url"),
        author: login_field(v, "author"),
        base_branch: opt_str_field(v, "baseRefName"),
        head_branch: opt_str_field(v, "headRefName"),
        additions: v.get("additions").and_then(|n| n.as_u64()).unwrap_or(0),
        deletions: v.get("deletions").and_then(|n| n.as_u64()).unwrap_or(0),
        changed_files: v.get("changedFiles").and_then(|n| n.as_u64()).unwrap_or(0),
        mergeable: opt_str_field(v, "mergeable"),
        merge_state_status: opt_str_field(v, "mergeStateStatus"),
        review_decision: opt_str_field(v, "reviewDecision"),
        created_at: opt_str_field(v, "createdAt"),
        updated_at: opt_str_field(v, "updatedAt"),
        labels: name_list(v, "labels"),
        files: files_from_json(v.get("files")),
        checks: check_items_from_rollup(v.get("statusCheckRollup")),
        checks_summary: check_summary_from_rollup(v.get("statusCheckRollup")),
        reviewers: reviewers_from_json(v.get("reviewRequests")),
        reviews: reviews_from_json(v.get("reviews")),
        comments: comments_from_json(v.get("comments")),
        commits: commits_from_json(v.get("commits")),
    }
}

/// Requested reviewers: user `login` or team `name`/`slug`.
fn reviewers_from_json(v: Option<&serde_json::Value>) -> Vec<String> {
    v.and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|e| {
                    e.get("login")
                        .or_else(|| e.get("name"))
                        .or_else(|| e.get("slug"))
                        .and_then(|s| s.as_str())
                        .map(str::to_string)
                })
                .collect()
        })
        .unwrap_or_default()
}

fn reviews_from_json(v: Option<&serde_json::Value>) -> Vec<Review> {
    v.and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .map(|r| Review {
                    author: login_field(r, "author"),
                    state: str_field(r, "state"),
                    body: str_field(r, "body"),
                    submitted_at: opt_str_field(r, "submittedAt"),
                })
                // Drop empty PENDING/COMMENTED reviews with no body and no verdict.
                .filter(|r| !r.body.trim().is_empty() || r.state != "COMMENTED")
                .collect()
        })
        .unwrap_or_default()
}

fn comments_from_json(v: Option<&serde_json::Value>) -> Vec<ItemComment> {
    v.and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .map(|c| ItemComment {
                    author: login_field(c, "author"),
                    body: str_field(c, "body"),
                    created_at: opt_str_field(c, "createdAt"),
                })
                .collect()
        })
        .unwrap_or_default()
}

fn commits_from_json(v: Option<&serde_json::Value>) -> Vec<ChangeCommit> {
    v.and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .map(|c| ChangeCommit {
                    oid: str_field(c, "oid"),
                    message: c
                        .get("messageHeadline")
                        .and_then(|s| s.as_str())
                        .unwrap_or("")
                        .to_string(),
                    // `authors` is an array of {login,name}; take the first.
                    author: c
                        .get("authors")
                        .and_then(|a| a.as_array())
                        .and_then(|a| a.first())
                        .and_then(|a| {
                            a.get("login")
                                .or_else(|| a.get("name"))
                                .and_then(|s| s.as_str())
                        })
                        .map(str::to_string),
                    committed_at: opt_str_field(c, "committedDate"),
                })
                .collect()
        })
        .unwrap_or_default()
}

fn files_from_json(files: Option<&serde_json::Value>) -> Vec<ChangedFile> {
    files
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|f| ChangedFile {
                    path: str_field(f, "path"),
                    additions: f.get("additions").and_then(|n| n.as_u64()).unwrap_or(0),
                    deletions: f.get("deletions").and_then(|n| n.as_u64()).unwrap_or(0),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// The unified diff of a PR (`gh pr diff <n>`).
pub async fn pr_diff(worktree_path: &str, number: &str) -> Result<String, AppError> {
    let number = validate_number(number)?;
    gh(Some(worktree_path), &["pr", "diff", &number]).await
}

/// Create a PR. `base`/`head` are passed through when set; otherwise gh falls back
/// to the repo's default branch and the worktree's checked-out branch. Returns the
/// new PR's URL.
pub async fn pr_create(
    worktree_path: &str,
    opts: ChangeRequestCreateOptions,
) -> Result<String, AppError> {
    let title = opts.title.trim();
    if title.is_empty() {
        return Err(AppError::Invalid("a PR title is required".to_string()));
    }
    let body = opts.body.clone();
    let mut args: Vec<String> = vec![
        "pr".into(),
        "create".into(),
        "--title".into(),
        title.into(),
        "--body".into(),
        body,
    ];
    let base = opts
        .base
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let head = opts
        .head
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    // A PR into itself is rejected by GitHub with a vague message; catch it here
    // while we still know which field the user picked.
    if let (Some(base), Some(head)) = (base, head) {
        if base == head {
            return Err(AppError::Invalid(format!(
                "a pull request can't merge {head} into itself — pick a different base branch"
            )));
        }
    }
    if let Some(base) = base {
        args.push("--base".into());
        args.push(base.into());
    }
    if let Some(head) = head {
        args.push("--head".into());
        args.push(head.into());
    }
    if opts.draft {
        args.push("--draft".into());
    }
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    gh(Some(worktree_path), &arg_refs).await
}

/// Submit a review verb (`approve|request-changes|comment`) on a PR.
pub async fn pr_review(
    worktree_path: &str,
    number: &str,
    verb: &str,
    body: Option<&str>,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let flag = match verb {
        "approve" => "--approve",
        "request-changes" => "--request-changes",
        "comment" => "--comment",
        other => return Err(AppError::Invalid(format!("unknown review verb: {other}"))),
    };
    let mut args = vec!["pr", "review", &number, flag];
    let body = body.map(str::trim).filter(|s| !s.is_empty());
    if let Some(b) = body {
        args.push("--body");
        args.push(b);
    } else if flag == "--comment" {
        return Err(AppError::Invalid(
            "a comment review needs a body".to_string(),
        ));
    }
    gh(Some(worktree_path), &args).await.map(|_| ())
}

/// Post a conversation comment on a PR (`gh pr comment <n> --body`). This is a plain
/// issue comment, not a review verdict (see [`pr_review`]).
pub async fn pr_comment(worktree_path: &str, number: &str, body: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let body = body.trim();
    if body.is_empty() {
        return Err(AppError::Invalid("a comment body is required".to_string()));
    }
    gh(
        Some(worktree_path),
        &["pr", "comment", &number, "--body", body],
    )
    .await
    .map(|_| ())
}

/// Close a PR without merging (`gh pr close <n>`).
pub async fn pr_close(worktree_path: &str, number: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    gh(Some(worktree_path), &["pr", "close", &number])
        .await
        .map(|_| ())
}

/// Reopen a closed PR (`gh pr reopen <n>`).
pub async fn pr_reopen(worktree_path: &str, number: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    gh(Some(worktree_path), &["pr", "reopen", &number])
        .await
        .map(|_| ())
}

/// Resolve the merge policy for `base` and the live state of PR `number`.
///
/// Every probe is best-effort and degrades on its own: a logged-out gh, a GHES
/// without the rules API, or a repo we can't read settings for each collapse to
/// the permissive default rather than blocking the merge UI.
pub async fn merge_info(
    worktree_path: &str,
    number: &str,
    base: &str,
) -> Result<MergeInfo, AppError> {
    let number = validate_number(number)?;
    Ok(MergeInfo {
        policy: merge_policy(worktree_path, base).await,
        state: merge_state(worktree_path, &number).await,
    })
}

/// The merge policy for a base branch: repo settings ∩ the branch's rules.
async fn merge_policy(worktree_path: &str, base: &str) -> MergePolicy {
    let mut policy = MergePolicy::default();

    // 1. Repo-level settings: which methods exist at all, and who the viewer is.
    if let Ok(v) = gh_json(
        Some(worktree_path),
        &[
            "repo",
            "view",
            "--json",
            "mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed,\
             deleteBranchOnMerge,viewerCanAdminister,viewerDefaultMergeMethod",
        ],
    )
    .await
    {
        apply_repo_merge_settings(&mut policy, &v);
        // The repository answered: the policy is no longer a guess, so the
        // risky writes it gates may be offered.
        policy.known = true;
    }

    // 2. Auto-merge is a REST-only field (`gh repo view --json` doesn't expose it).
    if let Ok(v) = gh_json(Some(worktree_path), &["api", "repos/{owner}/{repo}"]).await {
        apply_repo_rest(&mut policy, &v);
    }

    // 3. The base branch's own rules. This — not the classic
    //    `/branches/{b}/protection` endpoint — is the source of truth: a branch
    //    protected by a *ruleset* makes that endpoint answer 404 "Branch not
    //    protected", which would have us report an actually-protected branch as
    //    free. Rulesets are also stricter than the repo: `allowed_merge_methods`
    //    here can forbid a method the repo allows.
    if !base.is_empty() {
        if let Ok(v) = gh_json(
            Some(worktree_path),
            &[
                "api",
                &format!("repos/{{owner}}/{{repo}}/rules/branches/{base}"),
            ],
        )
        .await
        {
            apply_branch_rules(&mut policy, &v);
        }
    }

    // The repo's preference only counts if the base's rules still permit it.
    if let Some(def) = policy.default_method.clone() {
        if !policy.allowed_methods.contains(&def) {
            policy.default_method = None;
        }
    }
    policy
}

/// Fold a `gh repo view --json` merge-settings object into the policy. Pure, so
/// it's contract-tested against captured real output.
fn apply_repo_merge_settings(policy: &mut MergePolicy, v: &serde_json::Value) {
    let flag = |key: &str| v.get(key).and_then(|b| b.as_bool()).unwrap_or(true);
    let mut methods = Vec::new();
    if flag("squashMergeAllowed") {
        methods.push("squash".to_string());
    }
    if flag("mergeCommitAllowed") {
        methods.push("merge".to_string());
    }
    if flag("rebaseMergeAllowed") {
        methods.push("rebase".to_string());
    }
    if !methods.is_empty() {
        policy.allowed_methods = methods;
    }
    policy.delete_branch_on_merge = v
        .get("deleteBranchOnMerge")
        .and_then(|b| b.as_bool())
        .unwrap_or(false);
    policy.can_administer = v
        .get("viewerCanAdminister")
        .and_then(|b| b.as_bool())
        .unwrap_or(false);
    // `MERGE` / `SQUASH` / `REBASE` → our lowercase method ids.
    policy.default_method = v
        .get("viewerDefaultMergeMethod")
        .and_then(|m| m.as_str())
        .map(|m| m.to_ascii_lowercase())
        .filter(|m| matches!(m.as_str(), "merge" | "squash" | "rebase"));
}

/// Fold the REST repository object into the policy — auto-merge is the one
/// field only REST exposes. Pure.
fn apply_repo_rest(policy: &mut MergePolicy, v: &serde_json::Value) {
    policy.auto_merge_allowed = v
        .get("allow_auto_merge")
        .and_then(|b| b.as_bool())
        .unwrap_or(false);
}

/// Fold a `/rules/branches/{branch}` response into the policy. Pure so the
/// ruleset shapes we care about are unit-tested without a network.
fn apply_branch_rules(policy: &mut MergePolicy, rules: &serde_json::Value) {
    let Some(rules) = rules.as_array() else {
        return;
    };
    policy.protected = !rules.is_empty();
    for rule in rules {
        let params = rule.get("parameters");
        match rule.get("type").and_then(|t| t.as_str()).unwrap_or("") {
            "pull_request" => {
                let Some(p) = params else { continue };
                policy.required_approvals = p
                    .get("required_approving_review_count")
                    .and_then(|n| n.as_u64())
                    .unwrap_or(0);
                policy.requires_thread_resolution = p
                    .get("required_review_thread_resolution")
                    .and_then(|b| b.as_bool())
                    .unwrap_or(false);
                policy.dismisses_stale_reviews = p
                    .get("dismiss_stale_reviews_on_push")
                    .and_then(|b| b.as_bool())
                    .unwrap_or(false);
                // Absent = the rule doesn't restrict methods; an explicit empty
                // list would mean "none", so only intersect when it's present.
                if let Some(allowed) = p.get("allowed_merge_methods").and_then(|a| a.as_array()) {
                    let allowed: Vec<String> = allowed
                        .iter()
                        .filter_map(|m| m.as_str())
                        .map(|m| m.to_ascii_lowercase())
                        .collect();
                    policy.allowed_methods.retain(|m| allowed.contains(m));
                }
            }
            "required_status_checks" => {
                let Some(p) = params else { continue };
                if let Some(checks) = p.get("required_status_checks").and_then(|a| a.as_array()) {
                    policy.required_checks = checks
                        .iter()
                        .filter_map(|c| c.get("context").and_then(|s| s.as_str()))
                        .map(str::to_string)
                        .collect();
                }
            }
            _ => {}
        }
    }
}

/// The PR's live mergeability. Deliberately a **separate, best-effort** call
/// rather than extra fields on `PR_DETAIL_FIELDS`: `mergeStateStatus` isn't
/// available on every gh/GHES, and one unknown field makes gh reject the whole
/// request — which is what once left the PR detail stuck loading. Isolated here,
/// a failure costs only the merge hints.
async fn merge_state(worktree_path: &str, number: &str) -> Option<MergeState> {
    let v = gh_json(
        Some(worktree_path),
        &[
            "pr",
            "view",
            number,
            "--json",
            "mergeStateStatus,mergeable,autoMergeRequest,headRefOid",
        ],
    )
    .await
    .ok()?;
    Some(merge_state_from_json(&v))
}

/// Map the merge-state probe's JSON into a [`MergeState`]. Pure.
fn merge_state_from_json(v: &serde_json::Value) -> MergeState {
    MergeState {
        status: opt_str_field(v, "mergeStateStatus").unwrap_or_else(|| "UNKNOWN".to_string()),
        mergeable: opt_str_field(v, "mergeable"),
        auto_merge_enabled: v
            .get("autoMergeRequest")
            .map(|a| !a.is_null())
            .unwrap_or(false),
        head_oid: opt_str_field(v, "headRefOid"),
    }
}

/// The repo's labels (`gh label list`). Best-effort: a repo with none, or a gh
/// that can't list them, yields an empty picker rather than an error.
pub async fn labels(worktree_path: &str) -> Result<Vec<Label>, AppError> {
    let v = gh_json(
        Some(worktree_path),
        &["label", "list", "--json", "name,color", "--limit", "100"],
    )
    .await?;
    Ok(labels_from_json(&v))
}

/// Map a `gh label list --json name,color` array into [`Label`]s. Pure.
fn labels_from_json(v: &serde_json::Value) -> Vec<Label> {
    v.as_array()
        .map(|rows| {
            rows.iter()
                .map(|r| Label {
                    name: str_field(r, "name"),
                    color: str_field(r, "color"),
                })
                .filter(|l| !l.name.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

/// Logins that can be assigned to an issue/PR in this repo.
pub async fn assignees(worktree_path: &str) -> Result<Vec<String>, AppError> {
    let v = gh_json(
        Some(worktree_path),
        &["api", "repos/{owner}/{repo}/assignees"],
    )
    .await?;
    Ok(v.as_array()
        .map(|rows| {
            rows.iter()
                .filter_map(|r| r.get("login").and_then(|l| l.as_str()))
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default())
}

/// Request reviews from `logins` (`gh pr edit --add-reviewer`).
pub async fn pr_add_reviewers(
    worktree_path: &str,
    number: &str,
    logins: &[String],
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    if logins.is_empty() {
        return Err(AppError::Invalid("no reviewers given".to_string()));
    }
    let mut args: Vec<String> = vec!["pr".into(), "edit".into(), number];
    for login in logins {
        args.push("--add-reviewer".into());
        args.push(validate_arg_value("reviewer", login)?);
    }
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    gh(Some(worktree_path), &arg_refs).await.map(|_| ())
}

/// Edit a PR's title and/or body (`gh pr edit`). Empty fields are left untouched,
/// so this can't blank a body by accident.
pub async fn pr_edit(
    worktree_path: &str,
    number: &str,
    title: Option<&str>,
    body: Option<&str>,
) -> Result<(), AppError> {
    edit_item(worktree_path, "pr", number, title, body).await
}

/// Edit an issue's title and/or body (`gh issue edit`).
pub async fn issue_edit(
    worktree_path: &str,
    number: &str,
    title: Option<&str>,
    body: Option<&str>,
) -> Result<(), AppError> {
    edit_item(worktree_path, "issue", number, title, body).await
}

/// Shared `gh <pr|issue> edit` runner — the two differ only in the noun.
async fn edit_item(
    worktree_path: &str,
    kind: &str,
    number: &str,
    title: Option<&str>,
    body: Option<&str>,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let title = title.map(str::trim).filter(|s| !s.is_empty());
    // A body may legitimately be cleared, so — unlike the title — only `None`
    // means "leave it alone"; an empty string is an explicit blank.
    let mut args: Vec<String> = vec![kind.into(), "edit".into(), number];
    if let Some(t) = title {
        args.push("--title".into());
        args.push(t.into());
    }
    if let Some(b) = body {
        args.push("--body".into());
        args.push(b.into());
    }
    if args.len() == 3 {
        return Err(AppError::Invalid("nothing to edit".to_string()));
    }
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    gh(Some(worktree_path), &arg_refs).await.map(|_| ())
}

/// Bring a PR's branch up to date with its base (`gh pr update-branch`), the fix
/// for a `BEHIND` merge state. `rebase` rebases instead of merging the base in.
pub async fn pr_update_branch(
    worktree_path: &str,
    number: &str,
    rebase: bool,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let mut args = vec!["pr", "update-branch", &number];
    if rebase {
        args.push("--rebase");
    }
    gh(Some(worktree_path), &args).await.map(|_| ())
}

/// Take a PR out of draft (`gh pr ready`), or put it back with `undo`. Without
/// this a draft opened from here could only be un-drafted on github.com.
pub async fn pr_ready(worktree_path: &str, number: &str, undo: bool) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let mut args = vec!["pr", "ready", &number];
    if undo {
        args.push("--undo");
    }
    gh(Some(worktree_path), &args).await.map(|_| ())
}

/// Turn off a PR's armed auto-merge (`gh pr merge --disable-auto`). Its own call
/// because `--disable-auto` takes no merge method — it's the inverse of `--auto`,
/// not a variation of a merge.
pub async fn pr_disable_auto_merge(worktree_path: &str, number: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    gh(
        Some(worktree_path),
        &["pr", "merge", &number, "--disable-auto"],
    )
    .await
    .map(|_| ())
}

/// Merge a PR (or arm auto-merge for it).
pub async fn pr_merge(
    worktree_path: &str,
    number: &str,
    opts: MergeOptions,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let flag = match opts.method.as_str() {
        "merge" => "--merge",
        "squash" => "--squash",
        "rebase" => "--rebase",
        other => return Err(AppError::Invalid(format!("unknown merge method: {other}"))),
    };
    // gh rejects the combination outright; catching it here names the conflict.
    if opts.auto && opts.admin {
        return Err(AppError::Invalid(
            "auto-merge and administrator bypass can't be combined".to_string(),
        ));
    }
    let mut args = vec!["pr", "merge", &number, flag];
    if opts.delete_branch {
        args.push("--delete-branch");
    }
    if opts.auto {
        args.push("--auto");
    }
    if opts.admin {
        args.push("--admin");
    }
    let head = opts
        .match_head_commit
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    if let Some(head) = head {
        args.push("--match-head-commit");
        args.push(head);
    }
    gh(Some(worktree_path), &args).await.map(|_| ())
}

/// Where PR `number`'s head lives, so its worktree can track it: the head
/// branch, and — for a PR from a fork — the fork's clone URL in the same
/// scheme as `origin`. `can_push` is false for a fork that does not let
/// maintainers push.
pub async fn checkout_source(
    worktree_path: &str,
    repo: &RemoteRepository,
    origin_url: &str,
    number: &str,
) -> Result<CheckoutSource, AppError> {
    let number = validate_number(number)?;
    let v = gh_json(
        Some(worktree_path),
        &["pr", "view", &number, "--json", PR_HEAD_FIELDS],
    )
    .await?;
    Ok(checkout_source_from_json(&v, repo, origin_url))
}

/// Map the PR head probe into a [`CheckoutSource`]. Pure.
fn checkout_source_from_json(
    v: &serde_json::Value,
    repo: &RemoteRepository,
    origin_url: &str,
) -> CheckoutSource {
    let head_branch = str_field(v, "headRefName");
    let cross = v
        .get("isCrossRepository")
        .and_then(|b| b.as_bool())
        .unwrap_or(false);
    if !cross {
        return CheckoutSource {
            head_branch,
            same_repository: true,
            fork_url: None,
            fork_owner: None,
            can_push: true,
        };
    }
    let owner = login_field(v, "headRepositoryOwner");
    let name = v
        .get("headRepository")
        .and_then(|r| r.get("name"))
        .and_then(|n| n.as_str())
        .map(str::to_string);
    let fork_url = match (&owner, &name) {
        (Some(owner), Some(name)) => Some(super::fork_clone_url(
            origin_url,
            &repo.host,
            &format!("{owner}/{name}"),
        )),
        _ => None,
    };
    CheckoutSource {
        head_branch,
        same_repository: false,
        fork_url,
        fork_owner: owner,
        can_push: v
            .get("maintainerCanModify")
            .and_then(|b| b.as_bool())
            .unwrap_or(false),
    }
}

/// Unresolved review threads to hand to an agent: at most
/// [`super::THREAD_LIMIT`] threads with their first comments, newest code
/// first as GitHub orders them. One GraphQL read (`gh api graphql`), because
/// thread resolution exists only there.
pub async fn review_threads(
    worktree_path: &str,
    repo: &RemoteRepository,
    number: &str,
) -> Result<Vec<ReviewThread>, AppError> {
    let number = validate_number(number)?;
    const QUERY: &str = "query($owner:String!,$name:String!,$number:Int!){\
        repository(owner:$owner,name:$name){pullRequest(number:$number){\
        reviewThreads(first:100){nodes{id isResolved isOutdated path line originalLine \
        comments(first:5){nodes{author{login} body createdAt url}}}}}}}";
    let owner = format!("owner={}", repo.namespace);
    let name = format!("name={}", repo.name);
    let num = format!("number={number}");
    let query = format!("query={QUERY}");
    let v = gh_json(
        Some(worktree_path),
        &[
            "api",
            "graphql",
            "--hostname",
            &repo.host,
            "-f",
            &query,
            "-f",
            &owner,
            "-f",
            &name,
            "-F",
            &num,
        ],
    )
    .await?;
    Ok(review_threads_from_json(&v))
}

/// Map the review-threads GraphQL answer into unresolved [`ReviewThread`]s.
/// Pure.
fn review_threads_from_json(v: &serde_json::Value) -> Vec<ReviewThread> {
    let nodes = v
        .pointer("/data/repository/pullRequest/reviewThreads/nodes")
        .and_then(|n| n.as_array());
    let Some(nodes) = nodes else {
        return Vec::new();
    };
    nodes
        .iter()
        .filter(|t| t.get("isResolved").and_then(|b| b.as_bool()) != Some(true))
        .take(super::THREAD_LIMIT)
        .map(|t| {
            let comments: Vec<&serde_json::Value> = t
                .pointer("/comments/nodes")
                .and_then(|c| c.as_array())
                .map(|c| c.iter().collect())
                .unwrap_or_default();
            ReviewThread {
                id: str_field(t, "id"),
                path: opt_str_field(t, "path"),
                line: t
                    .get("line")
                    .and_then(|n| n.as_u64())
                    .or_else(|| t.get("originalLine").and_then(|n| n.as_u64())),
                outdated: t
                    .get("isOutdated")
                    .and_then(|b| b.as_bool())
                    .unwrap_or(false),
                url: comments.first().and_then(|c| opt_str_field(c, "url")),
                comments: comments
                    .iter()
                    .map(|c| ItemComment {
                        author: login_field(c, "author"),
                        body: str_field(c, "body"),
                        created_at: opt_str_field(c, "createdAt"),
                    })
                    .collect(),
            }
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

/// List issues for a repo.
pub async fn issue_list(
    worktree_path: &str,
    state: &str,
    search: Option<&str>,
    limit: u32,
) -> Result<Vec<WorkItemListItem>, AppError> {
    let limit = limit.clamp(1, 100).to_string();
    let state = normalize_state(state);
    let mut args = vec![
        "issue",
        "list",
        "--json",
        ISSUE_LIST_FIELDS,
        "--state",
        state,
        "--limit",
        &limit,
    ];
    if let Some(s) = search.map(str::trim).filter(|s| !s.is_empty()) {
        args.push("--search");
        args.push(s);
    }
    let v = gh_json(Some(worktree_path), &args).await?;
    Ok(v.as_array()
        .map(|arr| arr.iter().map(issue_list_item_from_json).collect())
        .unwrap_or_default())
}

/// Map a `gh issue list --json` row into an [`IssueListItem`]. Pure.
fn issue_list_item_from_json(i: &serde_json::Value) -> WorkItemListItem {
    WorkItemListItem {
        number: i.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
        title: str_field(i, "title"),
        state: str_field(i, "state"),
        url: str_field(i, "url"),
        author: login_field(i, "author"),
        labels: name_list(i, "labels"),
        assignees: login_list(i, "assignees"),
        updated_at: opt_str_field(i, "updatedAt"),
        comments: comment_count(i.get("comments")),
    }
}

/// Fetch full detail for one issue.
pub async fn issue_view(worktree_path: &str, number: &str) -> Result<WorkItemDetail, AppError> {
    let number = validate_number(number)?;
    let v = gh_json(
        Some(worktree_path),
        &["issue", "view", &number, "--json", ISSUE_DETAIL_FIELDS],
    )
    .await?;
    Ok(issue_detail_from_json(&v))
}

/// Map a `gh issue view --json` object into an [`IssueDetail`]. Pure.
fn issue_detail_from_json(v: &serde_json::Value) -> WorkItemDetail {
    WorkItemDetail {
        number: v.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
        title: str_field(v, "title"),
        body: str_field(v, "body"),
        state: str_field(v, "state"),
        url: str_field(v, "url"),
        author: login_field(v, "author"),
        labels: name_list(v, "labels"),
        assignees: login_list(v, "assignees"),
        created_at: opt_str_field(v, "createdAt"),
        updated_at: opt_str_field(v, "updatedAt"),
        comments: comments_from_json(v.get("comments")),
    }
}

/// Fetch the **timeline** of a PR or issue — GitHub's Timeline Events API. Since a
/// PR *is* an issue in the REST API, one endpoint serves both:
/// `GET /repos/{owner}/{repo}/issues/{n}/timeline`. `gh api` fills the
/// `{owner}`/`{repo}` placeholders from the repo at `worktree_path`, and
/// `--paginate` merges every page into a single JSON array. Events are returned
/// oldest-first (already the API's order) and normalized into `TimelineEvent`s;
/// unrecognized event kinds are dropped rather than shown as noise.
pub async fn pr_timeline(
    worktree_path: &str,
    number: &str,
) -> Result<Vec<TimelineEvent>, AppError> {
    let number = validate_number(number)?;
    let path = format!("repos/{{owner}}/{{repo}}/issues/{number}/timeline");
    let v = gh_json(
        Some(worktree_path),
        &["api", &path, "--paginate", "--cache", "20s"],
    )
    .await?;
    Ok(timeline_events_from_json(&v))
}

/// Normalize the Timeline Events API array into rendered `TimelineEvent`s,
/// skipping kinds we don't surface.
fn timeline_events_from_json(v: &serde_json::Value) -> Vec<TimelineEvent> {
    v.as_array()
        .map(|arr| arr.iter().filter_map(map_timeline_event).collect())
        .unwrap_or_default()
}

/// Map one raw timeline event object to a `TimelineEvent`, or `None` to drop it.
fn map_timeline_event(e: &serde_json::Value) -> Option<TimelineEvent> {
    let event = str_field(e, "event");
    // The actor is `actor.login` for most events, `user.login` for comments/reviews,
    // and the git author name for commits.
    let actor = login_field(e, "actor")
        .or_else(|| login_field(e, "user"))
        .or_else(|| {
            e.get("author")
                .and_then(|a| a.get("name"))
                .and_then(|s| s.as_str())
                .filter(|s| !s.is_empty())
                .map(str::to_string)
        });
    // Timestamp: `created_at` for most, `submitted_at` for reviews, the git author
    // date for commits.
    let created_at = opt_str_field(e, "created_at")
        .or_else(|| opt_str_field(e, "submitted_at"))
        .or_else(|| {
            e.get("author")
                .and_then(|a| a.get("date"))
                .and_then(|s| s.as_str())
                .filter(|s| !s.is_empty())
                .map(str::to_string)
        });

    let mut ev = TimelineEvent {
        event: event.clone(),
        actor,
        created_at,
        body: None,
        state: None,
        label: None,
        label_color: None,
        commit_sha: None,
        commit_message: None,
        subject: None,
        ref_number: None,
        verified: None,
    };

    match event.as_str() {
        "commented" => {
            ev.body = opt_str_field(e, "body");
        }
        "reviewed" => {
            // Drop empty "commented" reviews (a review with no verdict and no text is
            // pure noise). Verdicts arrive lowercase here; uppercase for parity with
            // `pr view --json reviews` and the `github.review.*` labels.
            let state = str_field(e, "state").to_uppercase();
            let body = opt_str_field(e, "body");
            if state == "COMMENTED" && body.as_deref().map(str::trim).unwrap_or("").is_empty() {
                return None;
            }
            ev.state = Some(state);
            ev.body = body;
        }
        "committed" => {
            ev.commit_sha = opt_str_field(e, "sha").map(|s| s.chars().take(7).collect());
            ev.commit_message = e
                .get("message")
                .and_then(|s| s.as_str())
                .map(|m| m.lines().next().unwrap_or("").to_string());
            ev.verified = e
                .get("verification")
                .and_then(|v| v.get("verified"))
                .and_then(|b| b.as_bool());
        }
        "labeled" | "unlabeled" => {
            ev.label = e
                .get("label")
                .and_then(|l| l.get("name"))
                .and_then(|s| s.as_str())
                .map(str::to_string);
            ev.label_color = e
                .get("label")
                .and_then(|l| l.get("color"))
                .and_then(|s| s.as_str())
                .filter(|s| !s.is_empty())
                .map(str::to_string);
        }
        "assigned" | "unassigned" => {
            ev.subject = login_field(e, "assignee");
        }
        "review_requested" | "review_request_removed" => {
            ev.subject = login_field(e, "requested_reviewer").or_else(|| {
                e.get("requested_team")
                    .and_then(|t| t.get("name"))
                    .and_then(|s| s.as_str())
                    .map(str::to_string)
            });
        }
        "renamed" => {
            ev.subject = e
                .get("rename")
                .and_then(|r| r.get("to"))
                .and_then(|s| s.as_str())
                .map(str::to_string);
        }
        "milestoned" | "demilestoned" => {
            ev.subject = e
                .get("milestone")
                .and_then(|m| m.get("title"))
                .and_then(|s| s.as_str())
                .map(str::to_string);
        }
        "cross-referenced" => {
            let issue = e.get("source").and_then(|s| s.get("issue"));
            ev.subject = issue
                .and_then(|i| i.get("title"))
                .and_then(|s| s.as_str())
                .map(str::to_string);
            ev.ref_number = issue.and_then(|i| i.get("number")).and_then(|n| n.as_i64());
        }
        "merged" | "referenced" => {
            ev.commit_sha = opt_str_field(e, "commit_id").map(|s| s.chars().take(7).collect());
        }
        // Rendered with just actor + verb + time.
        "closed"
        | "reopened"
        | "head_ref_force_pushed"
        | "head_ref_deleted"
        | "head_ref_restored"
        | "ready_for_review"
        | "convert_to_draft"
        | "locked"
        | "unlocked"
        | "pinned"
        | "unpinned" => {}
        // Everything else (subscribed, mentioned, …) is noise — drop it.
        _ => return None,
    }
    Some(ev)
}

/// Close an issue (`gh issue close <n>`).
pub async fn issue_close(worktree_path: &str, number: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    gh(Some(worktree_path), &["issue", "close", &number])
        .await
        .map(|_| ())
}

/// Reopen a closed issue (`gh issue reopen <n>`).
pub async fn issue_reopen(worktree_path: &str, number: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    gh(Some(worktree_path), &["issue", "reopen", &number])
        .await
        .map(|_| ())
}

/// Post a comment on an issue (`gh issue comment <n> --body`).
pub async fn issue_comment(worktree_path: &str, number: &str, body: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let body = body.trim();
    if body.is_empty() {
        return Err(AppError::Invalid("a comment body is required".to_string()));
    }
    gh(
        Some(worktree_path),
        &["issue", "comment", &number, "--body", body],
    )
    .await
    .map(|_| ())
}

/// Create + link a branch for an issue (`gh issue develop <n> --name <branch>`).
/// The worktree is materialized by the caller (`commands::source_work_item_develop`).
pub async fn issue_develop(
    worktree_path: &str,
    number: &str,
    branch: &str,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    gh(
        Some(worktree_path),
        &["issue", "develop", &number, "--name", branch],
    )
    .await
    .map(|_| ())
}

/// Create an issue, optionally labeled and assigned. Returns the new issue's URL.
pub async fn issue_create(
    worktree_path: &str,
    title: &str,
    body: &str,
    labels: &[String],
    assignees: &[String],
) -> Result<String, AppError> {
    let title = title.trim();
    if title.is_empty() {
        return Err(AppError::Invalid("an issue title is required".to_string()));
    }
    let mut args: Vec<String> = vec![
        "issue".into(),
        "create".into(),
        "--title".into(),
        title.into(),
        "--body".into(),
        body.into(),
    ];
    for label in labels {
        args.push("--label".into());
        args.push(validate_arg_value("label", label)?);
    }
    for who in assignees {
        args.push("--assignee".into());
        args.push(validate_arg_value("assignee", who)?);
    }
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    gh(Some(worktree_path), &arg_refs).await
}

// ---------------------------------------------------------------------------
// Actions / workflow runs
// ---------------------------------------------------------------------------

/// List recent workflow runs (optionally filtered to a branch).
pub async fn run_list(
    worktree_path: &str,
    branch: Option<&str>,
    limit: u32,
) -> Result<Vec<PipelineRun>, AppError> {
    let limit = limit.clamp(1, 100).to_string();
    let mut args = vec!["run", "list", "--json", RUN_LIST_FIELDS, "--limit", &limit];
    if let Some(b) = branch.map(str::trim).filter(|s| !s.is_empty()) {
        args.push("--branch");
        args.push(b);
    }
    let v = gh_json(Some(worktree_path), &args).await?;
    Ok(v.as_array()
        .map(|arr| arr.iter().map(run_list_item_from_json).collect())
        .unwrap_or_default())
}

/// Map a `gh run list --json` row into a [`RunListItem`]. Pure. An in-progress
/// run really arrives with `"conclusion": ""` (observed live), which
/// `opt_str_field` folds to `None`.
fn run_list_item_from_json(r: &serde_json::Value) -> PipelineRun {
    PipelineRun {
        id: r.get("databaseId").and_then(|n| n.as_u64()).unwrap_or(0),
        name: str_field(r, "name"),
        title: str_field(r, "displayTitle"),
        status: str_field(r, "status"),
        conclusion: opt_str_field(r, "conclusion"),
        branch: opt_str_field(r, "headBranch"),
        workflow: opt_str_field(r, "workflowName"),
        event: opt_str_field(r, "event"),
        created_at: opt_str_field(r, "createdAt"),
        url: str_field(r, "url"),
    }
}

/// The plain-text log of a workflow run (`gh run view <id> --log`). Large; the
/// frontend renders it terminal-style. Failed-only via [`run_log`] with `failed`.
pub async fn run_log(worktree_path: &str, run_id: &str, failed: bool) -> Result<String, AppError> {
    let run_id = validate_number(run_id)?;
    let mut args = vec!["run", "view", &run_id, "--log"];
    if failed {
        args.push("--log-failed");
    }
    gh(Some(worktree_path), &args).await
}

/// Re-run a workflow run (`--failed` re-runs only failed jobs).
pub async fn run_rerun(worktree_path: &str, run_id: &str, failed: bool) -> Result<(), AppError> {
    let run_id = validate_number(run_id)?;
    let mut args = vec!["run", "rerun", &run_id];
    if failed {
        args.push("--failed");
    }
    gh(Some(worktree_path), &args).await.map(|_| ())
}

/// Cancel an in-progress workflow run.
pub async fn run_cancel(worktree_path: &str, run_id: &str) -> Result<(), AppError> {
    let run_id = validate_number(run_id)?;
    gh(Some(worktree_path), &["run", "cancel", &run_id])
        .await
        .map(|_| ())
}

// ---------------------------------------------------------------------------
// Rate limit + notifications (via `gh api`)
// ---------------------------------------------------------------------------

/// Read the authenticated core REST rate limit (`gh api rate_limit`). This
/// endpoint doesn't count against the limit.
pub async fn rate_limit() -> Result<RateLimit, AppError> {
    let v = gh_json(None, &["api", "rate_limit"]).await?;
    rate_limit_from_json(&v)
}

/// Extract the core window from a `rate_limit` response. Pure.
fn rate_limit_from_json(v: &serde_json::Value) -> Result<RateLimit, AppError> {
    let core = v
        .get("resources")
        .and_then(|r| r.get("core"))
        .ok_or_else(|| AppError::Source("rate_limit response missing core".to_string()))?;
    Ok(RateLimit {
        limit: core.get("limit").and_then(|n| n.as_u64()).unwrap_or(0),
        remaining: core.get("remaining").and_then(|n| n.as_u64()).unwrap_or(0),
        used: core.get("used").and_then(|n| n.as_u64()).unwrap_or(0),
        reset: core.get("reset").and_then(|n| n.as_i64()).unwrap_or(0),
    })
}

/// The count of unread notifications (`gh api notifications`), for the status-bar
/// badge. Best-effort: a short-circuited `--jq length` keeps the payload tiny.
pub async fn notifications_count() -> Result<u64, AppError> {
    let out = gh(
        None,
        &["api", "notifications", "--jq", "length", "--cache", "60s"],
    )
    .await?;
    Ok(out.trim().parse().unwrap_or(0))
}

// ---------------------------------------------------------------------------
// Clone
// ---------------------------------------------------------------------------

/// Clone a GitHub repo (`gh repo clone <repo> <dest>`) so it can be added as a
/// project. `repo` may be `owner/name` or a full URL. Missing parent directories
/// are created so the default home/uxnan destination works on first use. The
/// object filter keeps full history while downloading file contents only when a
/// checkout needs them. Returns the destination path.
pub async fn clone(repo: &str, dest: &str) -> Result<String, AppError> {
    let repo = repo.trim();
    if repo.is_empty() {
        return Err(AppError::Invalid("a repo is required".to_string()));
    }
    prepare_clone_parent(dest)?;
    GH.run(None, &clone_args(repo, dest), GH_CLONE_TIMEOUT)
        .await?;
    Ok(dest.to_string())
}

fn clone_args<'a>(repo: &'a str, dest: &'a str) -> [&'a str; 6] {
    ["repo", "clone", repo, dest, "--", "--filter=blob:none"]
}

fn prepare_clone_parent(dest: &str) -> Result<(), AppError> {
    let destination = Path::new(dest.trim());
    if destination.as_os_str().is_empty() {
        return Err(AppError::Invalid("a destination is required".to_string()));
    }
    if let Some(parent) = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
    {
        std::fs::create_dir_all(parent)?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// small JSON helpers
// ---------------------------------------------------------------------------

fn str_field(v: &serde_json::Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

fn opt_str_field(v: &serde_json::Value, key: &str) -> Option<String> {
    v.get(key)
        .and_then(|x| x.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

/// The `login` of a nested `{ "author": { "login": … } }` object.
fn login_field(v: &serde_json::Value, key: &str) -> Option<String> {
    v.get(key)
        .and_then(|o| o.get("login"))
        .and_then(|x| x.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

/// The `name`s of a `[{ "name": … }]` array (labels).
fn name_list(v: &serde_json::Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|e| e.get("name").and_then(|n| n.as_str()).map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

/// The `login`s of a `[{ "login": … }]` array (assignees).
fn login_list(v: &serde_json::Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|e| e.get("login").and_then(|n| n.as_str()).map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

/// `gh issue list` returns `comments` as an array; count it.
fn comment_count(v: Option<&serde_json::Value>) -> u64 {
    v.and_then(|c| c.as_array())
        .map(|a| a.len() as u64)
        .unwrap_or(0)
}

/// Normalize a UI state filter to a `gh` `--state` value.
fn normalize_state(state: &str) -> &'static str {
    match state.trim().to_ascii_lowercase().as_str() {
        "closed" => "closed",
        "merged" => "merged",
        "all" => "all",
        _ => "open",
    }
}

/// Contract tests: the same parsers, fed **captured real `gh` output** frozen
/// under `tests/fixtures/github/` (see `scripts/github/capture-fixtures.mjs`).
/// In their own file so this one stays about production code.
#[cfg(test)]
mod fixture_tests;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clone_parent_is_created_for_a_first_run_destination() {
        let root = tempfile::tempdir().unwrap();
        let destination = root.path().join("uxnan").join("sample");

        prepare_clone_parent(destination.to_str().unwrap()).unwrap();

        assert!(root.path().join("uxnan").is_dir());
        assert!(!destination.exists());
        assert!(prepare_clone_parent("").is_err());
    }

    #[test]
    fn clone_keeps_history_and_defers_file_objects() {
        assert_eq!(
            clone_args("owner/sample", "C:/projects/sample"),
            [
                "repo",
                "clone",
                "owner/sample",
                "C:/projects/sample",
                "--",
                "--filter=blob:none"
            ]
        );
    }

    /// A ruleset shaped like the one really guarding `main` on this repo: a
    /// `pull_request` rule that requires a review, demands resolved threads, and
    /// allows only merge+squash (so rebase must disappear even though the repo
    /// itself allows it).
    fn pull_request_ruleset() -> serde_json::Value {
        serde_json::json!([
            { "type": "deletion" },
            { "type": "non_fast_forward" },
            {
                "type": "pull_request",
                "parameters": {
                    "required_approving_review_count": 1,
                    "dismiss_stale_reviews_on_push": true,
                    "required_review_thread_resolution": true,
                    "allowed_merge_methods": ["merge", "squash"]
                }
            }
        ])
    }

    #[test]
    fn branch_rules_intersect_merge_methods() {
        let mut policy = MergePolicy {
            allowed_methods: vec!["squash".into(), "merge".into(), "rebase".into()],
            ..MergePolicy::default()
        };
        apply_branch_rules(&mut policy, &pull_request_ruleset());
        // The repo allows rebase; the branch's ruleset does not — the stricter wins.
        assert_eq!(policy.allowed_methods, vec!["squash", "merge"]);
        assert!(policy.protected);
        assert_eq!(policy.required_approvals, 1);
        assert!(policy.requires_thread_resolution);
        assert!(policy.dismisses_stale_reviews);
    }

    #[test]
    fn branch_rules_without_method_restriction_leave_methods_alone() {
        // A pull_request rule that doesn't mention allowed_merge_methods restricts
        // reviews only — it must not be read as "no method is allowed".
        let rules = serde_json::json!([
            { "type": "pull_request", "parameters": { "required_approving_review_count": 2 } }
        ]);
        let mut policy = MergePolicy::default();
        let before = policy.allowed_methods.clone();
        apply_branch_rules(&mut policy, &rules);
        assert_eq!(policy.allowed_methods, before);
        assert_eq!(policy.required_approvals, 2);
        assert!(policy.protected);
    }

    #[test]
    fn empty_rules_means_unprotected() {
        let mut policy = MergePolicy::default();
        apply_branch_rules(&mut policy, &serde_json::json!([]));
        assert!(!policy.protected);
        assert_eq!(policy.required_approvals, 0);
    }

    #[test]
    fn branch_rules_collect_required_checks() {
        let rules = serde_json::json!([
            {
                "type": "required_status_checks",
                "parameters": {
                    "required_status_checks": [
                        { "context": "build" },
                        { "context": "test" }
                    ]
                }
            }
        ]);
        let mut policy = MergePolicy::default();
        apply_branch_rules(&mut policy, &rules);
        assert_eq!(policy.required_checks, vec!["build", "test"]);
    }

    #[test]
    fn parse_auth_status_current_gh_shape() {
        let out = "github.com\n  \u{2713} Logged in to github.com account luisgamas (keyring)\n  \
                   - Active account: true\n  - Git operations protocol: https\n  \
                   - Token: gho_************************************\n  \
                   - Token scopes: 'gist', 'read:org', 'repo', 'workflow'\n";
        let parsed = parse_auth_status(out).unwrap();
        assert_eq!(parsed.host, "github.com");
        assert_eq!(parsed.login, "luisgamas");
        assert_eq!(parsed.scopes, vec!["gist", "read:org", "repo", "workflow"]);
    }

    #[test]
    fn parse_auth_status_older_as_shape() {
        let out = "  \u{2713} Logged in to github.com as octocat (oauth_token)\n  \
                   \u{2713} Token scopes: repo, workflow\n";
        let parsed = parse_auth_status(out).unwrap();
        assert_eq!(parsed.host, "github.com");
        assert_eq!(parsed.login, "octocat");
        assert_eq!(parsed.scopes, vec!["repo", "workflow"]);
    }

    #[test]
    fn parse_auth_status_logged_out_is_none() {
        let out = "You are not logged into any GitHub hosts. Run gh auth login to authenticate.\n";
        assert!(parse_auth_status(out).is_none());
    }

    #[test]
    fn parse_auth_status_json_signed_out_and_unsupported() {
        // `--json` always exits 0; logged out is an empty hosts map.
        assert_eq!(
            parse_auth_status_json(r#"{"hosts":{}}"#),
            JsonAuthProbe::SignedOut
        );
        // An account with auth trouble is not a sign-in.
        assert_eq!(
            parse_auth_status_json(
                r#"{"hosts":{"github.com":[{"state":"error","active":true,"host":"github.com","login":"x"}]}}"#
            ),
            JsonAuthProbe::SignedOut
        );
        // A gh too old for `--json hosts` prints an error, not JSON → fall back
        // to the prose parser instead of misreading it as signed out.
        assert_eq!(
            parse_auth_status_json("unknown flag: --json\n"),
            JsonAuthProbe::Unsupported
        );
    }

    #[test]
    fn parse_auth_status_json_prefers_the_active_account() {
        let out = r#"{"hosts":{"github.com":[
            {"state":"success","active":false,"host":"github.com","login":"other","scopes":"repo"},
            {"state":"success","active":true,"host":"github.com","login":"main","scopes":"gist, repo"}
        ]}}"#;
        match parse_auth_status_json(out) {
            JsonAuthProbe::SignedIn(auth) => {
                assert_eq!(auth.login, "main");
                assert_eq!(auth.host, "github.com");
                assert_eq!(auth.scopes, vec!["gist", "repo"]);
            }
            other => panic!("expected SignedIn, got {other:?}"),
        }
    }

    #[test]
    fn classify_check_buckets() {
        let pass = serde_json::json!({"status":"COMPLETED","conclusion":"SUCCESS"});
        let fail = serde_json::json!({"status":"COMPLETED","conclusion":"FAILURE"});
        let pending = serde_json::json!({"status":"IN_PROGRESS"});
        let skip = serde_json::json!({"status":"COMPLETED","conclusion":"SKIPPED"});
        let ctx_ok = serde_json::json!({"state":"SUCCESS","context":"ci"});
        let ctx_pending = serde_json::json!({"state":"PENDING","context":"ci"});
        assert_eq!(classify_check(&pass), "pass");
        assert_eq!(classify_check(&fail), "fail");
        assert_eq!(classify_check(&pending), "pending");
        assert_eq!(classify_check(&skip), "skip");
        assert_eq!(classify_check(&ctx_ok), "pass");
        assert_eq!(classify_check(&ctx_pending), "pending");
    }

    #[test]
    fn check_summary_rolls_up() {
        let rollup = serde_json::json!([
            {"status":"COMPLETED","conclusion":"SUCCESS"},
            {"status":"COMPLETED","conclusion":"FAILURE"},
            {"status":"IN_PROGRESS"},
        ]);
        let s = check_summary_from_rollup(Some(&rollup));
        assert_eq!(s.total, 3);
        assert_eq!(s.passed, 1);
        assert_eq!(s.failed, 1);
        assert_eq!(s.pending, 1);
        assert_eq!(s.state, "failure");

        let all_good = serde_json::json!([{"status":"COMPLETED","conclusion":"SUCCESS"}]);
        assert_eq!(check_summary_from_rollup(Some(&all_good)).state, "success");
        assert_eq!(check_summary_from_rollup(None).state, "none");
    }

    #[test]
    fn normalize_state_maps() {
        assert_eq!(normalize_state("OPEN"), "open");
        assert_eq!(normalize_state("closed"), "closed");
        assert_eq!(normalize_state("merged"), "merged");
        assert_eq!(normalize_state("all"), "all");
        assert_eq!(normalize_state("garbage"), "open");
    }

    #[test]
    fn pr_summary_from_json_maps_fields() {
        let v = serde_json::json!({
            "number": 7, "title": "Fix", "state": "OPEN", "isDraft": false,
            "url": "https://x/7", "reviewDecision": "APPROVED", "mergeable": "MERGEABLE",
            "statusCheckRollup": [{"status":"COMPLETED","conclusion":"SUCCESS"}]
        });
        let s = pr_summary_from_json(&v);
        assert_eq!(s.number, 7);
        assert_eq!(s.title, "Fix");
        assert_eq!(s.review_decision.as_deref(), Some("APPROVED"));
        assert_eq!(s.checks.state, "success");
    }

    #[test]
    fn reviewers_from_json_reads_login_name_or_slug() {
        let v = serde_json::json!([
            { "login": "alice" },
            { "name": "Bob" },
            { "slug": "team/reviewers" },
            { "other": "ignored" },
        ]);
        let r = reviewers_from_json(Some(&v));
        assert_eq!(r, vec!["alice", "Bob", "team/reviewers"]);
        assert!(reviewers_from_json(None).is_empty());
    }

    #[test]
    fn reviews_from_json_drops_empty_commented() {
        let v = serde_json::json!([
            { "author": {"login": "alice"}, "state": "APPROVED", "body": "", "submittedAt": "2026-01-01T00:00:00Z" },
            { "author": {"login": "bob"}, "state": "COMMENTED", "body": "  ", "submittedAt": "2026-01-02T00:00:00Z" },
            { "author": {"login": "carol"}, "state": "COMMENTED", "body": "please fix", "submittedAt": "2026-01-03T00:00:00Z" },
        ]);
        let r = reviews_from_json(Some(&v));
        // The empty COMMENTED review is dropped; APPROVED (no body) and COMMENTED-with-body stay.
        assert_eq!(r.len(), 2);
        assert_eq!(r[0].author.as_deref(), Some("alice"));
        assert_eq!(r[0].state, "APPROVED");
        assert_eq!(r[1].author.as_deref(), Some("carol"));
        assert_eq!(r[1].body, "please fix");
    }

    #[test]
    fn comments_from_json_maps_fields() {
        let v = serde_json::json!([
            { "author": {"login": "alice"}, "body": "hi", "createdAt": "2026-01-01T00:00:00Z" },
        ]);
        let c = comments_from_json(Some(&v));
        assert_eq!(c.len(), 1);
        assert_eq!(c[0].author.as_deref(), Some("alice"));
        assert_eq!(c[0].body, "hi");
        assert_eq!(c[0].created_at.as_deref(), Some("2026-01-01T00:00:00Z"));
    }

    #[test]
    fn timeline_maps_kinds_and_drops_noise() {
        let v = serde_json::json!([
            { "event": "commented", "user": {"login": "alice"}, "body": "hi", "created_at": "2026-01-01T00:00:00Z" },
            { "event": "reviewed", "user": {"login": "bob"}, "state": "approved", "body": "", "submitted_at": "2026-01-02T00:00:00Z" },
            { "event": "reviewed", "user": {"login": "carol"}, "state": "commented", "body": "", "submitted_at": "2026-01-03T00:00:00Z" },
            { "event": "committed", "sha": "abc1234567", "message": "feat: thing\n\nbody", "author": {"name": "Dev", "date": "2026-01-04T00:00:00Z"}, "verification": {"verified": true} },
            { "event": "labeled", "actor": {"login": "alice"}, "label": {"name": "bug", "color": "d73a4a"}, "created_at": "2026-01-05T00:00:00Z" },
            { "event": "cross-referenced", "actor": {"login": "eve"}, "created_at": "2026-01-06T00:00:00Z", "source": {"issue": {"number": 42, "title": "Related"}} },
            { "event": "subscribed", "actor": {"login": "noise"}, "created_at": "2026-01-07T00:00:00Z" },
        ]);
        let t = timeline_events_from_json(&v);
        // The empty COMMENTED review and the `subscribed` noise are dropped → 5 kept.
        assert_eq!(t.len(), 5);

        assert_eq!(t[0].event, "commented");
        assert_eq!(t[0].actor.as_deref(), Some("alice"));
        assert_eq!(t[0].body.as_deref(), Some("hi"));

        assert_eq!(t[1].event, "reviewed");
        assert_eq!(t[1].state.as_deref(), Some("APPROVED")); // uppercased

        assert_eq!(t[2].event, "committed");
        assert_eq!(t[2].actor.as_deref(), Some("Dev")); // git author name
        assert_eq!(t[2].commit_sha.as_deref(), Some("abc1234")); // 7-char short
        assert_eq!(t[2].commit_message.as_deref(), Some("feat: thing")); // first line
        assert_eq!(t[2].created_at.as_deref(), Some("2026-01-04T00:00:00Z"));
        assert_eq!(t[2].verified, Some(true)); // from verification.verified

        assert_eq!(t[3].event, "labeled");
        assert_eq!(t[3].label.as_deref(), Some("bug"));
        assert_eq!(t[3].label_color.as_deref(), Some("d73a4a"));

        assert_eq!(t[4].event, "cross-referenced");
        assert_eq!(t[4].subject.as_deref(), Some("Related"));
        assert_eq!(t[4].ref_number, Some(42));
    }

    #[test]
    fn commits_from_json_takes_first_author() {
        let v = serde_json::json!([
            {
                "oid": "abc123",
                "messageHeadline": "feat: add thing",
                "authors": [{ "login": "alice" }, { "login": "bob" }],
                "committedDate": "2026-01-01T00:00:00Z",
            },
        ]);
        let c = commits_from_json(Some(&v));
        assert_eq!(c.len(), 1);
        assert_eq!(c[0].oid, "abc123");
        assert_eq!(c[0].message, "feat: add thing");
        assert_eq!(c[0].author.as_deref(), Some("alice"));
        assert_eq!(c[0].committed_at.as_deref(), Some("2026-01-01T00:00:00Z"));
    }

    #[test]
    fn work_item_kind_distinguishes_pull_requests_from_issues() {
        let pull_request = serde_json::json!({
            "number": 42,
            "pull_request": { "url": "https://api.github.com/repos/team/sample/pulls/42" }
        });
        let issue = serde_json::json!({ "number": 43, "title": "Improve the launcher" });

        assert_eq!(item_kind_from_json(&pull_request), ItemKind::Change);
        assert_eq!(item_kind_from_json(&issue), ItemKind::WorkItem);
    }

    fn sample_repo() -> RemoteRepository {
        super::super::remote::identity("github.com", "team/sample")
    }

    #[test]
    fn checkout_source_tracks_same_repo_branches_and_fork_heads() {
        let same = serde_json::json!({
            "headRefName": "feat/x", "isCrossRepository": false,
            "headRepository": {"name": "sample"}, "headRepositoryOwner": {"login": "team"},
            "maintainerCanModify": false
        });
        let src =
            checkout_source_from_json(&same, &sample_repo(), "git@github.com:team/sample.git");
        assert_eq!(src.head_branch, "feat/x");
        assert_eq!(src.fork_url, None);
        assert!(src.same_repository);
        assert!(src.can_push);

        let fork = serde_json::json!({
            "headRefName": "patch-1", "isCrossRepository": true,
            "headRepository": {"name": "sample-fork"}, "headRepositoryOwner": {"login": "alice"},
            "maintainerCanModify": true
        });
        let src =
            checkout_source_from_json(&fork, &sample_repo(), "git@github.com:team/sample.git");
        assert_eq!(
            src.fork_url.as_deref(),
            Some("git@github.com:alice/sample-fork.git")
        );
        assert_eq!(src.fork_owner.as_deref(), Some("alice"));
        assert!(!src.same_repository);
        assert!(src.can_push);
        let src =
            checkout_source_from_json(&fork, &sample_repo(), "https://github.com/team/sample.git");
        assert_eq!(
            src.fork_url.as_deref(),
            Some("https://github.com/alice/sample-fork.git")
        );

        let locked = serde_json::json!({
            "headRefName": "patch-2", "isCrossRepository": true,
            "headRepository": {"name": "sample"}, "headRepositoryOwner": {"login": "bob"},
            "maintainerCanModify": false
        });
        assert!(
            !checkout_source_from_json(&locked, &sample_repo(), "https://github.com/team/sample")
                .can_push
        );
    }

    #[test]
    fn review_threads_keep_only_unresolved_ones_with_their_anchor() {
        let v = serde_json::json!({"data": {"repository": {"pullRequest": {"reviewThreads": {"nodes": [
            {"id": "T1", "isResolved": false, "isOutdated": false, "path": "src/a.rs", "line": 12,
             "originalLine": 10, "comments": {"nodes": [
                {"author": {"login": "rev"}, "body": "Handle the None case", "createdAt": "2026-01-01T00:00:00Z",
                 "url": "https://github.com/team/sample/pull/7#discussion_r1"}]}},
            {"id": "T2", "isResolved": true, "isOutdated": false, "path": "src/b.rs", "line": 3,
             "comments": {"nodes": []}},
            {"id": "T3", "isResolved": false, "isOutdated": true, "path": "src/c.rs", "line": null,
             "originalLine": 40, "comments": {"nodes": [{"author": null, "body": "Old note"}]}}
        ]}}}}});
        let threads = review_threads_from_json(&v);
        assert_eq!(threads.len(), 2);
        assert_eq!(threads[0].path.as_deref(), Some("src/a.rs"));
        assert_eq!(threads[0].line, Some(12));
        assert_eq!(threads[0].comments[0].author.as_deref(), Some("rev"));
        assert_eq!(
            threads[0].url.as_deref(),
            Some("https://github.com/team/sample/pull/7#discussion_r1")
        );
        assert!(threads[1].outdated);
        assert_eq!(threads[1].line, Some(40));
        assert!(review_threads_from_json(&serde_json::json!({"data": null})).is_empty());
    }
}
