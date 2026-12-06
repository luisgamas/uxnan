//! GitLab adapter — the `glab`-CLI-backed implementation of the neutral source
//! domain (`super::model`). The screens never call this module: they call the
//! neutral commands, which dispatch here for a repository on gitlab.com or on
//! a self-hosted instance `glab` is signed in to.
//!
//! # Posture
//! - **`glab` owns the credentials.** Every read and write is a
//!   `glab api --hostname <host> <endpoint>` call through the shared runner
//!   (`super::cli`): GitLab's own REST API, answered as structured JSON, with
//!   the token kept by the CLI. Uxnan never reads, passes or prints a token
//!   (no `glab auth token`, no `--show-token`).
//! - **The host is always explicit.** Every call names the repository's
//!   instance with `--hostname`, runs outside any repository (the system temp
//!   directory) and ignores the host-selecting environment variables, so a
//!   self-hosted project never sends a request to the public host.
//! - **TLS is never weakened.** Verification is forced on for every call, even
//!   if the user's CLI configuration turned it off.
//! - **GitLab's semantics are kept, not mapped by analogy.** Merge requests
//!   are `!n`, drafts are the `Draft:` title prefix, approvals are not review
//!   verdicts, an update is a rebase, and there is no administrator bypass —
//!   [`capabilities`] says so and the UI never offers what is not here.

use std::{path::Path, time::Duration};

use serde_json::Value;

use super::cli::{validate_arg_value, validate_number, Cli, CLI_TIMEOUT};
use super::model::*;
use crate::error::AppError;

/// Cloning legitimately takes longer than an API-shaped request.
const GLAB_CLONE_TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// Pages of a merge request's diffs read at most (100 files each).
const MAX_DIFF_PAGES: u32 = 5;

/// Lines kept from the end of each job's log.
const LOG_TAIL_LINES: usize = 400;

/// Total size of an assembled pipeline log.
const LOG_MAX_BYTES: usize = 256 * 1024;

/// Jobs whose logs are read for one pipeline at most.
const LOG_MAX_JOBS: usize = 20;

/// Comments kept per review thread.
const THREAD_COMMENTS: usize = 5;

// ---------------------------------------------------------------------------
// glab runner
// ---------------------------------------------------------------------------

/// The GitLab CLI, non-interactive: no prompts, no update check or reminders,
/// no color, no pager — and TLS verification forced on. The variables that
/// pick a default host are removed: every call names its host itself.
pub const GLAB: Cli = Cli {
    program: "glab",
    env: &[
        ("GLAB_NO_PROMPT", "true"),
        ("GLAB_CHECK_UPDATE", "false"),
        ("GLAB_NOTIFY_SKILL_UPDATES", "false"),
        ("GLAB_NO_MINDER_PROMPT", "true"),
        ("GLAB_COLOR", "never"),
        ("NO_COLOR", "1"),
        ("GLAB_PAGER", "cat"),
        ("PAGER", "cat"),
        ("GLAB_SKIP_TLS_VERIFY", "false"),
        ("SKIP_TLS_VERIFY", "false"),
    ],
    env_remove: &["GITLAB_HOST", "GITLAB_URI", "GL_HOST"],
};

/// Whether `glab` is installed and resolvable on `PATH`.
pub fn glab_installed() -> bool {
    GLAB.installed()
}

/// Where `glab` runs: outside any repository, so its own remote detection
/// never chooses a host or project for a call.
fn neutral_dir() -> String {
    std::env::temp_dir().to_string_lossy().into_owned()
}

/// One API field: `-f` sends the value as a string (user text goes only
/// here), `-F` lets glab type it (`true`, numbers, JSON arrays we built).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Field {
    Raw(&'static str, String),
    Typed(&'static str, String),
}

/// The argv of one `glab api` call. Pure, so what reaches the CLI is tested.
pub fn api_args(host: &str, method: &str, endpoint: &str, fields: &[Field]) -> Vec<String> {
    let mut args = vec![
        "api".to_string(),
        "--hostname".to_string(),
        host.to_string(),
        "--method".to_string(),
        method.to_string(),
        endpoint.to_string(),
    ];
    for field in fields {
        match field {
            Field::Raw(k, v) => {
                args.push("-f".into());
                args.push(format!("{k}={v}"));
            }
            Field::Typed(k, v) => {
                args.push("-F".into());
                args.push(format!("{k}={v}"));
            }
        }
    }
    args
}

/// Longest `retry after` a call waits out by itself; a longer one (the free
/// plan's per-minute window) is the person's to see, not worth freezing a
/// screen over.
const MAX_RATE_LIMIT_WAIT: Duration = Duration::from_secs(10);

/// Times a call is repeated after the host asked it to wait.
const RATE_LIMIT_RETRIES: u32 = 2;

/// How long GitLab asked a rate-limited (`HTTP 429`) call to wait: `glab`
/// reports it as `retry after 2s` / `retry after 1m0s`. `None` for any other
/// error. Pure.
pub fn rate_limit_wait(error: &str) -> Option<Duration> {
    if !error.contains("429") {
        return None;
    }
    let tail = error.split("retry after ").nth(1)?;
    let spec: String = tail
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '.')
        .collect();
    let mut total = 0.0_f64;
    let mut number = String::new();
    let mut chars = spec.chars().peekable();
    while let Some(c) = chars.next() {
        if c.is_ascii_digit() || c == '.' {
            number.push(c);
            continue;
        }
        let n: f64 = number.parse().ok()?;
        number.clear();
        total += match c {
            'h' => n * 3600.0,
            'm' if chars.peek() == Some(&'s') => {
                chars.next();
                n / 1000.0
            }
            'm' => n * 60.0,
            's' => n,
            _ => return None,
        };
    }
    (number.is_empty() && total > 0.0).then(|| Duration::from_secs_f64(total))
}

async fn api_text(
    repo: &RemoteRepository,
    method: &str,
    endpoint: &str,
    fields: &[Field],
) -> Result<String, AppError> {
    let args = api_args(&repo.host, method, endpoint, fields);
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut attempt = 0;
    loop {
        match GLAB.run(Some(&neutral_dir()), &refs, CLI_TIMEOUT).await {
            // A burst limit answers how long to wait: do, a couple of times,
            // when it is short. Every call here is a read or an idempotent
            // write, and a refused one changed nothing.
            Err(e) if attempt < RATE_LIMIT_RETRIES => {
                match rate_limit_wait(&e.to_string()).filter(|w| *w <= MAX_RATE_LIMIT_WAIT) {
                    Some(wait) => {
                        attempt += 1;
                        tokio::time::sleep(wait + Duration::from_millis(250)).await;
                    }
                    None => return Err(e),
                }
            }
            other => return other,
        }
    }
}

async fn api(
    repo: &RemoteRepository,
    method: &str,
    endpoint: &str,
    fields: &[Field],
) -> Result<Value, AppError> {
    let out = api_text(repo, method, endpoint, fields).await?;
    if out.trim().is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(&out).map_err(|e| AppError::Source(format!("invalid glab JSON: {e}")))
}

async fn get(repo: &RemoteRepository, endpoint: &str) -> Result<Value, AppError> {
    api(repo, "GET", endpoint, &[]).await
}

/// Percent-encode one path segment or query value. Pure.
pub fn encode(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for b in value.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// `projects/<url-encoded full path>` — how the API names a project.
pub fn project_endpoint(repo: &RemoteRepository) -> String {
    format!("projects/{}", encode(&repo.full_path))
}

/// The CLI said the resource does not exist.
fn is_not_found(e: &AppError) -> bool {
    let msg = e.to_string();
    msg.contains("404") || msg.to_ascii_lowercase().contains("not found")
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

/// What GitLab supports through `glab` — and what it does not, stated rather
/// than simulated.
pub fn capabilities() -> ProviderCapabilities {
    ProviderCapabilities {
        change_requests: true,
        change_write: true,
        // GitLab has approvals and comments; "request changes" is not a
        // verdict here.
        review_verdicts: vec!["approve".into(), "comment".into()],
        review_threads: true,
        // FOR-DEV: request reviewers on GitLab — reviewers are user ids there,
        // so it needs a username → id lookup first (`FOR-DEV.md` → GitLab).
        reviewers: false,
        draft: true,
        merge: true,
        // A merge request is brought up to date by rebasing it.
        update_branch: vec!["rebase".into()],
        auto_merge: true,
        admin_bypass: false,
        work_items: true,
        work_item_write: true,
        // GitLab links a branch to an issue by its `<iid>-` name prefix; the
        // branch is created locally.
        linked_branches: false,
        labels: true,
        assignees: true,
        pipelines: true,
        // GitLab retries a pipeline's failed jobs; re-running a whole
        // pipeline means a new one. FOR-DEV: design it as its own action
        // (`FOR-DEV.md` → GitLab, *Re-run a whole pipeline*).
        pipeline_rerun: false,
        pipeline_rerun_failed: true,
        pipeline_cancel: true,
        notifications: false,
        rate_limit: false,
        clone: true,
    }
}

/// One instance `glab` is configured for, from `glab auth status --all
/// --output json`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Instance {
    pub host: String,
    pub signed_in: bool,
    pub user: Option<String>,
    /// The instance's SSH host when it differs from its web host.
    pub ssh_host: Option<String>,
    pub error: Option<String>,
}

/// Parse `glab auth status --all --output json` (`{"hosts":[{host, state,
/// user, ssh_host, error, …}]}`; `state` is `"success"` when signed in).
/// `None` when the output is not that JSON (a glab too old for `--output`).
/// Pure.
pub fn parse_auth_status_json(output: &str) -> Option<Vec<Instance>> {
    let v: Value = serde_json::from_str(output.trim()).ok()?;
    let hosts = v.get("hosts")?.as_array()?;
    Some(
        hosts
            .iter()
            .filter_map(|h| {
                let host = opt_str(h, "host")?.to_ascii_lowercase();
                Some(Instance {
                    signed_in: h.get("state").and_then(Value::as_str) == Some("success"),
                    user: opt_str(h, "user"),
                    ssh_host: opt_str(h, "ssh_host")
                        .map(|s| s.to_ascii_lowercase())
                        .filter(|s| *s != host),
                    error: opt_str(h, "error"),
                    host,
                })
            })
            .collect(),
    )
}

/// Every configured instance and whether `glab` is signed in to it. An older
/// glab without `--output json` is asked by exit code alone (signed in to
/// the default instance or not; no host list).
async fn instances() -> Result<Vec<Instance>, AppError> {
    let out = GLAB
        .raw(
            Some(&neutral_dir()),
            &["auth", "status", "--all", "--output", "json"],
            CLI_TIMEOUT,
        )
        .await?;
    // glab exits non-zero when any instance fails; the JSON is still there.
    if let Some(list) = parse_auth_status_json(&String::from_utf8_lossy(&out.stdout)) {
        return Ok(list);
    }
    let out = GLAB
        .raw(Some(&neutral_dir()), &["auth", "status"], CLI_TIMEOUT)
        .await?;
    Ok(if out.status.success() {
        vec![Instance {
            host: "gitlab.com".into(),
            signed_in: true,
            user: None,
            ssh_host: None,
            error: None,
        }]
    } else {
        Vec::new()
    })
}

/// Fold the instances into a sanitized [`ProviderStatus`]. Pure.
pub fn status_from_instances(cli_installed: bool, list: &[Instance]) -> ProviderStatus {
    let signed: Vec<&Instance> = list.iter().filter(|i| i.signed_in).collect();
    let first = signed
        .iter()
        .find(|i| i.host == "gitlab.com")
        .or_else(|| signed.first())
        .copied();
    let message = if !cli_installed {
        Some("GitLab CLI (`glab`) is not installed".to_string())
    } else if first.is_none() {
        Some("Not signed in — run `glab auth login`".to_string())
    } else {
        None
    };
    ProviderStatus {
        provider: SourceProviderId::Gitlab,
        cli_installed,
        authenticated: first.is_some(),
        login: first.and_then(|i| i.user.clone()),
        host: first.map(|i| i.host.clone()),
        hosts: signed.iter().map(|i| i.host.clone()).collect(),
        scopes: Vec::new(),
        message,
    }
}

/// Read the current GitLab sign-in status. Purely informational.
pub async fn status() -> ProviderStatus {
    if !glab_installed() {
        return status_from_instances(false, &[]);
    }
    match instances().await {
        Ok(list) => status_from_instances(true, &list),
        Err(e) => ProviderStatus {
            message: Some(e.to_string()),
            ..status_from_instances(true, &[])
        },
    }
}

/// `(host a remote may name, instance host)` for every signed-in instance —
/// its web host, and its SSH host when that differs. Pure.
pub fn inventory_from_instances(list: &[Instance]) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for i in list.iter().filter(|i| i.signed_in) {
        out.push((i.host.clone(), i.host.clone()));
        if let Some(ssh) = &i.ssh_host {
            out.push((ssh.clone(), i.host.clone()));
        }
    }
    out
}

