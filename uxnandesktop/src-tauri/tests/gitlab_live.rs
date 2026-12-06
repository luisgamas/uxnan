//! **Supervised live suite** — the production GitLab layer against the real,
//! allowlisted sandbox project. The written half of the GitLab validation
//! story: the offline suites prove the mappers and the runner; only this one
//! proves that a merge request really opens, rebases and merges, that a head
//! guard really refuses a stale merge, and that the pipelines, logs, notes,
//! discussions, labels and members the adapter reads are what GitLab sends.
//!
//! # Ground rules (non-negotiable)
//!
//! - **Every test is `#[ignore]`.** The required suite (`cargo test`) must run
//!   with no network and no account; nothing here is ever part of it.
//! - **Armed only by `UXNAN_GITLAB_SANDBOX`,** which must equal the one
//!   allowlisted sandbox (`luisgamas/uxnan-gitlab-sandbox`) exactly. Unset,
//!   wrong, or naming a production project → the run fails immediately with an
//!   explanation. The guard is pure and unit-tested below (those tests are
//!   *not* ignored).
//! - **The sandbox must self-identify** (the `uxnan-gitlab-sandbox` topic its
//!   creation stamped on it, and `private` visibility) — checked over the
//!   network before the first mutation, so a name collision can't be mutated
//!   either.
//! - **Every direct `glab` call the tests make is scoped to the sandbox:** the
//!   helper that reaches GitLab outside the production functions only builds
//!   endpoints under `projects/<sandbox>/…`, so a typo cannot touch another
//!   project. No token is ever read or passed: `glab` owns authentication,
//!   same as production.
//! - **Remote outcome is verified by re-reading.** A mutation asserting only
//!   "exit 0" would validate glab's exit code, not the app's claim; every
//!   write here is followed by the corresponding read.
//!
//! Run:
//!
//! ```text
//! UXNAN_GITLAB_SANDBOX=luisgamas/uxnan-gitlab-sandbox \
//!   cargo test --test gitlab_live -- --ignored --nocapture --test-threads=1
//! ```
//!
//! The sandbox needs only what `docs/gitlab-sandbox-runbook.md` describes: a
//! private project with a `main` branch and the trivial `.gitlab-ci.yml`
//! (a passing job, a failing job allowed to fail, and a 2-minute sleep).

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use serde_json::Value;
use uxnan_desktop_lib::source::{
    self, gitlab, ChangeRequestDetail, ItemKind, MergeOptions, RemoteRepository, SourceProviderId,
};

/// The one project this suite may mutate.
const SANDBOX: &str = "luisgamas/uxnan-gitlab-sandbox";

/// Refused by name even if someone edits [`SANDBOX`]: the production monorepo
/// this code lives in (mirrored on GitLab or not).
const FORBIDDEN: [&str; 1] = ["luisgamas/uxnan"];

/// The topic the sandbox was created with; re-checked live before any mutation.
const SANDBOX_TOPIC: &str = "uxnan-gitlab-sandbox";

const HOST: &str = "gitlab.com";

// ---------------------------------------------------------------------------
// the guard (pure, unit-tested WITHOUT --ignored)
// ---------------------------------------------------------------------------

/// Validate a `UXNAN_GITLAB_SANDBOX` value. `Err` carries the full refusal.
fn validate_sandbox_env(value: Option<&str>) -> Result<String, String> {
    let Some(raw) = value else {
        return Err(format!(
            "UXNAN_GITLAB_SANDBOX is not set.\n\n\
             The gitlab_live tests MUTATE a real GitLab project, so they refuse to\n\
             guess which one. Create the sandbox (see docs/gitlab-sandbox-runbook.md),\n\
             then arm this run with:\n\n  \
             UXNAN_GITLAB_SANDBOX={SANDBOX}\n\n\
             That exact value is the only one accepted."
        ));
    };
    let value = raw.trim();
    if value.is_empty() {
        return Err("UXNAN_GITLAB_SANDBOX is empty — refusing to guess a project.".to_string());
    }
    if FORBIDDEN.contains(&value) {
        return Err(format!(
            "UXNAN_GITLAB_SANDBOX points at {value}, which is a PRODUCTION project.\n\
             This suite will never mutate it. Use the disposable sandbox: {SANDBOX}"
        ));
    }
    if value != SANDBOX {
        return Err(format!(
            "UXNAN_GITLAB_SANDBOX is \"{value}\", but the only allowlisted sandbox is\n\
             \"{SANDBOX}\". Refusing: mutations must never follow a value nobody meant."
        ));
    }
    Ok(value.to_string())
}

/// The armed sandbox, or a panic that explains exactly what to do.
fn sandbox() -> String {
    match validate_sandbox_env(std::env::var("UXNAN_GITLAB_SANDBOX").ok().as_deref()) {
        Ok(path) => path,
        Err(msg) => panic!("\n{msg}\n"),
    }
}

#[test]
fn guard_refuses_when_unset() {
    let err = validate_sandbox_env(None).unwrap_err();
    assert!(err.contains("UXNAN_GITLAB_SANDBOX is not set"));
    assert!(err.contains(SANDBOX), "the message must name the fix");
    assert!(err.contains("runbook"), "and point at the runbook");
}

#[test]
fn guard_refuses_the_production_project_by_name() {
    let err = validate_sandbox_env(Some("luisgamas/uxnan")).unwrap_err();
    assert!(err.contains("PRODUCTION"), "got {err:?}");
    assert!(err.contains(SANDBOX));
}