/// The hosts that count as GitLab because `glab` is signed in to them.
pub async fn host_inventory() -> Vec<(String, String)> {
    if !glab_installed() {
        return Vec::new();
    }
    instances()
        .await
        .map(|list| inventory_from_instances(&list))
        .unwrap_or_default()
}

/// Clone a project (`namespace/name` or a URL) into `dest` with full history
/// and file contents fetched on demand. Missing parent folders are created.
pub async fn clone(reference: &str, dest: &str) -> Result<String, AppError> {
    let reference = validate_arg_value("repository", reference)?;
    prepare_clone_parent(dest)?;
    let args = clone_args(&reference, dest);
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    GLAB.run(None, &refs, GLAB_CLONE_TIMEOUT).await?;
    Ok(dest.to_string())
}

/// `glab repo clone <ref> <dest> -- --filter=blob:none`. Pure.
pub fn clone_args(reference: &str, dest: &str) -> Vec<String> {
    vec![
        "repo".into(),
        "clone".into(),
        reference.into(),
        dest.into(),
        "--".into(),
        "--filter=blob:none".into(),
    ]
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
// Shared mappings
// ---------------------------------------------------------------------------

/// GitLab state → neutral `OPEN | CLOSED | MERGED`. Pure.
pub fn neutral_state(state: &str) -> String {
    match state {
        "opened" => "OPEN",
        "merged" => "MERGED",
        _ => "CLOSED", // closed, locked
    }
    .to_string()
}

/// Neutral list filter → GitLab `state` query value. Pure.
pub fn state_filter(state: &str, merge_requests: bool) -> &'static str {
    match state.trim().to_ascii_lowercase().as_str() {
        "closed" => "closed",
        "merged" if merge_requests => "merged",
        "all" => "all",
        _ => "opened",
    }
}

/// `detailed_merge_status` → neutral `MERGEABLE | CONFLICTING | UNKNOWN`.
/// Pure.
pub fn mergeable_from(detailed: &str) -> &'static str {
    match detailed {
        "mergeable" => "MERGEABLE",
        "conflict" | "broken_status" => "CONFLICTING",
        _ => "UNKNOWN",
    }
}

/// `detailed_merge_status` → neutral merge-state status. Pure.
pub fn merge_state_status(detailed: &str) -> &'static str {
    match detailed {
        "mergeable" => "CLEAN",
        "need_rebase" => "BEHIND",
        "conflict" | "broken_status" => "DIRTY",
        "draft_status" => "DRAFT",
        "ci_must_pass"
        | "ci_still_running"
        | "not_approved"
        | "discussions_not_resolved"
        | "blocked_status"
        | "requested_changes"
        | "jira_association_missing"
        | "merge_request_blocked"
        | "security_policy_violations"
        | "external_status_checks"
        | "commits_status"
        | "status_checks_must_pass"
        | "merge_time"
        | "locked_paths"
        | "locked_lfs_files"
        | "title_regex" => "BLOCKED",
        _ => "UNKNOWN",
    }
}

/// A job's status → neutral check bucket. A failure that is allowed to fail
/// does not block, so it reads as skipped. Pure.
pub fn job_bucket(status: &str, allow_failure: bool) -> &'static str {
    match status {
        "success" => "pass",
        "failed" if allow_failure => "skip",
        "failed" | "canceled" | "canceling" => "fail",
        "skipped" | "manual" => "skip",
        _ => "pending",
    }
}

/// A pipeline's status → neutral `(status, conclusion)`. Pure.
pub fn pipeline_status(status: &str) -> (&'static str, Option<&'static str>) {
    match status {
        "running" | "canceling" => ("in_progress", None),
        "success" => ("completed", Some("success")),
        "failed" => ("completed", Some("failure")),
        "canceled" => ("completed", Some("cancelled")),
        "skipped" => ("completed", Some("skipped")),
        "manual" => ("completed", Some("action_required")),
        _ => ("queued", None), // created, pending, preparing, scheduled, …
    }
}

/// Roll check rows up into a summary. Pure.
pub fn summarize(items: &[CheckItem]) -> CheckSummary {
    let mut s = CheckSummary::default();
    for item in items {
        s.total += 1;
        match item.bucket.as_str() {
            "fail" => s.failed += 1,
            "pending" => s.pending += 1,
            _ => s.passed += 1,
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

/// A pipeline's own status as a one-row summary — what a merge request's
/// `head_pipeline` says without reading its jobs. Pure.
pub fn pipeline_summary(status: Option<&str>) -> CheckSummary {
    let Some(status) = status else {
        return summarize(&[]);
    };
    let bucket = match pipeline_status(status) {
        (_, Some("success")) | (_, Some("skipped")) => "pass",
        (_, Some("failure")) | (_, Some("cancelled")) => "fail",
        (_, Some(_)) => "skip",
        _ => "pending",
    };
    summarize(&[CheckItem {
        name: "pipeline".into(),
        bucket: bucket.into(),
        link: None,
        workflow: None,
    }])
}

/// A pipeline's jobs → check rows (the stage as the workflow). Pure.
pub fn checks_from_jobs(jobs: &Value) -> Vec<CheckItem> {
    jobs.as_array()
        .map(|rows| {
            rows.iter()
                .map(|j| CheckItem {
                    name: str_of(j, "name"),
                    bucket: job_bucket(
                        &str_of(j, "status"),
                        j.get("allow_failure")
                            .and_then(Value::as_bool)
                            .unwrap_or(false),
                    )
                    .into(),
                    link: opt_str(j, "web_url"),
                    workflow: opt_str(j, "stage"),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// GitLab's draft title prefixes (`Draft:`, `[Draft]`, `(Draft)`, legacy
/// `WIP:`), stripped. Pure.
pub fn strip_draft(title: &str) -> String {
    let t = title.trim_start();
    for prefix in ["draft:", "[draft]", "(draft)", "wip:", "[wip]"] {
        if t.len() >= prefix.len() && t[..prefix.len()].eq_ignore_ascii_case(prefix) {
            return t[prefix.len()..].trim_start().to_string();
        }
    }
    t.to_string()
}

/// A title marked as a draft (`Draft: …`) or ready. Pure.
pub fn draft_title(title: &str, draft: bool) -> String {
    let base = strip_draft(title);
    if draft {
        format!("Draft: {base}")
    } else {
        base
    }
}

// ---------------------------------------------------------------------------
// Merge requests
// ---------------------------------------------------------------------------

fn mr_endpoint(repo: &RemoteRepository, number: &str) -> String {
    format!("{}/merge_requests/{number}", project_endpoint(repo))
}

/// A merge-request object → compact summary; checks from its head pipeline's
/// status when present. Pure.
pub fn mr_summary_from_json(v: &Value) -> ChangeRequestSummary {
    let detailed = str_of(v, "detailed_merge_status");
    ChangeRequestSummary {
        number: u64_of(v, "iid"),
        title: str_of(v, "title"),
        state: neutral_state(&str_of(v, "state")),
        is_draft: is_draft(v),
        url: str_of(v, "web_url"),
        review_decision: None,
        mergeable: Some(mergeable_from(&detailed).to_string()),
        checks: pipeline_summary(
            v.get("head_pipeline")
                .and_then(|p| p.get("status"))
                .and_then(Value::as_str),
        ),
    }
}

fn is_draft(v: &Value) -> bool {
    v.get("draft").and_then(Value::as_bool).unwrap_or(false)
        || v.get("work_in_progress")
            .and_then(Value::as_bool)
            .unwrap_or(false)
}

/// The open merge request whose source branch is `branch`, if any. One list
/// call, plus one detail read for its pipeline status when there is one.
pub async fn change_for_branch(
    repo: &RemoteRepository,
    branch: &str,
) -> Option<ChangeRequestSummary> {
    let endpoint = format!(
        "{}/merge_requests?source_branch={}&state=opened&per_page=1",
        project_endpoint(repo),
        encode(branch)
    );
    let list = get(repo, &endpoint).await.ok()?;
    let first = list.as_array()?.first()?;
    let number = u64_of(first, "iid").to_string();
    match get(repo, &mr_endpoint(repo, &number)).await {
        Ok(detail) => Some(mr_summary_from_json(&detail)),
        Err(_) => Some(mr_summary_from_json(first)),
    }
}

/// The project's default branch, `None` when it cannot be read.
pub async fn default_branch(repo: &RemoteRepository) -> Option<String> {
    let v = get(repo, &project_endpoint(repo)).await.ok()?;
    opt_str(&v, "default_branch")
}

/// A merge-request list row. Lists carry no pipeline, so the row's checks are
/// `none` rather than a per-row extra call. Pure.
pub fn mr_list_item_from_json(v: &Value) -> ChangeRequestListItem {
    ChangeRequestListItem {
        number: u64_of(v, "iid"),
        title: str_of(v, "title"),
        state: neutral_state(&str_of(v, "state")),
        is_draft: is_draft(v),
        url: str_of(v, "web_url"),
        author: username(v.get("author")),
        head_branch: opt_str(v, "source_branch"),
        base_branch: opt_str(v, "target_branch"),
        review_decision: None,
        updated_at: opt_str(v, "updated_at"),
        checks_summary: summarize(&[]),
        checks: Vec::new(),
    }
}

/// List merge requests. `state` is `open|closed|merged|all`.
pub async fn mr_list(
    repo: &RemoteRepository,
    state: &str,
    search: Option<&str>,
    limit: u32,
) -> Result<Vec<ChangeRequestListItem>, AppError> {
    let endpoint = list_endpoint(
        repo,
        "merge_requests",
        state_filter(state, true),
        search,
        limit,
    );
    let v = get(repo, &endpoint).await?;
    Ok(v.as_array()
        .map(|rows| rows.iter().map(mr_list_item_from_json).collect())
        .unwrap_or_default())
}

/// `projects/<p>/<kind>?state=…&per_page=…[&search=…]`. Pure.
pub fn list_endpoint(
    repo: &RemoteRepository,
    kind: &str,
    state: &str,
    search: Option<&str>,
    limit: u32,
) -> String {
    let mut endpoint = format!(
        "{}/{kind}?state={state}&per_page={}&order_by=updated_at",
        project_endpoint(repo),
        limit.clamp(1, 100)
    );
    if let Some(s) = search.map(str::trim).filter(|s| !s.is_empty()) {
        endpoint.push_str("&search=");
        endpoint.push_str(&encode(s));
    }
    endpoint
}

/// Rebuild one `/diffs` entry as a git-style unified diff chunk. Pure.
pub fn diff_chunk(d: &Value) -> String {
    let old = str_of(d, "old_path");
    let new = str_of(d, "new_path");
    let mut out = format!("diff --git a/{old} b/{new}\n");
    let flag = |k: &str| d.get(k).and_then(Value::as_bool).unwrap_or(false);
    if flag("new_file") {
        out.push_str(&format!("new file mode {}\n", str_of(d, "b_mode")));
        out.push_str(&format!("--- /dev/null\n+++ b/{new}\n"));
    } else if flag("deleted_file") {
        out.push_str(&format!("deleted file mode {}\n", str_of(d, "a_mode")));
        out.push_str(&format!("--- a/{old}\n+++ /dev/null\n"));
    } else {
        if flag("renamed_file") {
            out.push_str(&format!("rename from {old}\nrename to {new}\n"));
        }
        out.push_str(&format!("--- a/{old}\n+++ b/{new}\n"));
    }
    let body = str_of(d, "diff");
    out.push_str(&body);
    if !body.is_empty() && !body.ends_with('\n') {
        out.push('\n');
    }
    out
}

/// All `/diffs` entries as one unified diff. Pure.
pub fn unified_diff(diffs: &[Value]) -> String {
    diffs.iter().map(diff_chunk).collect()
}

/// Lines added / removed in one hunk body. Pure.
pub fn count_changes(diff: &str) -> (u64, u64) {
    let mut add = 0;
    let mut del = 0;
    for line in diff.lines() {
        if line.starts_with('+') && !line.starts_with("+++") {
            add += 1;
        } else if line.starts_with('-') && !line.starts_with("---") {
            del += 1;
        }
    }
    (add, del)
}

/// Per-file counts from the `/diffs` entries. Pure.
pub fn files_from_diffs(diffs: &[Value]) -> Vec<ChangedFile> {
    diffs
        .iter()
        .map(|d| {
            let (additions, deletions) = count_changes(&str_of(d, "diff"));
            ChangedFile {
                path: str_of(d, "new_path"),
                additions,
                deletions,
            }
        })
        .collect()
}

/// A merge request's file diffs: the paged `/diffs` endpoint, or the older
/// `/changes` one on an instance that predates it.
async fn diffs(repo: &RemoteRepository, number: &str) -> Result<Vec<Value>, AppError> {
    let base = mr_endpoint(repo, number);
    let mut all = Vec::new();
    for page in 1..=MAX_DIFF_PAGES {
        let endpoint = format!("{base}/diffs?per_page=100&page={page}");
        let v = match get(repo, &endpoint).await {
            Ok(v) => v,
            Err(e) if page == 1 && is_not_found(&e) => {
                let v = get(repo, &format!("{base}/changes")).await?;
                return Ok(v
                    .get("changes")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default());
            }
            Err(e) => return Err(e),
        };
        let rows = v.as_array().cloned().unwrap_or_default();
        let full = rows.len() == 100;
        all.extend(rows);
        if !full {
            break;
        }
    }
    Ok(all)
}

/// The unified diff of a merge request.
pub async fn mr_diff(repo: &RemoteRepository, number: &str) -> Result<String, AppError> {
    let number = validate_number(number)?;
    Ok(unified_diff(&diffs(repo, &number).await?))
}

/// Non-system notes → conversation comments. Pure.
pub fn comments_from_notes(notes: &Value) -> Vec<ItemComment> {
    notes
        .as_array()
        .map(|rows| {
            rows.iter()
                .filter(|n| !bool_of(n, "system"))
                .map(|n| ItemComment {
                    author: username(n.get("author")),
                    body: str_of(n, "body"),
                    created_at: opt_str(n, "created_at"),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Approvals → `APPROVED` reviews. Pure.
pub fn reviews_from_approvals(approvals: &Value) -> Vec<Review> {
    approvals
        .get("approved_by")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .map(|a| Review {
                    author: username(a.get("user")),
                    state: "APPROVED".into(),
                    body: String::new(),
                    submitted_at: opt_str(a, "approved_at"),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Commits endpoint → change commits. Pure.
pub fn commits_from_json(v: &Value) -> Vec<ChangeCommit> {
    v.as_array()
        .map(|rows| {
            rows.iter()
                .map(|c| ChangeCommit {
                    oid: str_of(c, "id"),
                    message: str_of(c, "title"),
                    author: opt_str(c, "author_name"),
                    committed_at: opt_str(c, "committed_date"),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// The pieces of a merge request's detail, already fetched.
pub struct MrParts<'a> {
    pub mr: &'a Value,
    pub diffs: &'a [Value],
    pub jobs: &'a Value,
    pub approvals: &'a Value,
    pub notes: &'a Value,
    pub commits: &'a Value,
}

/// Assemble the neutral detail. Pure.
pub fn mr_detail_from_parts(p: MrParts<'_>) -> ChangeRequestDetail {
    let v = p.mr;
    let files = files_from_diffs(p.diffs);
    let checks = checks_from_jobs(p.jobs);
    let detailed = str_of(v, "detailed_merge_status");
    // GitLab reports `approved: true` for a merge request nothing requires an
    // approval of (`approvals_required: 0`), so an approval is only real when
    // somebody gave it.
    let approved = p
        .approvals
        .get("approved")
        .and_then(Value::as_bool)
        .unwrap_or(false)
        && p.approvals
            .get("approved_by")
            .and_then(Value::as_array)
            .is_some_and(|by| !by.is_empty());
    ChangeRequestDetail {
        number: u64_of(v, "iid"),
        title: str_of(v, "title"),
        body: str_of(v, "description"),
        state: neutral_state(&str_of(v, "state")),
        is_draft: is_draft(v),
        url: str_of(v, "web_url"),
        author: username(v.get("author")),
        base_branch: opt_str(v, "target_branch"),
        head_branch: opt_str(v, "source_branch"),
        additions: files.iter().map(|f| f.additions).sum(),
        deletions: files.iter().map(|f| f.deletions).sum(),
        changed_files: files.len() as u64,
        mergeable: Some(mergeable_from(&detailed).to_string()),
        merge_state_status: Some(merge_state_status(&detailed).to_string()),
        review_decision: approved.then(|| "APPROVED".to_string()),
        created_at: opt_str(v, "created_at"),
        updated_at: opt_str(v, "updated_at"),
        labels: string_list(v.get("labels")),
        checks_summary: if checks.is_empty() {
            pipeline_summary(
                v.get("head_pipeline")
                    .and_then(|h| h.get("status"))
                    .and_then(Value::as_str),
            )
        } else {
            summarize(&checks)
        },
        checks,
        files,
        reviewers: v
            .get("reviewers")
            .and_then(Value::as_array)
            .map(|r| r.iter().filter_map(|u| username(Some(u))).collect())
            .unwrap_or_default(),
        reviews: reviews_from_approvals(p.approvals),
        comments: comments_from_notes(p.notes),
        commits: commits_from_json(p.commits),
    }
}

/// Full detail for one merge request: the merge request, its diffs, its head
/// pipeline's jobs, its approvals, notes and commits — read concurrently.
/// Only the merge request itself is required; the rest degrade to empty.
pub async fn mr_view(
    repo: &RemoteRepository,
    number: &str,
) -> Result<ChangeRequestDetail, AppError> {
    let number = validate_number(number)?;
    let base = mr_endpoint(repo, &number);
    let mr = get(repo, &base).await?;
    let jobs_endpoint = mr.get("head_pipeline").and_then(|p| {
        let id = p.get("id")?.as_u64()?;
        // A merge request from a fork runs its pipeline in the fork.
        let project = p
            .get("project_id")
            .and_then(Value::as_u64)
            .map(|p| format!("projects/{p}"))
            .unwrap_or_else(|| project_endpoint(repo));
        Some(format!("{project}/pipelines/{id}/jobs?per_page=100"))
    });
    let notes_endpoint = format!("{base}/notes?sort=asc&order_by=created_at&per_page=100");
    let approvals_endpoint = format!("{base}/approvals");
    let commits_endpoint = format!("{base}/commits?per_page=100");
    let (diffs, jobs, approvals, notes, commits) = tokio::join!(
        diffs(repo, &number),
        async {
            match &jobs_endpoint {
                Some(e) => get(repo, e).await.unwrap_or(Value::Null),
                None => Value::Null,
            }
        },
        get(repo, &approvals_endpoint),
        get(repo, &notes_endpoint),
        get(repo, &commits_endpoint),
    );
    let diffs = diffs.unwrap_or_default();
    Ok(mr_detail_from_parts(MrParts {
        mr: &mr,
        diffs: &diffs,
        jobs: &jobs,
        approvals: &approvals.unwrap_or(Value::Null),
        notes: &notes.unwrap_or(Value::Null),
        commits: &commits.unwrap_or(Value::Null),
    }))
}

/// A system note's text as plain text. GitLab renders some of them as HTML
/// (`<p>changed title from <code class="idiff">…</code>…</p>`) and some as
/// Markdown (`marked this merge request as **ready**`); the timeline shows
/// plain text. Only the first line is kept — the rest is a commit list. Pure.
pub fn plain_note(body: &str) -> String {
    let line = body.lines().next().unwrap_or("");
    let mut text = String::with_capacity(line.len());
    let mut in_tag = false;
    for ch in line.chars() {
        match ch {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            _ if in_tag => {}
            _ => text.push(ch),
        }
    }
    let text = text
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("**", "");
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The new title in a "changed title from … to …" system note: the text of its
/// last `<code>` element. `None` for any other note. Pure.
fn renamed_to(body: &str) -> Option<String> {
    let first = body.lines().next()?;
    if !plain_note(first).starts_with("changed title from") {
        return None;
    }
    let start = first.rfind("<code")?;
    let end = first[start..].find("</code>")? + start;
    let open = first[start..end].find('>')? + start + 1;
    Some(plain_note(&first[open..end])).filter(|t| !t.is_empty())
}

fn blank_event(event: &str, actor: Option<String>, created_at: Option<String>) -> TimelineEvent {
    TimelineEvent {
        event: event.into(),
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
    }
}

/// Notes → timeline events: comments as `commented`, an approval as
/// `reviewed` / `APPROVED`, a title change as `renamed`, a draft toggle as
/// `ready_for_review` / `convert_to_draft`, every other system note as `noted`
/// with its plain text in `subject`. State changes and label changes are not
/// notes on GitLab — see [`timeline_from_resource_events`]. Pure.
pub fn timeline_from_notes(notes: &Value) -> Vec<TimelineEvent> {
    notes
        .as_array()
        .map(|rows| {
            rows.iter()
                .map(|n| {
                    let body = str_of(n, "body");
                    let mut ev = blank_event(
                        "commented",
                        username(n.get("author")),
                        opt_str(n, "created_at"),
                    );
                    if !bool_of(n, "system") {
                        ev.body = Some(body);
                    } else if body.trim() == "approved this merge request" {
                        ev.event = "reviewed".into();
                        ev.state = Some("APPROVED".into());
                    } else if let Some(title) = renamed_to(&body) {
                        ev.event = "renamed".into();
                        ev.subject = Some(title);
                    } else {
                        let text = plain_note(&body);
                        match text.as_str() {
                            "marked this merge request as ready" => {
                                ev.event = "ready_for_review".into();
                            }
                            "marked this merge request as draft" => {
                                ev.event = "convert_to_draft".into();
                            }
                            _ => {
                                ev.event = "noted".into();
                                ev.subject = Some(text);
                            }
                        }
                    }
                    ev
                })
                .collect()
        })
        .unwrap_or_default()
}

/// `resource_state_events` and `resource_label_events` → timeline events. On
/// GitLab a close, a reopen, a merge and a label change are **events**, not
/// notes — the notes endpoint never lists them. Pure.
pub fn timeline_from_resource_events(states: &Value, labels: &Value) -> Vec<TimelineEvent> {
    let mut events = Vec::new();
    for e in states.as_array().into_iter().flatten() {
        let kind = match str_of(e, "state").as_str() {
            "closed" => "closed",
            "reopened" => "reopened",
            "merged" => "merged",
            _ => continue,
        };
        events.push(blank_event(
            kind,
            username(e.get("user")),
            opt_str(e, "created_at"),
        ));
    }
    for e in labels.as_array().into_iter().flatten() {
        let kind = match str_of(e, "action").as_str() {
            "add" => "labeled",
            "remove" => "unlabeled",
            _ => continue,
        };
        let Some(label) = e.get("label").filter(|l| !l.is_null()) else {
            continue;
        };
        let mut ev = blank_event(kind, username(e.get("user")), opt_str(e, "created_at"));
        ev.label = opt_str(label, "name");
        ev.label_color = opt_str(label, "color").map(|c| c.trim_start_matches('#').to_string());
        events.push(ev);
    }
    events
}

/// The timeline of a merge request or issue: its notes plus its state and
/// label events, oldest first. Only the notes are required; the events degrade
/// to empty.
pub async fn timeline(
    repo: &RemoteRepository,
    kind: ItemKind,
    number: &str,
) -> Result<Vec<TimelineEvent>, AppError> {
    let number = validate_number(number)?;
    let noun = match kind {
        ItemKind::Change => "merge_requests",
        ItemKind::WorkItem => "issues",
    };
    let base = format!("{}/{noun}/{number}", project_endpoint(repo));
    let notes_endpoint = format!("{base}/notes?sort=asc&order_by=created_at&per_page=100");
    let states_endpoint = format!("{base}/resource_state_events?per_page=100");
    let labels_endpoint = format!("{base}/resource_label_events?per_page=100");
    let (notes, states, labels) = tokio::join!(
        get(repo, &notes_endpoint),
        get(repo, &states_endpoint),
        get(repo, &labels_endpoint),
    );
    let mut events = timeline_from_notes(&notes?);
    events.extend(timeline_from_resource_events(
        &states.unwrap_or(Value::Null),
        &labels.unwrap_or(Value::Null),
    ));
    // GitLab stamps every record with the same UTC ISO-8601 shape, so the text
    // sorts by time; the sort is stable, so same-instant records keep their
    // order (notes first).
    events.sort_by(|a, b| a.created_at.cmp(&b.created_at));
    Ok(events)
}

/// Unresolved, resolvable discussions anchored to a file → review threads,
/// capped at [`super::THREAD_LIMIT`]. `mr_url` builds each thread's link. Pure.
pub fn review_threads_from_discussions(discussions: &Value, mr_url: &str) -> Vec<ReviewThread> {
    let Some(rows) = discussions.as_array() else {
        return Vec::new();
    };
    rows.iter()
        .filter_map(|d| {
            let notes = d.get("notes")?.as_array()?;
            let first = notes.first()?;
            if !bool_of(first, "resolvable") || bool_of(first, "resolved") {
                return None;
            }
            let position = first.get("position").filter(|p| !p.is_null())?;
            let line = position
                .get("new_line")
                .and_then(Value::as_u64)
                .or_else(|| position.get("old_line").and_then(Value::as_u64));
            let path = opt_str(position, "new_path").or_else(|| opt_str(position, "old_path"));
            // The thread's code moved on when the diff it was written against
            // is no longer the merge request's latest.
            let outdated =
                first.get("type").and_then(Value::as_str) == Some("DiffNote") && line.is_none();
            let note_id = first.get("id").and_then(Value::as_u64);
            Some(ReviewThread {
                id: str_of(d, "id"),
                path,
                line,
                outdated,
                comments: notes
                    .iter()
                    .filter(|n| !bool_of(n, "system"))
                    .take(THREAD_COMMENTS)
                    .map(|n| ItemComment {
                        author: username(n.get("author")),
                        body: str_of(n, "body"),
                        created_at: opt_str(n, "created_at"),
                    })
                    .collect(),
                url: note_id
                    .filter(|_| !mr_url.is_empty())
                    .map(|id| format!("{mr_url}#note_{id}")),
            })
        })
        .take(super::THREAD_LIMIT)
        .collect()
}

/// Unresolved review threads of a merge request.
pub async fn review_threads(
    repo: &RemoteRepository,
    number: &str,
) -> Result<Vec<ReviewThread>, AppError> {
    let number = validate_number(number)?;
    let base = mr_endpoint(repo, &number);
    let discussions = get(repo, &format!("{base}/discussions?per_page=100")).await?;
    let url = format!("{}/-/merge_requests/{number}", repo.web_url);
    Ok(review_threads_from_discussions(&discussions, &url))
}

/// The fields of a new merge request. Pure (validates the branches).
pub fn create_fields(
    head: &str,
    base: &str,
    opts: &ChangeRequestCreateOptions,
) -> Result<Vec<Field>, AppError> {
    let title = opts.title.trim();
    if title.is_empty() {
        return Err(AppError::Invalid(
            "a merge request title is required".into(),
        ));
    }
    let head = validate_arg_value("source branch", head)?;
    let base = validate_arg_value("target branch", base)?;
    if head == base {
        return Err(AppError::Invalid(format!(
            "a merge request can't merge {head} into itself — pick a different target branch"
        )));
    }
    let title = if opts.draft {
        draft_title(title, true)
    } else {
        title.to_string()
    };
    Ok(vec![
        Field::Raw("source_branch", head),
        Field::Raw("target_branch", base),
        Field::Raw("title", title),
        Field::Raw("description", opts.body.clone()),
    ])
}

/// Open a merge request from `head`; returns its URL.
pub async fn mr_create(
    repo: &RemoteRepository,
    head: &str,
    opts: ChangeRequestCreateOptions,
) -> Result<String, AppError> {
    let base = match opts
        .base
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(b) => b.to_string(),
        None => default_branch(repo).await.ok_or_else(|| {
            AppError::Source("could not read the project's default branch".into())
        })?,
    };
    let fields = create_fields(head, &base, &opts)?;
    let endpoint = format!("{}/merge_requests", project_endpoint(repo));
    let v = api(repo, "POST", &endpoint, &fields).await?;
    Ok(str_of(&v, "web_url"))
}

async fn note(repo: &RemoteRepository, endpoint: &str, body: &str) -> Result<(), AppError> {
    let body = body.trim();
    if body.is_empty() {
        return Err(AppError::Invalid("a comment body is required".into()));
    }
    api(
        repo,
        "POST",
        &format!("{endpoint}/notes"),
        &[Field::Raw("body", body.to_string())],
    )
    .await
    .map(|_| ())
}

/// Comment on a merge request.
pub async fn mr_comment(repo: &RemoteRepository, number: &str, body: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    note(repo, &mr_endpoint(repo, &number), body).await
}

/// `approve` (guarded by the head commit the provider reports, with an
/// optional note) or `comment` (a note). GitLab has no "request changes"
/// verdict.
pub async fn mr_review(
    repo: &RemoteRepository,
    number: &str,
    verb: &str,
    body: Option<&str>,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let base = mr_endpoint(repo, &number);
    let body = body.map(str::trim).filter(|b| !b.is_empty());
    match verb {
        "approve" => {
            let mr = get(repo, &base).await?;
            let mut fields = Vec::new();
            if let Some(sha) = opt_str(&mr, "sha") {
                fields.push(Field::Raw("sha", sha));
            }
            api(repo, "POST", &format!("{base}/approve"), &fields).await?;
            if let Some(b) = body {
                note(repo, &base, b).await?;
            }
            Ok(())
        }
        "comment" => match body {
            Some(b) => note(repo, &base, b).await,
            None => Err(AppError::Invalid("a comment review needs a body".into())),
        },
        other => Err(AppError::Invalid(format!(
            "GitLab has no \"{other}\" review"
        ))),
    }
}

/// `state_event` for closing / reopening. Pure.
pub fn state_event(open: bool) -> Field {
    Field::Raw(
        "state_event",
        if open { "reopen" } else { "close" }.to_string(),
    )
}

/// Close a merge request without merging, or reopen it.
pub async fn mr_set_open(
    repo: &RemoteRepository,
    number: &str,
    open: bool,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    api(
        repo,
        "PUT",
        &mr_endpoint(repo, &number),
        &[state_event(open)],
    )
    .await
    .map(|_| ())
}

/// Title/body edit fields; `None` leaves a field alone, an empty body clears
/// it. Pure.
pub fn edit_fields(title: Option<&str>, body: Option<&str>) -> Result<Vec<Field>, AppError> {
    let mut fields = Vec::new();
    if let Some(t) = title.map(str::trim).filter(|t| !t.is_empty()) {
        fields.push(Field::Raw("title", t.to_string()));
    }
    if let Some(b) = body {
        fields.push(Field::Raw("description", b.to_string()));
    }
    if fields.is_empty() {
        return Err(AppError::Invalid("nothing to edit".into()));
    }
    Ok(fields)
}

/// Edit a merge request's title and/or description.
pub async fn mr_edit(
    repo: &RemoteRepository,
    number: &str,
    title: Option<&str>,
    body: Option<&str>,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let fields = edit_fields(title, body)?;
    api(repo, "PUT", &mr_endpoint(repo, &number), &fields)
        .await
        .map(|_| ())
}

/// Rebase a merge request's source branch onto its target (GitLab's way of
/// bringing it up to date).
pub async fn mr_rebase(repo: &RemoteRepository, number: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    api(
        repo,
        "PUT",
        &format!("{}/rebase", mr_endpoint(repo, &number)),
        &[],
    )
    .await
    .map(|_| ())
}

/// Mark ready (strip the draft prefix) or, with `undo`, back to draft.
pub async fn mr_ready(repo: &RemoteRepository, number: &str, undo: bool) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let endpoint = mr_endpoint(repo, &number);
    let mr = get(repo, &endpoint).await?;
    let title = draft_title(&str_of(&mr, "title"), undo);
    api(repo, "PUT", &endpoint, &[Field::Raw("title", title)])
        .await
        .map(|_| ())
}

/// Turn off an armed "merge when the pipeline succeeds".
pub async fn mr_disable_auto_merge(repo: &RemoteRepository, number: &str) -> Result<(), AppError> {
    let number = validate_number(number)?;
    api(
        repo,
        "POST",
        &format!(
            "{}/cancel_merge_when_pipeline_succeeds",
            mr_endpoint(repo, &number)
        ),
        &[],
    )
    .await
    .map(|_| ())
}

/// The merge policy from the project's settings, the merge request's
/// approvals and whether it has a pipeline. `known` only when the project
/// answered with its merge settings (they are visible to members only). Pure.
pub fn merge_policy_from(project: &Value, approvals: &Value, has_pipeline: bool) -> MergePolicy {
    let mut policy = MergePolicy::default();
    let known = project.get("merge_method").is_some_and(|m| !m.is_null());
    policy.known = known;
    let squash = project
        .get("squash_option")
        .and_then(Value::as_str)
        .unwrap_or("default_off");
    policy.allowed_methods = match squash {
        "never" => vec!["merge".into()],
        "always" => vec!["squash".into()],
        _ => vec!["merge".into(), "squash".into()],
    };
    policy.default_method = Some(
        match squash {
            "always" | "default_on" => "squash",
            _ => "merge",
        }
        .into(),
    );
    policy.delete_branch_on_merge = bool_of(project, "remove_source_branch_after_merge");
    policy.requires_thread_resolution =
        bool_of(project, "only_allow_merge_if_all_discussions_are_resolved");
    policy.required_approvals = approvals
        .get("approvals_required")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let pipeline_required = bool_of(project, "only_allow_merge_if_pipeline_succeeds");
    policy.protected =
        pipeline_required || policy.requires_thread_resolution || policy.required_approvals > 0;
    policy.auto_merge_allowed = known && has_pipeline;
    policy.can_administer = false;
    policy
}

/// The merge request's live mergeability. Pure.
pub fn merge_state_from(mr: &Value) -> MergeState {
    let detailed = str_of(mr, "detailed_merge_status");
    MergeState {
        status: merge_state_status(&detailed).into(),
        mergeable: Some(mergeable_from(&detailed).into()),
        auto_merge_enabled: bool_of(mr, "merge_when_pipeline_succeeds")
            || bool_of(mr, "auto_merge_enabled"),
        head_oid: opt_str(mr, "sha"),
    }
}

/// Policy + live state for merging merge request `number`.
pub async fn merge_info(repo: &RemoteRepository, number: &str) -> Result<MergeInfo, AppError> {
    let number = validate_number(number)?;
    let base = mr_endpoint(repo, &number);
    let project_ep = project_endpoint(repo);
    let approvals_ep = format!("{base}/approvals");
    let (project, mr, approvals) = tokio::join!(
        get(repo, &project_ep),
        get(repo, &base),
        get(repo, &approvals_ep),
    );
    let mr = mr.ok();
    let has_pipeline = mr
        .as_ref()
        .and_then(|m| m.get("head_pipeline"))
        .is_some_and(|p| !p.is_null());
    let policy = match project {
        Ok(project) => merge_policy_from(&project, &approvals.unwrap_or(Value::Null), has_pipeline),
        Err(_) => MergePolicy::default(),
    };
    Ok(MergeInfo {
        policy,
        state: mr.as_ref().map(merge_state_from),
    })
}

/// The merge call's fields. Every merge is guarded by the head commit the UI
/// showed (`sha`): GitLab refuses it if the branch moved. Pure.
pub fn merge_fields(opts: &MergeOptions) -> Result<Vec<Field>, AppError> {
    if opts.admin {
        return Err(AppError::Invalid(
            "GitLab has no administrator merge bypass".into(),
        ));
    }
    let sha = opts
        .match_head_commit
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            AppError::Invalid("a GitLab merge needs the head commit it is merging".into())
        })?;
    if !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(AppError::Invalid(format!("invalid commit: {sha:?}")));
    }
    let squash = match opts.method.as_str() {
        "merge" => false,
        "squash" => true,
        other => {
            return Err(AppError::Invalid(format!(
                "GitLab does not merge by \"{other}\""
            )))
        }
    };
    let mut fields = vec![
        Field::Raw("sha", sha.to_string()),
        Field::Typed("squash", squash.to_string()),
    ];
    if opts.delete_branch {
        fields.push(Field::Typed("should_remove_source_branch", "true".into()));
    }
    if opts.auto {
        fields.push(Field::Typed("merge_when_pipeline_succeeds", "true".into()));
    }
    Ok(fields)
}

/// Why GitLab will not merge a merge request in this `detailed_merge_status`,
/// in words a person can act on. `None` when the status gives no reason (it is
/// mergeable, or GitLab has not settled it). Pure.
pub fn merge_block_reason(detailed: &str) -> Option<&'static str> {
    Some(match detailed {
        "draft_status" => "it is still a draft — mark it ready first",
        "ci_must_pass" => "its pipeline has not succeeded",
        "ci_still_running" => "its pipeline is still running",
        "not_approved" => "it needs an approval first",
        "requested_changes" => "changes were requested on it",
        "discussions_not_resolved" => "it has unresolved discussions",
        "need_rebase" => "its branch must be rebased first",
        "conflict" => "it conflicts with the target branch",
        "blocked_status" | "merge_request_blocked" => "another merge request blocks it",
        "checking" | "unchecked" | "preparing" => {
            "GitLab is still checking it — try again in a moment"
        }
        _ => return None,
    })
}

/// Merge a merge request (or arm it to merge when its pipeline succeeds). A
/// refusal GitLab answers with a bare status code (`405 Method Not Allowed`)
/// is explained from the merge request's own merge status.
pub async fn mr_merge(
    repo: &RemoteRepository,
    number: &str,
    opts: MergeOptions,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let fields = merge_fields(&opts)?;
    let endpoint = mr_endpoint(repo, &number);
    match api(repo, "PUT", &format!("{endpoint}/merge"), &fields).await {
        Ok(_) => Ok(()),
        Err(e) => {
            let text = e.to_string();
            let refused = ["405", "406", "422"].iter().any(|c| text.contains(c));
            let reason = if refused {
                get(repo, &endpoint)
                    .await
                    .ok()
                    .and_then(|mr| merge_block_reason(&str_of(&mr, "detailed_merge_status")))
            } else {
                None
            };
            Err(match reason {
                Some(why) => AppError::Source(format!("GitLab can't merge this yet: {why}.")),
                None => e,
            })
        }
    }
}

/// Where a merge request's head lives. `source` is the fork's project object
/// when the merge request comes from one (`None`: same project, or a fork
/// this account cannot read — then no branch is guessed and the provider's
/// read-only ref is used). Pure.
pub fn checkout_source_from(
    mr: &Value,
    source: Option<&Value>,
    origin_url: &str,
    host: &str,
) -> CheckoutSource {
    let head_branch = str_of(mr, "source_branch");
    let same = mr.get("source_project_id") == mr.get("target_project_id");
    if same {
        return CheckoutSource {
            head_branch,
            same_repository: true,
            fork_url: None,
            fork_owner: None,
            can_push: true,
        };
    }
    let can_push = bool_of(mr, "allow_collaboration") || bool_of(mr, "allow_maintainer_to_push");
    match source.and_then(|s| opt_str(s, "path_with_namespace")) {
        Some(path) => {
            let owner = source
                .and_then(|s| s.get("namespace"))
                .and_then(|n| opt_str(n, "full_path"))
                .unwrap_or_else(|| {
                    path.rsplit_once('/')
                        .map(|(ns, _)| ns.to_string())
                        .unwrap_or_default()
                })
                .replace('/', "-");
            CheckoutSource {
                head_branch,
                same_repository: false,
                fork_url: Some(super::fork_clone_url(origin_url, host, &path)),
                fork_owner: Some(owner),
                can_push,
            }
        }
        None => CheckoutSource {
            head_branch: String::new(),
            same_repository: false,
            fork_url: None,
            fork_owner: None,
            can_push: false,
        },
    }
}

/// Where merge request `number`'s head lives, for checking it out with an
/// upstream.
pub async fn checkout_source(
    repo: &RemoteRepository,
    origin_url: &str,
    number: &str,
) -> Result<CheckoutSource, AppError> {
    let number = validate_number(number)?;
    let mr = get(repo, &mr_endpoint(repo, &number)).await?;
    let source_id = mr.get("source_project_id").and_then(Value::as_u64);
    let fork = mr.get("source_project_id") != mr.get("target_project_id");
    let source = match (fork, source_id) {
        (true, Some(id)) => get(repo, &format!("projects/{id}")).await.ok(),
        _ => None,
    };
    Ok(checkout_source_from(
        &mr,
        source.as_ref(),
        origin_url,
        &repo.host,
    ))
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

fn issue_endpoint(repo: &RemoteRepository, number: &str) -> String {
    format!("{}/issues/{number}", project_endpoint(repo))
}

/// An issue list row. Pure.
pub fn issue_list_item_from_json(v: &Value) -> WorkItemListItem {
    WorkItemListItem {
        number: u64_of(v, "iid"),
        title: str_of(v, "title"),
        state: neutral_state(&str_of(v, "state")),
        url: str_of(v, "web_url"),
        author: username(v.get("author")),
        labels: string_list(v.get("labels")),
        assignees: usernames(v.get("assignees")),
        updated_at: opt_str(v, "updated_at"),
        comments: u64_of(v, "user_notes_count"),
    }
}

/// An issue plus its notes → detail. Pure.
pub fn issue_detail_from_json(v: &Value, notes: &Value) -> WorkItemDetail {
    WorkItemDetail {
        number: u64_of(v, "iid"),
        title: str_of(v, "title"),
        body: str_of(v, "description"),
        state: neutral_state(&str_of(v, "state")),
        url: str_of(v, "web_url"),
        author: username(v.get("author")),
        labels: string_list(v.get("labels")),
        assignees: usernames(v.get("assignees")),
        created_at: opt_str(v, "created_at"),
        updated_at: opt_str(v, "updated_at"),
        comments: comments_from_notes(notes),
    }
}

/// List issues. `state` is `open|closed|all`.
pub async fn issue_list(
    repo: &RemoteRepository,
    state: &str,
    search: Option<&str>,
    limit: u32,
) -> Result<Vec<WorkItemListItem>, AppError> {
    let endpoint = list_endpoint(repo, "issues", state_filter(state, false), search, limit);
    let v = get(repo, &endpoint).await?;
    Ok(v.as_array()
        .map(|rows| rows.iter().map(issue_list_item_from_json).collect())
        .unwrap_or_default())
}

/// Full detail for one issue (its notes read alongside; they may be withheld
/// from an account that cannot see them).
pub async fn issue_view(repo: &RemoteRepository, number: &str) -> Result<WorkItemDetail, AppError> {
    let number = validate_number(number)?;
    let base = issue_endpoint(repo, &number);
    let notes_ep = format!("{base}/notes?sort=asc&order_by=created_at&per_page=100");
    let (issue, notes) = tokio::join!(get(repo, &base), get(repo, &notes_ep));
    Ok(issue_detail_from_json(
        &issue?,
        &notes.unwrap_or(Value::Null),
    ))
}

/// Comment on an issue.
pub async fn issue_comment(
    repo: &RemoteRepository,
    number: &str,
    body: &str,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    note(repo, &issue_endpoint(repo, &number), body).await
}

/// Close or reopen an issue.
pub async fn issue_set_open(
    repo: &RemoteRepository,
    number: &str,
    open: bool,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    api(
        repo,
        "PUT",
        &issue_endpoint(repo, &number),
        &[state_event(open)],
    )
    .await
    .map(|_| ())
}

/// Edit an issue's title and/or description.
pub async fn issue_edit(
    repo: &RemoteRepository,
    number: &str,
    title: Option<&str>,
    body: Option<&str>,
) -> Result<(), AppError> {
    let number = validate_number(number)?;
    let fields = edit_fields(title, body)?;
    api(repo, "PUT", &issue_endpoint(repo, &number), &fields)
        .await
        .map(|_| ())
}

/// Project members → `(username, id)` (active ones). Pure.
pub fn members_from_json(v: &Value) -> Vec<(String, u64)> {
    v.as_array()
        .map(|rows| {
            rows.iter()
                .filter(|m| m.get("state").and_then(Value::as_str).unwrap_or("active") == "active")
                .filter_map(|m| Some((opt_str(m, "username")?, m.get("id")?.as_u64()?)))
                .collect()
        })
        .unwrap_or_default()
}

/// The fields of a new issue; assignees are resolved to member ids. Pure.
pub fn issue_create_fields(
    title: &str,
    body: &str,
    labels: &[String],
    assignees: &[String],
    members: &[(String, u64)],
) -> Result<Vec<Field>, AppError> {
    let title = title.trim();
    if title.is_empty() {
        return Err(AppError::Invalid("an issue title is required".into()));
    }
    let mut fields = vec![
        Field::Raw("title", title.to_string()),
        Field::Raw("description", body.to_string()),
    ];
    if !labels.is_empty() {
        let labels = labels
            .iter()
            .map(|l| validate_arg_value("label", l))
            .collect::<Result<Vec<_>, _>>()?;
        fields.push(Field::Raw("labels", labels.join(",")));
    }
    if !assignees.is_empty() {
        let mut ids = Vec::new();
        for who in assignees {
            let who = validate_arg_value("assignee", who)?;
            let id = members
                .iter()
                .find(|(name, _)| name.eq_ignore_ascii_case(&who))
                .map(|(_, id)| *id)
                .ok_or_else(|| {
                    AppError::Invalid(format!("{who} is not a member of this project"))
                })?;
            ids.push(id.to_string());
        }
        fields.push(Field::Typed("assignee_ids", format!("[{}]", ids.join(","))));
    }
    Ok(fields)
}

async fn members(repo: &RemoteRepository) -> Result<Vec<(String, u64)>, AppError> {
    let v = get(
        repo,
        &format!("{}/members/all?per_page=100", project_endpoint(repo)),
    )
    .await?;
    Ok(members_from_json(&v))
}

/// File an issue, optionally labeled and assigned. Returns its URL.
pub async fn issue_create(
    repo: &RemoteRepository,
    title: &str,
    body: &str,
    labels: &[String],
    assignees: &[String],
) -> Result<String, AppError> {
    let people = if assignees.is_empty() {
        Vec::new()
    } else {
        members(repo).await?
    };
    let fields = issue_create_fields(title, body, labels, assignees, &people)?;
    let v = api(
        repo,
        "POST",
        &format!("{}/issues", project_endpoint(repo)),
        &fields,
    )
    .await?;
    Ok(str_of(&v, "web_url"))
}

/// Labels endpoint → labels, colors without `#`. Pure.
pub fn labels_from_json(v: &Value) -> Vec<Label> {
    v.as_array()
        .map(|rows| {
            rows.iter()
                .map(|l| Label {
                    name: str_of(l, "name"),
                    color: str_of(l, "color").trim_start_matches('#').to_string(),
                })
                .filter(|l| !l.name.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

/// The project's labels (first 100).
pub async fn labels(repo: &RemoteRepository) -> Result<Vec<Label>, AppError> {
    let v = get(
        repo,
        &format!("{}/labels?per_page=100", project_endpoint(repo)),
    )
    .await?;
    Ok(labels_from_json(&v))
}

/// People who can be assigned (active members, first 100).
pub async fn assignees(repo: &RemoteRepository) -> Result<Vec<String>, AppError> {
    Ok(members(repo)
        .await?
        .into_iter()
        .map(|(name, _)| name)
        .collect())
}

// ---------------------------------------------------------------------------
// Pipelines
// ---------------------------------------------------------------------------

/// A pipeline object → neutral run. Pure.
pub fn pipeline_from_json(v: &Value) -> PipelineRun {
    let (status, conclusion) = pipeline_status(&str_of(v, "status"));
    let reference = str_of(v, "ref");
    let name = opt_str(v, "name");
    PipelineRun {
        id: u64_of(v, "id"),
        name: name
            .clone()
            .unwrap_or_else(|| format!("#{}", u64_of(v, "iid"))),
        title: name.unwrap_or_else(|| reference.clone()),
        status: status.into(),
        conclusion: conclusion.map(str::to_string),
        branch: (!reference.is_empty()).then_some(reference),
        workflow: None,
        event: opt_str(v, "source"),
        created_at: opt_str(v, "created_at"),
        url: str_of(v, "web_url"),
    }
}

/// Recent pipelines, optionally for one branch.
pub async fn pipeline_list(
    repo: &RemoteRepository,
    branch: Option<&str>,
    limit: u32,
) -> Result<Vec<PipelineRun>, AppError> {
    let mut endpoint = format!(
        "{}/pipelines?per_page={}",
        project_endpoint(repo),
        limit.clamp(1, 100)
    );
    if let Some(b) = branch.map(str::trim).filter(|b| !b.is_empty()) {
        endpoint.push_str("&ref=");
        endpoint.push_str(&encode(b));
    }
    let v = get(repo, &endpoint).await?;
    Ok(v.as_array()
        .map(|rows| rows.iter().map(pipeline_from_json).collect())
        .unwrap_or_default())
}

/// The jobs whose logs a pipeline log shows: the failed ones (not allowed to
/// fail) when `failed`, else all, capped at [`LOG_MAX_JOBS`]. `(id, header)`.
/// Pure.
pub fn log_jobs(jobs: &Value, failed: bool) -> Vec<(u64, String)> {
    jobs.as_array()
        .map(|rows| {
            rows.iter()
                .filter(|j| {
                    !failed
                        || (str_of(j, "status") == "failed"
                            && !j
                                .get("allow_failure")
                                .and_then(Value::as_bool)
                                .unwrap_or(false))
                })
                .filter_map(|j| {
                    let id = j.get("id")?.as_u64()?;
                    Some((
                        id,
                        format!(
                            "== {} ({}) — {} ==",
                            str_of(j, "name"),
                            str_of(j, "stage"),
                            str_of(j, "status")
                        ),
                    ))
                })
                .take(LOG_MAX_JOBS)
                .collect()
        })
        .unwrap_or_default()
}

/// The runner's timestamp prefix on a trace line: `2026-12-06T18:12:41.558651Z
/// 01O ` (UTC time, a two-digit stream, `O`/`E` for stdout/stderr, then a space
/// or `+` when the line continues the previous one). Returns the rest of the
/// line.
fn strip_trace_prefix(line: &str) -> &str {
    let b = line.as_bytes();
    // `YYYY-MM-DDTHH:MM:SS` then fractional seconds, `Z`, a space, `NN[OE][+]`.
    let looks_stamped = b.len() > 28
        && b[4] == b'-'
        && b[7] == b'-'
        && b[10] == b'T'
        && b[13] == b':'
        && b[16] == b':';
    if !looks_stamped {
        return line;
    }
    let Some(z) = line.find("Z ") else {
        return line;
    };
    let rest = &line[z + 2..];
    let rb = rest.as_bytes();
    if rb.len() >= 3
        && rb[0].is_ascii_digit()
        && rb[1].is_ascii_digit()
        && matches!(rb[2], b'O' | b'E')
    {
        // `NNO ` before a line's text, `NNO+` before a continuation of it.
        let after = &rest[3..];
        return after
            .strip_prefix('+')
            .or_else(|| after.strip_prefix(' '))
            .unwrap_or(after);
    }
    line
}

/// Whether a (cleaned) trace line is one of the runner's collapsible-section
/// markers (`section_start:1796580745:prepare_executor`). Pure.
fn is_section_marker(line: &str) -> bool {
    let rest = line
        .strip_prefix("section_start:")
        .or_else(|| line.strip_prefix("section_end:"));
    rest.is_some_and(|r| {
        let mut parts = r.splitn(2, ':');
        parts
            .next()
            .is_some_and(|t| !t.is_empty() && t.bytes().all(|b| b.is_ascii_digit()))
            && parts
                .next()
                .is_some_and(|n| !n.is_empty() && !n.contains(char::is_whitespace))
    })
}

/// A job trace as text a person reads. A real trace carries the runner's
/// timestamp prefix on every line, ANSI colour sequences and the markers that
/// make GitLab's web log collapsible; none of that belongs in a plain log
/// view. Pure.
pub fn clean_trace(trace: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    for raw in trace.split('\n') {
        let line = strip_trace_prefix(raw.trim_end_matches('\r'));
        let line = crate::portscan::strip_ansi(line);
        // A carriage return overwrites the line: the last non-empty piece shows.
        let line = line
            .rsplit('\r')
            .find(|piece| !piece.is_empty())
            .unwrap_or("")
            .trim_end();
        if is_section_marker(line) {
            continue;
        }
        out.push(line.to_string());
    }
    // The runner's own preamble leaves runs of blank lines; keep at most one.
    let mut cleaned: Vec<&str> = Vec::with_capacity(out.len());
    for line in &out {
        if line.is_empty() && cleaned.last().is_none_or(|l| l.is_empty()) {
            continue;
        }
        cleaned.push(line);
    }
    cleaned.join("\n").trim_end().to_string()
}

/// The last `n` lines of `text`, with a marker when lines were dropped. Pure.
pub fn tail_lines(text: &str, n: usize) -> String {
    let lines: Vec<&str> = text.lines().collect();
    if lines.len() <= n {
        return lines.join("\n");
    }
    format!(
        "… {} earlier lines omitted …\n{}",
        lines.len() - n,
        lines[lines.len() - n..].join("\n")
    )
}

/// Join job logs under their headers, stopping at [`LOG_MAX_BYTES`]. Pure.
pub fn assemble_log(parts: &[(String, String)]) -> String {
    let mut out = String::new();
    for (header, body) in parts {
        let chunk = format!("{header}\n{}\n\n", tail_lines(body, LOG_TAIL_LINES));
        if out.len() + chunk.len() > LOG_MAX_BYTES {
            out.push_str("… further job logs omitted (size limit) …\n");
            break;
        }
        out.push_str(&chunk);
    }
    out
}

/// A pipeline's log: each selected job's log tail under a header line.
pub async fn pipeline_log(
    repo: &RemoteRepository,
    id: &str,
    failed: bool,
) -> Result<String, AppError> {
    let id = validate_number(id)?;
    let project = project_endpoint(repo);
    let jobs = get(repo, &format!("{project}/pipelines/{id}/jobs?per_page=100")).await?;
    let selected = log_jobs(&jobs, failed);
    if selected.is_empty() {
        return Ok(if failed {
            "No failed jobs in this pipeline.".into()
        } else {
            "This pipeline has no jobs.".into()
        });
    }
    let mut parts = Vec::with_capacity(selected.len());
    for (job, header) in selected {
        let body = match api_text(repo, "GET", &format!("{project}/jobs/{job}/trace"), &[]).await {
            Ok(text) => clean_trace(&text),
            Err(e) => format!("(log unavailable: {e})"),
        };
        parts.push((header, body));
    }
    Ok(assemble_log(&parts))
}

/// Retry a pipeline's failed jobs.
pub async fn pipeline_retry(repo: &RemoteRepository, id: &str) -> Result<(), AppError> {
    let id = validate_number(id)?;
    api(
        repo,
        "POST",
        &format!("{}/pipelines/{id}/retry", project_endpoint(repo)),
        &[],
    )
    .await
    .map(|_| ())
}

/// Cancel a running pipeline.
pub async fn pipeline_cancel(repo: &RemoteRepository, id: &str) -> Result<(), AppError> {
    let id = validate_number(id)?;
    api(
        repo,
        "POST",
        &format!("{}/pipelines/{id}/cancel", project_endpoint(repo)),
        &[],
    )
    .await
    .map(|_| ())
}

// ---------------------------------------------------------------------------
// small JSON helpers
// ---------------------------------------------------------------------------

fn str_of(v: &Value, key: &str) -> String {
    v.get(key).and_then(Value::as_str).unwrap_or("").to_string()
}

fn opt_str(v: &Value, key: &str) -> Option<String> {
    v.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

fn u64_of(v: &Value, key: &str) -> u64 {
    v.get(key).and_then(Value::as_u64).unwrap_or(0)
}

fn bool_of(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

/// The `username` of a user object.
fn username(v: Option<&Value>) -> Option<String> {
    v.and_then(|u| opt_str(u, "username"))
}

fn usernames(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .map(|rows| rows.iter().filter_map(|u| username(Some(u))).collect())
        .unwrap_or_default()
}

fn string_list(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

/// Contract tests: the mappers against **captured real GitLab responses**
/// (and, for the endpoints that need a signed-in account, fixtures modeled on
/// the API documentation and marked so).
#[cfg(test)]
mod fixture_tests;

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn repo() -> RemoteRepository {
        super::super::remote::identity("gitlab.example.com", "group/sub/app")
    }

    #[test]
    fn capabilities_never_borrow_github_semantics() {
        let c = capabilities();
        assert!(!c.admin_bypass && !c.reviewers && !c.linked_branches);
        assert!(!c.review_verdicts.iter().any(|v| v == "request-changes"));
        assert_eq!(c.update_branch, vec!["rebase".to_string()]);
        assert!(!c.notifications && !c.rate_limit && !c.pipeline_rerun);
    }

    #[test]
    fn glab_runs_non_interactive_with_tls_forced_on() {
        assert_eq!(GLAB.program, "glab");
        let env: std::collections::HashMap<_, _> = GLAB.env.iter().copied().collect();
        assert_eq!(env["GLAB_NO_PROMPT"], "true");
        assert_eq!(env["GLAB_SKIP_TLS_VERIFY"], "false");
        assert_eq!(env["SKIP_TLS_VERIFY"], "false");
        assert!(GLAB.env_remove.contains(&"GITLAB_HOST"));
    }

    #[test]
    fn api_args_pin_the_host_and_keep_text_untyped() {
        let args = api_args(
            "gitlab.example.com",
            "POST",
            "projects/x/notes",
            &[
                Field::Raw("body", "true".into()),
                Field::Typed("squash", "true".into()),
            ],
        );
        assert_eq!(
            args,
            [
                "api",
                "--hostname",
                "gitlab.example.com",
                "--method",
                "POST",
                "projects/x/notes",
                "-f",
                "body=true",
                "-F",
                "squash=true"
            ]
        );
    }

    #[test]
    fn project_paths_are_one_encoded_segment() {
        assert_eq!(encode("group/sub app"), "group%2Fsub%20app");
        assert_eq!(project_endpoint(&repo()), "projects/group%2Fsub%2Fapp");
        assert_eq!(
            list_endpoint(&repo(), "issues", "opened", Some(" a&b "), 500),
            "projects/group%2Fsub%2Fapp/issues?state=opened&per_page=100&order_by=updated_at&search=a%26b"
        );
    }

    #[test]
    fn auth_status_json_lists_signed_in_instances_and_ssh_hosts() {
        let out = r#"{"hosts":[
            {"host":"gitlab.com","state":"error","error":"401","api_endpoint":"","graphql_endpoint":""},
            {"host":"Git.Acme.dev","state":"success","user":"ana","ssh_host":"ssh.acme.dev","api_endpoint":"","graphql_endpoint":""}
        ]}"#;
        let list = parse_auth_status_json(out).unwrap();
        assert_eq!(list.len(), 2);
        assert!(!list[0].signed_in);
        assert_eq!(list[1].host, "git.acme.dev");
        let status = status_from_instances(true, &list);
        assert!(status.authenticated);
        assert_eq!(status.login.as_deref(), Some("ana"));
        assert_eq!(status.hosts, vec!["git.acme.dev".to_string()]);
        assert_eq!(
            inventory_from_instances(&list),
            vec![
                ("git.acme.dev".to_string(), "git.acme.dev".to_string()),
                ("ssh.acme.dev".to_string(), "git.acme.dev".to_string())
            ]
        );
        assert!(parse_auth_status_json("x gitlab.com has not been authenticated").is_none());
        let missing = status_from_instances(false, &[]);
        assert!(!missing.cli_installed && missing.message.unwrap().contains("glab"));
        let out = status_from_instances(true, &list[..1]);
        assert!(!out.authenticated && out.message.unwrap().contains("glab auth login"));
    }

    #[test]
    fn states_and_merge_statuses_map_to_the_neutral_values() {
        assert_eq!(neutral_state("opened"), "OPEN");
        assert_eq!(neutral_state("locked"), "CLOSED");
        assert_eq!(neutral_state("merged"), "MERGED");
        assert_eq!(state_filter("merged", false), "opened");
        assert_eq!(state_filter("merged", true), "merged");
        assert_eq!(state_filter("ALL", true), "all");
        assert_eq!(mergeable_from("conflict"), "CONFLICTING");
        assert_eq!(mergeable_from("checking"), "UNKNOWN");
        assert_eq!(merge_state_status("need_rebase"), "BEHIND");
        assert_eq!(merge_state_status("not_approved"), "BLOCKED");
        assert_eq!(merge_state_status("draft_status"), "DRAFT");
        assert_eq!(merge_state_status("mergeable"), "CLEAN");
        assert_eq!(merge_state_status("unchecked"), "UNKNOWN");
    }

    #[test]
    fn jobs_and_pipelines_map_to_buckets_and_conclusions() {
        assert_eq!(job_bucket("failed", false), "fail");
        assert_eq!(job_bucket("failed", true), "skip");
        assert_eq!(job_bucket("manual", false), "skip");
        assert_eq!(job_bucket("running", false), "pending");
        assert_eq!(
            pipeline_status("manual"),
            ("completed", Some("action_required"))
        );
        assert_eq!(pipeline_status("pending"), ("queued", None));
        assert_eq!(pipeline_summary(Some("failed")).state, "failure");
        assert_eq!(pipeline_summary(Some("running")).state, "pending");
        assert_eq!(pipeline_summary(None).state, "none");
    }

    #[test]
    fn drafts_are_the_title_prefix() {
        assert_eq!(draft_title("Fix it", true), "Draft: Fix it");
        assert_eq!(draft_title("Draft: Fix it", true), "Draft: Fix it");
        assert_eq!(draft_title("draft:Fix it", false), "Fix it");
        assert_eq!(draft_title("[Draft] Fix it", false), "Fix it");
        assert_eq!(draft_title("WIP: Fix it", false), "Fix it");
        assert_eq!(strip_draft("Drafting rules"), "Drafting rules");
    }

    #[test]
    fn merges_are_head_guarded_and_never_bypass() {
        let opts = |method: &str, sha: Option<&str>| MergeOptions {
            method: method.into(),
            delete_branch: true,
            auto: true,
            admin: false,
            match_head_commit: sha.map(str::to_string),
        };
        assert!(merge_fields(&opts("merge", None)).is_err());
        assert!(merge_fields(&opts("rebase", Some("abc123"))).is_err());
        assert!(merge_fields(&opts("merge", Some("abc; rm"))).is_err());
        let fields = merge_fields(&opts("squash", Some("abc123"))).unwrap();
        assert_eq!(
            fields,
            vec![
                Field::Raw("sha", "abc123".into()),
                Field::Typed("squash", "true".into()),
                Field::Typed("should_remove_source_branch", "true".into()),
                Field::Typed("merge_when_pipeline_succeeds", "true".into()),
            ]
        );
        let admin = MergeOptions {
            admin: true,
            ..opts("merge", Some("abc123"))
        };
        assert!(merge_fields(&admin).is_err());
    }

    #[test]
    fn create_fields_validate_branches_and_mark_drafts() {
        let opts = ChangeRequestCreateOptions {
            title: "Add it".into(),
            body: "Why".into(),
            base: None,
            head: None,
            draft: true,
        };
        let f = create_fields("feat/x", "main", &opts).unwrap();
        assert!(f.contains(&Field::Raw("title", "Draft: Add it".into())));
        assert!(f.contains(&Field::Raw("source_branch", "feat/x".into())));
        assert!(create_fields("main", "main", &opts).is_err());
        assert!(create_fields("-x", "main", &opts).is_err());
        let untitled = ChangeRequestCreateOptions {
            title: " ".into(),
            ..opts
        };
        assert!(create_fields("a", "b", &untitled).is_err());
    }

    #[test]
    fn edit_and_state_fields() {
        assert!(edit_fields(None, None).is_err());
        assert_eq!(
            edit_fields(Some(" T "), Some("")).unwrap(),
            vec![
                Field::Raw("title", "T".into()),
                Field::Raw("description", String::new())
            ]
        );
        assert_eq!(
            state_event(false),
            Field::Raw("state_event", "close".into())
        );
        assert_eq!(
            state_event(true),
            Field::Raw("state_event", "reopen".into())
        );
    }

    #[test]
    fn issue_assignees_resolve_to_member_ids() {
        let members = members_from_json(&json!([
            {"id": 7, "username": "ana", "state": "active"},
            {"id": 8, "username": "bo", "state": "blocked"}
        ]));
        assert_eq!(members, vec![("ana".to_string(), 7)]);
        let f = issue_create_fields(
            "Bug",
            "",
            &["bug".into(), "ui".into()],
            &["Ana".into()],
            &members,
        )
        .unwrap();
        assert!(f.contains(&Field::Raw("labels", "bug,ui".into())));
        assert!(f.contains(&Field::Typed("assignee_ids", "[7]".into())));
        assert!(issue_create_fields("Bug", "", &[], &["bo".into()], &members).is_err());
        assert!(issue_create_fields("Bug", "", &["-x".into()], &[], &members).is_err());
        assert!(issue_create_fields(" ", "", &[], &[], &members).is_err());
    }

    #[test]
    fn diff_chunks_carry_git_headers_for_every_change_kind() {
        let added = json!({"old_path":"a.rs","new_path":"a.rs","new_file":true,"b_mode":"100644","diff":"@@ -0,0 +1 @@\n+x\n"});
        assert_eq!(
            diff_chunk(&added),
            "diff --git a/a.rs b/a.rs\nnew file mode 100644\n--- /dev/null\n+++ b/a.rs\n@@ -0,0 +1 @@\n+x\n"
        );
        let gone = json!({"old_path":"b.rs","new_path":"b.rs","deleted_file":true,"a_mode":"100644","diff":"@@ -1 +0,0 @@\n-y"});
        assert!(diff_chunk(&gone).contains("--- a/b.rs\n+++ /dev/null\n@@ -1 +0,0 @@\n-y\n"));
        let moved = json!({"old_path":"c.rs","new_path":"d.rs","renamed_file":true,"diff":""});
        assert!(diff_chunk(&moved).contains("rename from c.rs\nrename to d.rs\n"));
        assert_eq!(count_changes("@@ -1 +1 @@\n-a\n+b\n+c\n context"), (2, 1));
    }

    #[test]
    fn system_notes_become_short_events_and_approvals_reviews() {
        let notes = json!([
            {"body":"Looks good","system":false,"author":{"username":"ana"},"created_at":"t1"},
            {"body":"approved this merge request","system":true,"author":{"username":"bo"}},
            {"body":"added 2 commits\n\n<ul><li>abc</li></ul>","system":true,"author":{"username":"cy"}}
        ]);
        let t = timeline_from_notes(&notes);
        assert_eq!(t[0].event, "commented");
        assert_eq!(t[0].body.as_deref(), Some("Looks good"));
        assert_eq!(
            (t[1].event.as_str(), t[1].state.as_deref()),
            ("reviewed", Some("APPROVED"))
        );
        assert_eq!(t[2].event, "noted");
        assert_eq!(t[2].subject.as_deref(), Some("added 2 commits"));
        assert_eq!(comments_from_notes(&notes).len(), 1);
    }

    #[test]
    fn a_short_rate_limit_is_waited_out_and_a_long_one_is_not() {
        let msg = |t: &str| {
            format!("glab: HTTP 429\nglab: rate limited by burst_traffic_per_user_free_plan, retry after {t}")
        };
        assert_eq!(rate_limit_wait(&msg("2s")), Some(Duration::from_secs(2)));
        assert_eq!(rate_limit_wait(&msg("1m0s")), Some(Duration::from_secs(60)));
        assert_eq!(
            rate_limit_wait(&msg("1.5s")),
            Some(Duration::from_millis(1500))
        );
        assert_eq!(
            rate_limit_wait(&msg("250ms")),
            Some(Duration::from_millis(250))
        );
        assert_eq!(
            rate_limit_wait(&msg("1h2m3s")),
            Some(Duration::from_secs(3723))
        );
        assert_eq!(rate_limit_wait(&msg("soon")), None);
        assert_eq!(rate_limit_wait("glab: 404 Not Found"), None);
        assert_eq!(rate_limit_wait("HTTP 500 retry after 2s"), None);
        assert_eq!(rate_limit_wait("HTTP 429 with no hint"), None);
        assert!(Duration::from_secs(60) > MAX_RATE_LIMIT_WAIT);
        assert!(Duration::from_secs(2) <= MAX_RATE_LIMIT_WAIT);
    }

    #[test]
    fn html_and_markdown_system_notes_become_plain_text() {
        assert_eq!(
            plain_note("<p>changed title from <code class=\"idiff\">A &amp; B</code> to <code class=\"idiff\">A<span class=\"idiff addition\"> (edited)</span></code></p>"),
            "changed title from A & B to A (edited)"
        );
        assert_eq!(
            plain_note("marked this merge request as **ready**"),
            "marked this merge request as ready"
        );
        assert_eq!(
            plain_note("added 2 commits\n\n<ul><li>abc</li></ul>"),
            "added 2 commits"
        );
        assert_eq!(plain_note(""), "");
        assert_eq!(plain_note("a 1 &lt; 2   b"), "a 1 < 2 b");
    }

    #[test]
    fn a_title_change_note_becomes_a_renamed_event_with_the_new_title() {
        let body = "<p>changed title from <code class=\"idiff\">Old</code> to <code class=\"idiff\">New <b>one</b></code></p>";
        assert_eq!(renamed_to(body).as_deref(), Some("New one"));
        assert_eq!(renamed_to("changed the description"), None);
        assert_eq!(renamed_to("approved this merge request"), None);
        let notes = json!([
            {"body": body, "system": true, "author": {"username": "ana"}, "created_at": "t"},
            {"body": "marked this merge request as **draft**", "system": true, "author": {"username": "ana"}},
            {"body": "marked this merge request as **ready**", "system": true, "author": {"username": "ana"}},
            {"body": "assigned to @bo", "system": true, "author": {"username": "ana"}},
        ]);
        let t = timeline_from_notes(&notes);
        let kinds: Vec<&str> = t.iter().map(|e| e.event.as_str()).collect();
        assert_eq!(
            kinds,
            ["renamed", "convert_to_draft", "ready_for_review", "noted"]
        );
        assert_eq!(t[0].subject.as_deref(), Some("New one"));
        assert_eq!(t[3].subject.as_deref(), Some("assigned to @bo"));
    }

    #[test]
    fn state_and_label_events_map_and_unknown_ones_are_skipped() {
        let states = json!([
            {"state": "closed", "user": {"username": "ana"}, "created_at": "t1"},
            {"state": "locked", "user": {"username": "ana"}, "created_at": "t2"},
            {"state": "merged", "user": {"username": "bo"}, "created_at": "t3"}
        ]);
        let labels = json!([
            {"action": "add", "label": {"name": "bug", "color": "#d9534f"}, "user": {"username": "ana"}, "created_at": "t4"},
            {"action": "remove", "label": null, "user": {"username": "ana"}, "created_at": "t5"},
            {"action": "weird", "label": {"name": "x", "color": "#000"}, "created_at": "t6"}
        ]);
        let events = timeline_from_resource_events(&states, &labels);
        let kinds: Vec<(&str, Option<&str>)> = events
            .iter()
            .map(|e| (e.event.as_str(), e.label.as_deref()))
            .collect();
        assert_eq!(
            kinds,
            [("closed", None), ("merged", None), ("labeled", Some("bug"))]
        );
        assert_eq!(events[2].label_color.as_deref(), Some("d9534f"));
        assert!(timeline_from_resource_events(&Value::Null, &Value::Null).is_empty());
    }

    #[test]
    fn trace_cleaning_strips_prefixes_escapes_markers_and_carriage_returns() {
        let trace = [
            "2026-12-06T18:12:25.616386Z 00O section_start:1796580745:prepare_executor\r\u{1b}[0K",
            "2026-12-06T18:12:25.616390Z 00O+\u{1b}[0K\u{1b}[36;1mPreparing environment\u{1b}[0;m",
            "2026-12-06T18:12:41.558651Z 01O \u{1b}[32;1m$ echo hi\u{1b}[0;m",
            "2026-12-06T18:12:41.558677Z 01E boom",
            "2026-12-06T18:12:41.558678Z 00O ",
            "2026-12-06T18:12:41.558679Z 00O ",
            "progress 10%\rprogress 100%",
            "a line without a prefix",
            "2026-12-06T18:12:41.663526Z 00O section_end:1796580761:step_script\r\u{1b}[0K",
            "",
        ]
        .join("\n");
        assert_eq!(
            clean_trace(&trace),
            "Preparing environment\n$ echo hi\nboom\n\nprogress 100%\na line without a prefix"
        );
        // A line that only looks like a section marker stays.
        assert_eq!(
            clean_trace("section_start: not a marker"),
            "section_start: not a marker"
        );
        assert_eq!(clean_trace(""), "");
        // Something that looks like a timestamp but is not a runner prefix stays.
        assert_eq!(
            clean_trace("2026-12-06T18:12:41Z built it"),
            "2026-12-06T18:12:41Z built it"
        );
    }

    #[test]
    fn merge_refusals_are_explained_in_the_merge_requests_own_terms() {
        for (status, needle) in [
            ("draft_status", "draft"),
            ("ci_must_pass", "pipeline has not succeeded"),
            ("ci_still_running", "still running"),
            ("not_approved", "approval"),
            ("discussions_not_resolved", "unresolved"),
            ("need_rebase", "rebased"),
            ("conflict", "conflicts"),
            ("checking", "try again"),
        ] {
            let why = merge_block_reason(status).unwrap_or_else(|| panic!("{status}"));
            assert!(why.contains(needle), "{status}: {why}");
        }
        assert_eq!(merge_block_reason("mergeable"), None);
        assert_eq!(merge_block_reason("something_new"), None);
    }

    #[test]
    fn checkout_source_reads_forks_and_never_guesses_an_unreadable_one() {
        let same = json!({"source_branch":"feat","source_project_id":1,"target_project_id":1});
        let s = checkout_source_from(&same, None, "git@gitlab.com:g/app.git", "gitlab.com");
        assert_eq!(
            (s.head_branch.as_str(), s.fork_url, s.can_push),
            ("feat", None, true)
        );
        let fork = json!({"source_branch":"patch","source_project_id":2,"target_project_id":1,"allow_collaboration":true});
        let project =
            json!({"path_with_namespace":"ana/team/app","namespace":{"full_path":"ana/team"}});
        let s = checkout_source_from(
            &fork,
            Some(&project),
            "https://gitlab.com/g/app.git",
            "gitlab.com",
        );
        assert_eq!(
            s.fork_url.as_deref(),
            Some("https://gitlab.com/ana/team/app.git")
        );
        assert_eq!(s.fork_owner.as_deref(), Some("ana-team"));
        assert!(s.can_push);
        let hidden =
            checkout_source_from(&fork, None, "https://gitlab.com/g/app.git", "gitlab.com");
        assert!(hidden.head_branch.is_empty() && !hidden.can_push);
        // Neither a fork nor an unreadable one is ever fetched from `origin`.
        assert!(!s.same_repository && !hidden.same_repository);
    }

    #[test]
    fn logs_keep_the_tail_and_a_size_cap() {
        let text: String = (1..=500).map(|i| format!("line {i}\n")).collect();
        let tail = tail_lines(&text, 400);
        assert!(tail.starts_with("… 100 earlier lines omitted …\nline 101"));
        assert!(tail.ends_with("line 500"));
        assert_eq!(tail_lines("a\nb", 400), "a\nb");
        let big = "x".repeat(200 * 1024);
        let log = assemble_log(&[("== a ==".into(), big.clone()), ("== b ==".into(), big)]);
        assert!(log.starts_with("== a =="));
        assert!(log.ends_with("… further job logs omitted (size limit) …\n"));
    }

    #[test]
    fn merge_policy_is_unknown_without_member_settings() {
        let public = json!({"default_branch":"main"});
        let p = merge_policy_from(&public, &json!({"approvals_required": 2}), true);
        assert!(!p.known && !p.auto_merge_allowed && !p.can_administer);
        assert_eq!(p.required_approvals, 2);
        assert!(p.protected);
        let member = json!({"merge_method":"ff","squash_option":"never",
            "remove_source_branch_after_merge":true,
            "only_allow_merge_if_all_discussions_are_resolved":true});
        let p = merge_policy_from(&member, &Value::Null, true);
        assert!(p.known && p.auto_merge_allowed && p.delete_branch_on_merge);
        assert!(p.requires_thread_resolution && p.protected);
        assert_eq!(p.allowed_methods, vec!["merge".to_string()]);
        let p = merge_policy_from(
            &json!({"merge_method":"merge","squash_option":"always"}),
            &Value::Null,
            false,
        );
        assert_eq!(p.allowed_methods, vec!["squash".to_string()]);
        assert_eq!(p.default_method.as_deref(), Some("squash"));
        assert!(!p.auto_merge_allowed && !p.protected);
    }

    #[test]
    fn clone_keeps_history_and_defers_file_objects() {
        assert_eq!(
            clone_args("group/app", "/tmp/app"),
            [
                "repo",
                "clone",
                "group/app",
                "/tmp/app",
                "--",
                "--filter=blob:none"
            ]
        );
        let root = tempfile::tempdir().unwrap();
        let dest = root.path().join("uxnan").join("app");
        prepare_clone_parent(dest.to_str().unwrap()).unwrap();
        assert!(root.path().join("uxnan").is_dir());
        assert!(prepare_clone_parent("").is_err());
    }

    #[test]
    fn labels_drop_the_hash_and_issue_rows_count_notes() {
        assert_eq!(
            labels_from_json(&json!([{"name":"bug","color":"#d73a4a"},{"name":"","color":"#000"}])),
            vec![Label {
                name: "bug".into(),
                color: "d73a4a".into()
            }]
        );
        let row = issue_list_item_from_json(&json!({"iid":3,"state":"opened","title":"t",
            "user_notes_count":4,"assignees":[{"username":"ana"}],"labels":["x"]}));
        assert_eq!(
            (row.number, row.state.as_str(), row.comments),
            (3, "OPEN", 4)
        );
        assert_eq!(row.assignees, vec!["ana".to_string()]);
    }
}