#[test]
fn guard_refuses_anything_not_exactly_the_allowlist() {
    for wrong in [
        "luisgamas/uxnan-gitlab-sandbox-2",
        "someone-else/uxnan-gitlab-sandbox",
        "LUISGAMAS/UXNAN-GITLAB-SANDBOX",
        "https://gitlab.com/luisgamas/uxnan-gitlab-sandbox",
        "luisgamas/uxnan-gitlab-sandbox/sub",
        "",
        "   ",
    ] {
        assert!(
            validate_sandbox_env(Some(wrong)).is_err(),
            "{wrong:?} must be refused"
        );
    }
    assert_eq!(validate_sandbox_env(Some(SANDBOX)).unwrap(), SANDBOX);
    // Only trimming is tolerated — an exact value with stray whitespace is
    // still unambiguous.
    assert_eq!(
        validate_sandbox_env(Some(" luisgamas/uxnan-gitlab-sandbox ")).unwrap(),
        SANDBOX
    );
}

// ---------------------------------------------------------------------------
// live helpers (used by #[ignore] tests only)
// ---------------------------------------------------------------------------

/// Run a command directly. Only used by the ignored tests; panics with stderr
/// on failure.
fn run(cmd: &str, args: &[&str], dir: Option<&Path>) -> String {
    let mut c = Command::new(cmd);
    c.args(args);
    if let Some(dir) = dir {
        c.current_dir(dir);
    }
    let out = c.output().unwrap_or_else(|e| panic!("spawn {cmd}: {e}"));
    if !out.status.success() {
        panic!(
            "{cmd} {} failed ({}):\n{}",
            args.join(" "),
            out.status,
            String::from_utf8_lossy(&out.stderr)
        );
    }
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

/// `glab api` against one endpoint **under the sandbox project** — the only way
/// this suite reaches GitLab outside the production functions. `suffix` is
/// appended to `projects/<sandbox>` (e.g. `/labels`), so no other project can
/// be named. `json` is sent as the request body when present.
fn sandbox_api(method: &str, suffix: &str, json: Option<&Value>) -> Result<Value, String> {
    assert!(
        suffix.is_empty() || suffix.starts_with('/'),
        "a sandbox endpoint suffix starts with '/': {suffix:?}"
    );
    let endpoint = format!("projects/{}{suffix}", gitlab::encode(SANDBOX));
    let mut c = Command::new("glab");
    c.args(["api", "--hostname", HOST, "--method", method, &endpoint]);
    let body_file = json.map(|body| {
        let path = std::env::temp_dir().join(format!(
            "uxnan-gitlab-live-{}-{}.json",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or_default()
        ));
        std::fs::write(&path, body.to_string()).expect("write request body");
        path
    });
    if let Some(path) = &body_file {
        c.args(["-H", "Content-Type: application/json", "--input"])
            .arg(path);
    }
    // The free plan's burst limit answers how long to wait; a supervised run
    // waits it out (the app itself only waits short ones).
    let mut out = c.output().expect("spawn glab");
    for _ in 0..3 {
        let said = format!(
            "{}{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        match gitlab::rate_limit_wait(&said) {
            Some(wait) if !out.status.success() => {
                std::thread::sleep(wait + Duration::from_secs(1));
                out = c.output().expect("spawn glab");
            }
            _ => break,
        }
    }
    if let Some(path) = body_file {
        let _ = std::fs::remove_file(path);
    }
    if !out.status.success() {
        return Err(format!(
            "{}{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        ));
    }
    let text = String::from_utf8_lossy(&out.stdout);
    if text.trim().is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(&text).map_err(|e| format!("not JSON ({e}): {text}"))
}

fn api_get(suffix: &str) -> Value {
    sandbox_api("GET", suffix, None).unwrap_or_else(|e| panic!("GET {suffix}: {e}"))
}

/// The second lock on the door: beyond the exact name, the project itself must
/// carry the sandbox topic its creation stamped on it, and be private.
fn assert_sandbox_marker() {
    let project = api_get("");
    assert_eq!(
        project["path_with_namespace"], SANDBOX,
        "the API answered for a different project"
    );
    assert_eq!(project["visibility"], "private", "the sandbox is private");
    let topics = project["topics"].as_array().cloned().unwrap_or_default();
    assert!(
        topics.iter().any(|t| t == SANDBOX_TOPIC),
        "{SANDBOX} does not carry the '{SANDBOX_TOPIC}' topic. Refusing to mutate: \
         create the sandbox per docs/gitlab-sandbox-runbook.md so it self-identifies, \
         or you are pointing at the wrong project."
    );
}

/// A unique, greppable suffix so retried runs never collide and leftovers are
/// attributable (`uxnan-live-<epoch-secs>`).
fn run_tag() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("clock")
        .as_secs();
    format!("uxnan-live-{secs}")
}

/// Poll `check` every 2 s until it returns `Some`, or panic after `secs`.
async fn wait_for<T, F, Fut>(what: &str, secs: u64, mut check: F) -> T
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = Option<T>>,
{
    for _ in 0..(secs / 2).max(1) {
        if let Some(v) = check().await {
            return v;
        }
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
    panic!("timed out after {secs}s waiting for: {what}");
}

/// A clone of the sandbox through the production clone path, and the identity
/// the production resolver gives it.
struct Sandbox {
    _tmp: tempfile::TempDir,
    dir: PathBuf,
    repo: RemoteRepository,
}

/// Hand git the credentials `glab` holds, for this test process only.
///
/// `glab repo clone` and the suite's own pushes run plain `git`, which asks
/// whatever credential helper the machine has (on macOS, the Keychain helper —
/// whose entry for gitlab.com can be a stale one). `glab auth git-credential`
/// answers with the signed-in session instead. Nothing is written to any git
/// config: the helper travels in the environment of the children only.
fn use_glab_git_credentials() {
    for (k, v) in [
        ("GIT_CONFIG_COUNT", "2"),
        ("GIT_CONFIG_KEY_0", "credential.helper"),
        ("GIT_CONFIG_VALUE_0", ""),
        ("GIT_CONFIG_KEY_1", "credential.helper"),
        ("GIT_CONFIG_VALUE_1", "!glab auth git-credential"),
        ("GIT_TERMINAL_PROMPT", "0"),
    ] {
        std::env::set_var(k, v);
    }
}

impl Sandbox {
    async fn clone() -> Self {
        let path = sandbox();
        assert_eq!(path, SANDBOX);
        assert_sandbox_marker();
        use_glab_git_credentials();
        let tmp = tempfile::tempdir().expect("tempdir");
        let dir = tmp.path().join("sandbox");
        gitlab::clone(SANDBOX, &dir.to_string_lossy())
            .await
            .expect("clone the sandbox through glab");
        let ctx = source::context(&dir.to_string_lossy())
            .await
            .expect("the clone has an origin");
        assert_eq!(ctx.provider, Some(SourceProviderId::Gitlab));
        assert_eq!(
            ctx.repository.full_path, SANDBOX,
            "the clone tracks the sandbox"
        );
        assert_eq!(ctx.repository.host, HOST);
        Self {
            repo: ctx.repository,
            dir,
            _tmp: tmp,
        }
    }

    fn path(&self) -> String {
        self.dir.to_string_lossy().into_owned()
    }

    /// A branch off `origin/main` with one new file, pushed.
    fn push_branch(&self, branch: &str, file: &str, content: &str) {
        run("git", &["fetch", "-q", "origin"], Some(&self.dir));
        run(
            "git",
            &["checkout", "-q", "-B", branch, "origin/main"],
            Some(&self.dir),
        );
        std::fs::write(self.dir.join(file), content).expect("write file");
        run("git", &["add", file], Some(&self.dir));
        run(
            "git",
            &["commit", "-q", "-m", &format!("test: {branch}")],
            Some(&self.dir),
        );
        run(
            "git",
            &["push", "-q", "-u", "origin", branch],
            Some(&self.dir),
        );
    }

    /// A new commit on top of `branch` (already checked out), pushed.
    fn push_more(&self, file: &str, content: &str) {
        std::fs::write(self.dir.join(file), content).expect("write file");
        run("git", &["add", file], Some(&self.dir));
        run(
            "git",
            &["commit", "-q", "-m", "test: more"],
            Some(&self.dir),
        );
        run("git", &["push", "-q"], Some(&self.dir));
    }

    /// Best-effort removal of a remote branch the test created.
    fn delete_remote_branch(&self, branch: &str) {
        let _ = sandbox_api(
            "DELETE",
            &format!("/repository/branches/{}", gitlab::encode(branch)),
            None,
        );
    }

    /// Open a merge request for `branch` and return its number.
    async fn open_mr(&self, branch: &str, title: &str, draft: bool) -> String {
        let url = source::change_create(
            &self.path(),
            serde_json::from_value(serde_json::json!({
                "title": title,
                "body": "Opened by gitlab_live; closed or merged by the same run.",
                "base": "main",
                "head": branch,
                "draft": draft,
            }))
            .expect("create options"),
        )
        .await
        .expect("change create");
        assert!(url.contains("/-/merge_requests/"), "unexpected url {url}");
        number_from_url(&url)
    }

    async fn view(&self, number: &str) -> ChangeRequestDetail {
        source::change_view(&self.path(), number)
            .await
            .expect("change view")
    }

    /// Wait until GitLab says the merge request can be merged, and return the
    /// head commit the merge must be guarded by.
    async fn wait_mergeable(&self, number: &str) -> String {
        let dir = self.path();
        wait_for("the merge request to become mergeable", 90, || async {
            let info = source::merge_info(&dir, number, "main").await.ok()?;
            let state = info.state?;
            println!(
                "  merge state: status={} mergeable={:?}",
                state.status, state.mergeable
            );
            (state.mergeable.as_deref() == Some("MERGEABLE"))
                .then_some(state.head_oid)
                .flatten()
        })
        .await
    }
}

/// The trailing number of a merge-request / issue URL.
fn number_from_url(url: &str) -> String {
    url.trim_end_matches('/')
        .rsplit('/')
        .next()
        .unwrap_or_else(|| panic!("no number in {url}"))
        .to_string()
}

fn merge_opts(method: &str, head: &str, delete_branch: bool) -> MergeOptions {
    serde_json::from_value(serde_json::json!({
        "method": method,
        "deleteBranch": delete_branch,
        "matchHeadCommit": head,
    }))
    .expect("merge options")
}

/// Post a discussion anchored to a line of the merge request's diff — the app
/// only reads review threads, so the suite creates the fixture directly.
fn post_inline_discussion(number: &str, body: &str, path: &str, new_line: u64) -> String {
    let mr = api_get(&format!("/merge_requests/{number}"));
    let refs = &mr["diff_refs"];
    let created = sandbox_api(
        "POST",
        &format!("/merge_requests/{number}/discussions"),
        Some(&serde_json::json!({
            "body": body,
            "position": {
                "position_type": "text",
                "base_sha": refs["base_sha"],
                "start_sha": refs["start_sha"],
                "head_sha": refs["head_sha"],
                "new_path": path,
                "old_path": path,
                "new_line": new_line,
            }
        })),
    )
    .expect("create the inline discussion");
    created["id"].as_str().expect("discussion id").to_string()
}

// ---------------------------------------------------------------------------
// live tests — every one #[ignore]; see the module doc for how to run them
// ---------------------------------------------------------------------------

/// Reads only: the signed-in account, the host inventory, the clone, the
/// context, branches, labels, members and pipelines resolve through the
/// production functions. The gentlest first step of a supervised run.
#[tokio::test]
#[ignore = "mutates nothing, but requires glab + the allowlisted sandbox (UXNAN_GITLAB_SANDBOX)"]
async fn gitlab_live_status_context_and_reads_resolve_the_sandbox() {
    let sb = Sandbox::clone().await;

    let status = gitlab::status().await;
    assert!(status.cli_installed && status.authenticated, "{status:?}");
    assert_eq!(status.host.as_deref(), Some(HOST), "{status:?}");
    assert!(status.login.is_some());
    assert!(status.hosts.iter().any(|h| h == HOST));
    println!("status: login present, hosts={:?}", status.hosts);
    let inventory = gitlab::host_inventory().await;
    assert!(inventory
        .iter()
        .any(|(alias, host)| alias == HOST && host == HOST));

    let ctx = source::context(&sb.path()).await.expect("context");
    let caps = ctx.capabilities.expect("a GitLab project has capabilities");
    assert!(caps.change_write && caps.pipelines);
    assert_eq!(ctx.branch.as_deref(), Some("main"));

    let branches = source::branches(&sb.path()).await.expect("branches");
    assert_eq!(branches.default_base, "main");
    assert!(branches.remote.iter().any(|b| b == "main"));
    assert_eq!(
        gitlab::default_branch(&sb.repo).await.as_deref(),
        Some("main")
    );

    let people = source::assignees(&sb.path()).await.expect("assignees");
    assert!(
        people
            .iter()
            .any(|p| Some(p.as_str()) == status.login.as_deref()),
        "the signed-in owner is a member: {people:?}"
    );
    let labels = source::labels(&sb.path()).await.expect("labels");
    println!("labels: {labels:?}");

    let runs = source::pipeline_list(&sb.path(), Some("main"), 10)
        .await
        .expect("pipelines");
    assert!(!runs.is_empty(), "the sandbox has run its CI file on main");
    println!("pipeline rows: {runs:?}");

    let open = source::change_list(&sb.path(), "open", None, 20)
        .await
        .expect("open merge requests");
    let all = source::change_list(&sb.path(), "all", None, 50)
        .await
        .expect("all merge requests");
    assert!(all.len() >= open.len());
}

/// Labels, members and the whole issue lifecycle: create a label (direct —
/// the app only reads labels), file a labeled and assigned issue, edit it,
/// comment, close, reopen, close; every step re-read through the production
/// views.
#[tokio::test]
#[ignore = "MUTATES the sandbox project — run supervised per docs/gitlab-sandbox-runbook.md"]
async fn gitlab_live_issue_lifecycle_is_verified_remotely() {
    let sb = Sandbox::clone().await;
    let dir = sb.path();
    let tag = run_tag();
    let me = gitlab::status().await.login.expect("login");

    // The label the issue is filed under: create it once, reuse it after.
    let existing = source::labels(&dir).await.expect("labels");
    if !existing.iter().any(|l| l.name == "bug") {
        sandbox_api(
            "POST",
            "/labels",
            Some(&serde_json::json!({"name": "bug", "color": "#d9534f"})),
        )
        .expect("create the bug label");
    }
    let labels = source::labels(&dir).await.expect("labels after");
    let bug = labels.iter().find(|l| l.name == "bug").expect("bug label");
    assert_eq!(bug.color, "d9534f", "the color arrives without its '#'");

    let title = format!("Live validation issue {tag}");
    let url = source::work_item_create(
        &dir,
        &title,
        "Created by gitlab_live; safe to close.",
        &["bug".to_string()],
        std::slice::from_ref(&me),
    )
    .await
    .expect("issue create");
    assert!(
        url.contains("/-/issues/") || url.contains("/-/work_items/"),
        "unexpected url {url}"
    );
    let number = number_from_url(&url);

    assert_eq!(
        source::item_kind(&dir, &number).await.expect("kind"),
        ItemKind::WorkItem,
        "on GitLab a bare number is always an issue"
    );
    let seen = source::work_item_view(&dir, &number).await.expect("view");
    assert_eq!(seen.title, title, "remote outcome, not exit code");
    assert_eq!(seen.state, "OPEN");
    assert!(
        seen.labels.contains(&"bug".to_string()),
        "{:?}",
        seen.labels
    );
    assert_eq!(seen.assignees, vec![me.clone()]);
    assert_eq!(seen.author.as_deref(), Some(me.as_str()));

    let renamed_title = format!("{title} (edited)");
    source::work_item_edit(&dir, &number, Some(&renamed_title), None)
        .await
        .expect("issue edit");
    source::work_item_comment(&dir, &number, "A comment from the live suite.")
        .await
        .expect("issue comment");
    let seen = source::work_item_view(&dir, &number)
        .await
        .expect("re-view");
    assert_eq!(seen.title, renamed_title);
    assert_eq!(seen.comments.len(), 1, "{:?}", seen.comments);
    assert_eq!(seen.comments[0].body, "A comment from the live suite.");

    let timeline = source::timeline(&dir, ItemKind::WorkItem, &number)
        .await
        .expect("issue timeline");
    println!(
        "issue timeline kinds: {:?}",
        timeline
            .iter()
            .map(|e| (&e.event, &e.subject))
            .collect::<Vec<_>>()
    );
    assert!(timeline.iter().any(|e| e.event == "commented"));
    let renamed = timeline
        .iter()
        .find(|e| e.event == "renamed")
        .expect("the title change is a renamed event");
    assert_eq!(renamed.subject.as_deref(), Some(renamed_title.as_str()));
    assert!(
        timeline
            .iter()
            .all(|e| e.subject.as_deref().is_none_or(|s| !s.contains('<'))),
        "no raw HTML reaches the timeline: {timeline:?}"
    );

    let listed = source::work_item_list(&dir, "open", Some(&tag), 20)
        .await
        .expect("issue search");
    assert!(
        listed.iter().any(|i| i.number.to_string() == number),
        "the search finds it: {listed:?}"
    );

    source::work_item_set_open(&dir, &number, false)
        .await
        .expect("close");
    assert_eq!(
        source::work_item_view(&dir, &number).await.unwrap().state,
        "CLOSED"
    );
    source::work_item_set_open(&dir, &number, true)
        .await
        .expect("reopen");
    assert_eq!(
        source::work_item_view(&dir, &number).await.unwrap().state,
        "OPEN"
    );
    // Leave it closed: the cleanup posture is "nothing left open".
    source::work_item_set_open(&dir, &number, false)
        .await
        .expect("final close");
    assert_eq!(
        source::work_item_view(&dir, &number).await.unwrap().state,
        "CLOSED"
    );
    let kinds: Vec<String> = source::timeline(&dir, ItemKind::WorkItem, &number)
        .await
        .expect("timeline after the state changes")
        .into_iter()
        .map(|e| e.event)
        .collect();
    println!("issue timeline after close/reopen/close: {kinds:?}");
    for want in ["closed", "reopened"] {
        assert!(
            kinds.iter().any(|k| k == want),
            "a {want} event is on the timeline (GitLab keeps it out of the notes): {kinds:?}"
        );
    }
}

/// MR lifecycle on an unprotected `main`: branch → push → create → comment →
/// inline discussion → review comment → approve → edit → close/reopen →
/// merge (squash, head-guarded, branch deleted) → verify MERGED.
///
/// Single-account approval is **recorded, not assumed**: the outcome of
/// approving one's own merge request is printed verbatim.
#[tokio::test]
#[ignore = "MUTATES the sandbox project — run supervised per docs/gitlab-sandbox-runbook.md"]
async fn gitlab_live_mr_lifecycle_create_review_merge() {
    let sb = Sandbox::clone().await;
    let dir = sb.path();
    let tag = run_tag();
    let branch = format!("feat/{tag}");
    let me = gitlab::status().await.login.expect("login");

    sb.push_branch(&branch, &format!("{tag}.txt"), "one\ntwo\nthree\n");
    let number = sb
        .open_mr(&branch, &format!("Live validation MR {tag}"), false)
        .await;

    // Reads: detail, summary for the branch, list, diff.
    let detail = sb.view(&number).await;
    assert_eq!(detail.state, "OPEN");
    assert!(!detail.is_draft);
    assert_eq!(detail.head_branch.as_deref(), Some(branch.as_str()));
    assert_eq!(detail.base_branch.as_deref(), Some("main"));
    assert_eq!(detail.author.as_deref(), Some(me.as_str()));
    assert_eq!(detail.changed_files, 1, "{:?}", detail.files);
    assert_eq!(detail.additions, 3);
    assert_eq!(detail.commits.len(), 1, "{:?}", detail.commits);
    assert!(!detail.url.is_empty());

    let for_branch = gitlab::change_for_branch(&sb.repo, &branch)
        .await
        .expect("the branch has an open merge request");
    assert_eq!(for_branch.number.to_string(), number);
    let listed = source::change_list(&dir, "open", Some(&tag), 20)
        .await
        .expect("list");
    assert!(
        listed.iter().any(|m| m.number.to_string() == number),
        "{listed:?}"
    );
    let diff = source::change_diff(&dir, &number).await.expect("diff");
    assert!(
        diff.contains(&format!("{tag}.txt")) && diff.contains("+two"),
        "{diff}"
    );

    assert_eq!(
        detail.review_decision, None,
        "GitLab says approved:true when nothing requires approval — nobody approved yet"
    );

    // Writes, each re-read.
    source::change_comment(&dir, &number, "Conversation comment from the live suite.")
        .await
        .expect("comment");
    let discussion = post_inline_discussion(
        &number,
        "Inline note from the live suite.",
        &format!("{tag}.txt"),
        2,
    );
    println!("inline discussion id present: {}", !discussion.is_empty());
    source::change_review(
        &dir,
        &number,
        "comment",
        Some("Review comment from the live suite."),
    )
    .await
    .expect("review comment");
    let approve = source::change_review(&dir, &number, "approve", None).await;
    println!("self-approve outcome (verbatim): {approve:?}");

    let detail = sb.view(&number).await;
    println!("comments: {:?}", detail.comments);
    println!("reviews: {:?}", detail.reviews);
    assert!(
        detail
            .comments
            .iter()
            .any(|c| c.body.contains("Conversation comment from the live suite.")),
        "the conversation comment is read back"
    );
    if approve.is_ok() {
        assert_eq!(detail.review_decision.as_deref(), Some("APPROVED"));
        assert!(
            detail.reviews.iter().any(|r| r.state == "APPROVED"),
            "an approval GitLab accepted must read back: {:?}",
            detail.reviews
        );
    }

    let threads = source::review_threads(&dir, &number)
        .await
        .expect("threads");
    println!("threads: {threads:?}");
    let thread = threads
        .iter()
        .find(|t| t.path.as_deref() == Some(&format!("{tag}.txt")))
        .expect("the inline discussion is an unresolved thread");
    assert_eq!(thread.line, Some(2));
    assert_eq!(thread.comments[0].body, "Inline note from the live suite.");

    let timeline = source::timeline(&dir, ItemKind::Change, &number)
        .await
        .expect("timeline");
    println!(
        "mr timeline: {:?}",
        timeline
            .iter()
            .map(|e| (&e.event, &e.subject, &e.state))
            .collect::<Vec<_>>()
    );
    assert!(timeline.iter().any(|e| e.event == "commented"));
    assert!(timeline.iter().any(|e| e.event == "reviewed"));

    source::change_edit(
        &dir,
        &number,
        Some(&format!("Live validation MR {tag} (edited)")),
        Some("Edited body."),
    )
    .await
    .expect("edit");
    let detail = sb.view(&number).await;
    assert!(detail.title.ends_with("(edited)"));
    assert_eq!(detail.body, "Edited body.");

    source::change_set_open(&dir, &number, false)
        .await
        .expect("close");
    assert_eq!(sb.view(&number).await.state, "CLOSED");
    source::change_set_open(&dir, &number, true)
        .await
        .expect("reopen");
    assert_eq!(sb.view(&number).await.state, "OPEN");

    // Merge, head-guarded.
    let info = source::merge_info(&dir, &number, "main")
        .await
        .expect("merge info");
    println!("merge policy: {:?}", info.policy);
    assert!(info.policy.known, "the project answered");
    assert!(info.policy.allowed_methods.iter().any(|m| m == "squash"));
    let head = sb.wait_mergeable(&number).await;
    source::change_merge(&dir, &number, merge_opts("squash", &head, true))
        .await
        .expect("merge");

    let merged = wait_for("the merge to settle", 60, || async {
        let d = sb.view(&number).await;
        (d.state == "MERGED").then_some(d)
    })
    .await;
    assert_eq!(merged.state, "MERGED", "remote outcome, not exit code");
    let timeline = source::timeline(&dir, ItemKind::Change, &number)
        .await
        .expect("timeline after merge");
    println!(
        "timeline after merge: {:?}",
        timeline
            .iter()
            .map(|e| (&e.event, &e.subject))
            .collect::<Vec<_>>()
    );
    let kinds: Vec<&str> = timeline.iter().map(|e| e.event.as_str()).collect();
    for want in ["closed", "reopened", "merged", "renamed"] {
        assert!(
            kinds.contains(&want),
            "a {want} event is on the timeline: {kinds:?}"
        );
    }
    assert!(
        timeline
            .iter()
            .all(|e| e.subject.as_deref().is_none_or(|s| !s.contains('<'))),
        "no raw HTML reaches the timeline"
    );
    sb.delete_remote_branch(&branch);
}

/// The head guard against a stale head: push after reading the sha, then
/// merge with the old one — GitLab must refuse, and the MR must still be open
/// afterwards. This is the mid-review-push race the `sha` field exists for.
#[tokio::test]
#[ignore = "MUTATES the sandbox project — run supervised per docs/gitlab-sandbox-runbook.md"]
async fn gitlab_live_stale_head_merge_is_refused() {
    let sb = Sandbox::clone().await;
    let dir = sb.path();
    let tag = run_tag();
    let branch = format!("feat/{tag}-stale");

    sb.push_branch(&branch, &format!("{tag}-stale.txt"), "v1\n");
    let number = sb
        .open_mr(&branch, &format!("Stale-head validation {tag}"), false)
        .await;
    let stale_head = sb.wait_mergeable(&number).await;

    // The race: a new commit lands after the UI read its head.
    sb.push_more(&format!("{tag}-stale.txt"), "v2\n");
    wait_for("GitLab to see the new head", 60, || async {
        let info = source::merge_info(&dir, &number, "main").await.ok()?;
        let head = info.state?.head_oid?;
        (head != stale_head).then_some(head)
    })
    .await;

    let refused =
        source::change_merge(&dir, &number, merge_opts("squash", &stale_head, false)).await;
    let err = match refused {
        Err(e) => format!("{e}"),
        Ok(()) => panic!("a stale head-guarded merge must be refused"),
    };
    println!("stale-head refusal (verbatim): {err}");
    assert!(err.contains("SHA does not match"), "{err}");
    assert_eq!(
        sb.view(&number).await.state,
        "OPEN",
        "the refused merge changed nothing"
    );

    // Cleanup: close the MR and drop the branch.
    source::change_set_open(&dir, &number, false)
        .await
        .expect("close");
    assert_eq!(sb.view(&number).await.state, "CLOSED");
    sb.delete_remote_branch(&branch);
}

/// Draft flow: a draft MR refuses to merge, `change_ready` takes it out of
/// draft (and `undo` puts it back), and the merge then proceeds.
#[tokio::test]
#[ignore = "MUTATES the sandbox project — run supervised per docs/gitlab-sandbox-runbook.md"]
async fn gitlab_live_draft_refuses_merge_until_ready() {
    let sb = Sandbox::clone().await;
    let dir = sb.path();
    let tag = run_tag();
    let branch = format!("feat/{tag}-draft");

    sb.push_branch(&branch, &format!("{tag}-draft.txt"), "draft\n");
    let title = format!("Draft validation {tag}");
    let number = sb.open_mr(&branch, &title, true).await;

    let detail = sb.view(&number).await;
    assert!(detail.is_draft, "created as draft");
    // GitLab derives the draft state from the title, so the title is shown as
    // GitLab holds it — editing it in place can never silently un-draft it.
    assert_eq!(detail.title, format!("Draft: {title}"));

    let head = wait_for("the draft's head", 60, || async {
        source::merge_info(&dir, &number, "main")
            .await
            .ok()?
            .state?
            .head_oid
    })
    .await;
    // Give GitLab a moment to settle the draft status before the merge.
    tokio::time::sleep(Duration::from_secs(5)).await;
    let refused = source::change_merge(&dir, &number, merge_opts("squash", &head, false)).await;
    let err = match refused {
        Err(e) => format!("{e}"),
        Ok(()) => panic!("merging a draft must be refused"),
    };
    println!("draft refusal (verbatim): {err}");
    assert!(err.contains("draft"), "the refusal says why: {err}");
    let info = source::merge_info(&dir, &number, "main")
        .await
        .expect("info");
    println!("draft merge state: {:?}", info.state);

    source::change_ready(&dir, &number, false)
        .await
        .expect("ready");
    assert!(
        !sb.view(&number).await.is_draft,
        "remote outcome: out of draft"
    );
    source::change_ready(&dir, &number, true)
        .await
        .expect("back to draft");
    let back = sb.view(&number).await;
    assert!(back.is_draft, "undo puts the draft prefix back");
    assert_eq!(back.title, format!("Draft: {title}"));
    source::change_ready(&dir, &number, false)
        .await
        .expect("ready again");
    let toggles: Vec<String> = source::timeline(&dir, ItemKind::Change, &number)
        .await
        .expect("timeline")
        .into_iter()
        .map(|e| e.event)
        .filter(|k| k == "ready_for_review" || k == "convert_to_draft")
        .collect();
    assert_eq!(
        toggles,
        ["ready_for_review", "convert_to_draft", "ready_for_review"]
    );

    let head = sb.wait_mergeable(&number).await;
    source::change_merge(&dir, &number, merge_opts("merge", &head, true))
        .await
        .expect("merge after ready");
    let merged = wait_for("the merge to settle", 60, || async {
        let d = sb.view(&number).await;
        (d.state == "MERGED").then_some(d)
    })
    .await;
    assert_eq!(merged.state, "MERGED");
    sb.delete_remote_branch(&branch);
}

/// Switches the sandbox's merge method for one test and restores `merge` on
/// drop (even on a panic). With the default merge-commit method GitLab never
/// reports a branch as behind; the semi-linear method does.
struct MergeMethod;

impl MergeMethod {
    fn set(method: &str) -> Self {
        sandbox_api(
            "PUT",
            "",
            Some(&serde_json::json!({ "merge_method": method })),
        )
        .expect("change the merge method");
        Self
    }
}

impl Drop for MergeMethod {
    fn drop(&mut self) {
        let _ = sandbox_api(
            "PUT",
            "",
            Some(&serde_json::json!({ "merge_method": "merge" })),
        );
    }
}

/// Update branch: `main` moves after the MR was opened; the MR's behind-state
/// is read, `change_update_branch(rebase)` rebases it, and the head sha moves.
#[tokio::test]
#[ignore = "MUTATES the sandbox project — run supervised per docs/gitlab-sandbox-runbook.md"]
async fn gitlab_live_rebase_brings_the_branch_up_to_date() {
    let sb = Sandbox::clone().await;
    let dir = sb.path();
    let tag = run_tag();
    let branch = format!("feat/{tag}-rebase");
    let _method = MergeMethod::set("rebase_merge");

    sb.push_branch(&branch, &format!("{tag}-rebase.txt"), "rebase me\n");
    let number = sb
        .open_mr(&branch, &format!("Rebase validation {tag}"), false)
        .await;
    let before = sb.wait_mergeable(&number).await;

    // `main` moves: a second branch merged straight through the API.
    let mover = format!("feat/{tag}-mover");
    sb.push_branch(&mover, &format!("{tag}-mover.txt"), "main moved\n");
    let mover_mr = sb.open_mr(&mover, &format!("Mover {tag}"), false).await;
    let mover_head = sb.wait_mergeable(&mover_mr).await;
    source::change_merge(&dir, &mover_mr, merge_opts("squash", &mover_head, true))
        .await
        .expect("merge the mover");
    wait_for("the mover to merge", 60, || async {
        (sb.view(&mover_mr).await.state == "MERGED").then_some(())
    })
    .await;
    sb.delete_remote_branch(&mover);

    let behind = wait_for("the MR to notice main moved", 90, || async {
        let state = source::merge_info(&dir, &number, "main")
            .await
            .ok()?
            .state?;
        println!(
            "  merge state: status={} mergeable={:?}",
            state.status, state.mergeable
        );
        (state.status == "BEHIND").then_some(state)
    })
    .await;
    println!("behind state: {behind:?}");

    source::change_update_branch(&dir, &number, true)
        .await
        .expect("rebase request");
    let after = wait_for("the rebase to land a new head", 120, || async {
        let head = source::merge_info(&dir, &number, "main")
            .await
            .ok()?
            .state?
            .head_oid?;
        (head != before).then_some(head)
    })
    .await;
    assert_ne!(after, before, "remote outcome: the branch really moved");

    source::change_set_open(&dir, &number, false)
        .await
        .expect("close");
    sb.delete_remote_branch(&branch);
}

/// Pipelines: the CI file's jobs show as checks on the merge request, the
/// failed-but-allowed job is a warning not a failure, the log reads real
/// traces, the slow pipeline is cancelled, a failed one is retried, and
/// auto-merge arms and disarms while it runs.
#[tokio::test]
#[ignore = "MUTATES the sandbox project (runs + cancels pipelines) — see the runbook"]
async fn gitlab_live_pipelines_checks_logs_cancel_retry_and_auto_merge() {
    let sb = Sandbox::clone().await;
    let dir = sb.path();
    let tag = run_tag();
    let branch = format!("feat/{tag}-ci");

    sb.push_branch(&branch, &format!("{tag}-ci.txt"), "ci\n");
    let number = sb
        .open_mr(&branch, &format!("Pipeline validation {tag}"), false)
        .await;

    // The branch's pipeline appears.
    let run = wait_for("the branch's pipeline", 90, || async {
        source::pipeline_list(&dir, Some(&branch), 10)
            .await
            .ok()?
            .into_iter()
            .next()
    })
    .await;
    println!("pipeline row: {run:?}");
    assert_eq!(run.branch.as_deref(), Some(branch.as_str()));
    let id = run.id.to_string();

    // Its fast jobs settle: `hello` passes, `allowed-to-fail` fails.
    let detail = wait_for("the fast jobs to settle", 150, || async {
        let d = sb.view(&number).await;
        let settled = |name: &str| {
            d.checks
                .iter()
                .any(|c| c.name == name && c.bucket != "pending")
        };
        (settled("hello") && settled("allowed-to-fail")).then_some(d)
    })
    .await;
    println!("checks: {:?}", detail.checks);
    println!("checks summary: {:?}", detail.checks_summary);
    let bucket = |n: &str| {
        detail
            .checks
            .iter()
            .find(|c| c.name == n)
            .map(|c| c.bucket.clone())
    };
    assert_eq!(bucket("hello").as_deref(), Some("pass"));
    assert_ne!(
        bucket("allowed-to-fail").as_deref(),
        Some("fail"),
        "a job allowed to fail is not a failure of the pipeline"
    );

    // Auto-merge arms while the slow job runs, then disarms.
    let head = sb.wait_mergeable(&number).await;
    let info = source::merge_info(&dir, &number, "main")
        .await
        .expect("info");
    println!("merge policy with a pipeline: {:?}", info.policy);
    let armed = source::change_merge(
        &dir,
        &number,
        serde_json::from_value(serde_json::json!({
            "method": "squash", "auto": true, "deleteBranch": true, "matchHeadCommit": head,
        }))
        .expect("opts"),
    )
    .await;
    println!("auto-merge arm outcome (verbatim): {armed:?}");
    if armed.is_ok() {
        let state = wait_for("auto-merge to show armed", 30, || async {
            let s = source::merge_info(&dir, &number, "main")
                .await
                .ok()?
                .state?;
            s.auto_merge_enabled.then_some(s)
        })
        .await;
        println!("armed state: {state:?}");
        source::change_disable_auto_merge(&dir, &number)
            .await
            .expect("disarm auto-merge");
        let s = source::merge_info(&dir, &number, "main")
            .await
            .unwrap()
            .state
            .unwrap();
        assert!(!s.auto_merge_enabled, "remote outcome: disarmed");
    }

    // Logs: all jobs, then only the failed ones.
    let log = source::pipeline_log(&dir, &id, false).await.expect("log");
    println!("--- pipeline log (all) ---\n{log}\n--- end ---");
    assert!(
        log.contains("uxnan sandbox hello"),
        "the real trace is read"
    );
    assert!(
        !log.contains('\u{1b}'),
        "no escape sequences in the log view"
    );
    assert!(!log.contains("section_start:"), "no section markers");
    assert!(
        !log.lines()
            .any(|l| l.starts_with("20") && l.contains("Z 0")),
        "no runner timestamp prefixes"
    );
    assert!(
        log.contains("ERROR: Job failed: exit code 1"),
        "the job allowed to fail shows why it failed"
    );
    assert!(
        log.contains("== hello (check)"),
        "job headers name the stage"
    );
    let failed_log = source::pipeline_log(&dir, &id, true)
        .await
        .expect("failed log");
    println!("--- failed-only log ---\n{failed_log}\n--- end ---");

    // Cancel the slow pipeline; it must settle as cancelled. A pipeline sits in
    // `canceling` (read as in progress) until the runner has stopped the job's
    // container — from a few seconds to several minutes.
    source::pipeline_cancel(&dir, &id).await.expect("cancel");
    let cancelled = wait_for("the pipeline to be cancelled", 400, || async {
        source::pipeline_list(&dir, Some(&branch), 10)
            .await
            .ok()?
            .into_iter()
            .find(|r| r.id.to_string() == id && r.status == "completed")
    })
    .await;
    println!("settled row: {cancelled:?}");
    assert_eq!(cancelled.conclusion.as_deref(), Some("cancelled"));

    // Retry the failed jobs: the cancelled/failed ones start again.
    source::pipeline_rerun(&dir, &id, true)
        .await
        .expect("retry failed");
    let again = wait_for("a retried job to start", 60, || async {
        source::pipeline_list(&dir, Some(&branch), 10)
            .await
            .ok()?
            .into_iter()
            .find(|r| r.id.to_string() == id && r.status != "completed")
    })
    .await;
    println!("after retry: {again:?}");

    // The whole-pipeline re-run is declared unsupported — and says so.
    let whole = source::pipeline_rerun(&dir, &id, false).await;
    println!("whole re-run (verbatim): {whole:?}");
    assert!(whole.is_err(), "GitLab only retries failed jobs");

    source::pipeline_cancel(&dir, &id)
        .await
        .expect("cancel again");
    source::change_set_open(&dir, &number, false)
        .await
        .expect("close");
    sb.delete_remote_branch(&branch);
}
