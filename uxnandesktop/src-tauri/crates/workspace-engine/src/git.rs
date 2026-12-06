//! Git operations for repos and worktrees.
//!
//! **Dual engine** (spec `02c` §3.1): high-frequency status/diff (`status_files`,
//! `worktree_status`, `diff_file`, `diff_head`, `numstat`) run through `git2`
//! (libgit2, in `gitfast.rs`, off the async runtime via `spawn_blocking`) to
//! avoid a subprocess per 3 s poll, each with a **CLI fallback** here. Worktree
//! management, branch listing, staging, commit, push/pull and patch-apply stay
//! on the git **CLI** (via `tokio::process::Command`, `shell:false` — args are a
//! vector, never interpolated), which libgit2 supports only partially.

use std::path::Path;
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use crate::Error;

/// A worktree as reported by `git worktree list --porcelain`. Includes worktrees
/// created by the ADE *and* any created externally (e.g. by a CLI agent).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeEntry {
    pub path: String,
    pub branch: Option<String>,
    pub head: Option<String>,
    /// The repository's primary worktree (the original checkout).
    pub is_main: bool,
    /// Uxnan created this worktree (any of its creators: the app, a control
    /// client, the bridge). Read from the record left in the worktree's own git
    /// admin directory (see [`mark_created`]); a worktree made by plain `git
    /// worktree add` — or before the record existed — has none. Absent in an
    /// older peer's answer, which reads as "not ours".
    #[serde(default)]
    pub created_by_uxnan: bool,
}

/// What the caller wants done with the removed worktree's branch(es). Every
/// field defaults to `false`: **removing a worktree touches only the worktree**
/// unless the user explicitly opts in (spec §2.3). Local and remote deletion are
/// independent; `force_local` upgrades a refused safe delete to a forced one.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct BranchCleanup {
    /// Delete the local branch (safe `git branch -d`, upgraded to `-D` only when
    /// `force_local` is set or the branch is a confirmed squash-merge).
    pub delete_local: bool,
    /// Force the local delete (`-D`) even when the branch has unmerged commits.
    pub force_local: bool,
    /// Delete the remote branch on `origin` (`git push origin --delete`).
    pub delete_remote: bool,
}

/// Outcome of [`remove_worktree`], so the frontend can tell the user what
/// happened. The worktree itself is always removed on success; these flags only
/// describe the **opt-in** branch cleanup requested via [`BranchCleanup`] (spec
/// §2.3). When nothing was opted into, every flag stays `false`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct RemoveOutcome {
    /// The local branch was deleted (a safe `-d`, a forced `-D`, or a `-D` after
    /// squash-merge detection).
    pub local_branch_deleted: bool,
    /// The local delete relied on squash-merge (patch-equivalence) detection —
    /// the branch's commits aren't ancestors of the base, but its net diff
    /// already is. Surfaced so the toast can say "cleaned up", not just "deleted".
    pub squash_merged: bool,
    /// A local delete was requested but refused: the branch has commits that
    /// aren't merged and no force was given (and it isn't squash-merged). No work
    /// is lost — the UI can offer a forced retry.
    pub local_branch_unmerged: bool,
    /// A local delete was requested and **attempted** (forced, or after confirming
    /// a squash-merge) but git refused it; carries the reason for the toast.
    ///
    /// Not the same as [`local_branch_unmerged`](Self::local_branch_unmerged),
    /// which means "we chose not to try". Without this a failed `-D` left every
    /// flag `false`, and since the frontend composes its message from those flags
    /// the user ticked "delete branch (force)", the branch survived, and the app
    /// still said "Worktree removed" as if nothing had gone wrong. Mirrors
    /// [`remote_error`](Self::remote_error).
    pub local_branch_error: Option<String>,
    /// The remote branch (`origin/<branch>`) was deleted.
    pub remote_branch_deleted: bool,
    /// A remote delete was requested but failed (offline, no `origin`, protected
    /// branch, …); carries a short reason for the toast. `None` when not requested
    /// or when it succeeded / had nothing to delete.
    pub remote_error: Option<String>,
}

/// Working-tree status summary for a worktree card badge.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeStatus {
    /// Number of changed entries (modified/added/deleted/untracked).
    pub dirty: u32,
    /// Commits ahead of the upstream (0 when there is none).
    pub ahead: u32,
    /// Commits behind the upstream (0 when there is none).
    pub behind: u32,
    /// The checked-out branch has no upstream yet: it was never published, so
    /// `ahead`/`behind` say nothing and the Changes panel offers **Publish
    /// branch** ([`push`] sets the upstream on the way). False when detached,
    /// on an unborn branch, or when an older host does not report it.
    #[serde(default)]
    pub unpublished: bool,
}

/// One changed file in a worktree, as reported by `git status --porcelain=v1`.
/// `index`/`worktree` are the two single-character XY status codes (` ` = clean,
/// `M`/`A`/`D`/`R`/`C`/`U` for tracked changes, `?` = untracked). The frontend
/// derives "staged", "modified" and "untracked" from these.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    /// Index (staged) status code — the `X` of `XY`.
    pub index: String,
    /// Working-tree (unstaged) status code — the `Y` of `XY`.
    pub worktree: String,
}

/// One commit in the history log, for the right panel's "History" tab. `parents`
/// powers the branch graph (a commit with 2+ parents is a merge); `refs` carries
/// the ref decorations (e.g. `HEAD`, branch names, `tag: v1`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    /// Full 40-char commit hash.
    pub hash: String,
    /// Abbreviated hash (git's default short length).
    pub short_hash: String,
    /// Parent hashes (0 for a root commit, 2+ for a merge).
    pub parents: Vec<String>,
    /// First line of the message.
    pub subject: String,
    /// The rest of the message (after the first blank line); may be empty.
    pub body: String,
    pub author_name: String,
    pub author_email: String,
    /// Author time, Unix seconds.
    pub timestamp: i64,
    /// Ref decorations pointing at this commit (`HEAD`, branches, `tag: …`).
    pub refs: Vec<String>,
}

/// The environment every `git` the app runs carries, whoever asked for it:
///
/// - `GIT_OPTIONAL_LOCKS=0` — the app's git is background reading (the status
///   watcher, diffs, the history), and a plain `git status` otherwise rewrites
///   the index and takes `index.lock` to do it. An agent committing in the same
///   worktree at that moment fails with "index.lock exists". A command that has
///   to lock (stage, commit) still does: only the *optional* writes are skipped.
/// - `GIT_TERMINAL_PROMPT=0` — nothing here has a terminal to answer a
///   username/password prompt, so git must fail at once instead of waiting
///   forever for one. Credential helpers (the system keychain) still answer.
pub const GIT_ENV: [(&str, &str); 2] = [("GIT_OPTIONAL_LOCKS", "0"), ("GIT_TERMINAL_PROMPT", "0")];

/// How long a network `git` (fetch, pull) may run before it is killed. A
/// stalled connection or a server that never answers otherwise pins the call —
/// and the button that started it — for good.
pub const FETCH_TIMEOUT: Duration = Duration::from_secs(120);

/// How long a `git push` may run before it is killed. Longer than a fetch: an
/// upload is bounded by the person's upstream bandwidth, not the server's.
pub const PUSH_TIMEOUT: Duration = Duration::from_secs(600);

/// Build the `git` invocation for `repo_path`. A normal path runs the native
/// `git -C <path> …`; a WSL UNC path (`\\wsl.localhost\<distro>\…`) is routed
/// through `wsl.exe -d <distro> env … git -C <linux-path> …` so the distro's own
/// Linux git runs against the repo (spec `02c` §3.2). Any further arg that is
/// itself a WSL UNC path (e.g. a worktree path) is translated to its Linux form;
/// everything else (subcommands, flags, relative file paths) passes through
/// untouched. Off Windows the WSL branch compiles out. Either way the child
/// carries [`GIT_ENV`] — inside WSL through `env`, because a Windows
/// environment variable does not cross into the distro.
///
/// This is the one place the app builds a `git` process: callers outside this
/// module (automations creating their run worktree) use it too, so every git
/// the app runs shares the same environment.
pub fn git_command(repo_path: &str, args: &[&str]) -> Command {
    // Runtime `cfg!(windows)` (not `#[cfg]`) so the WSL branch compiles — and
    // lints — identically on every platform; it's simply never taken off Windows.
    if cfg!(windows) {
        if let Some(w) = crate::wsl::parse(repo_path) {
            let mut cmd = crate::winproc::command("wsl.exe");
            cmd.arg("-d").arg(&w.distro).arg("env");
            for (key, value) in GIT_ENV {
                cmd.arg(format!("{key}={value}"));
            }
            cmd.arg("git").arg("-C").arg(&w.linux);
            for a in args {
                match crate::wsl::parse(a) {
                    Some(p) => {
                        cmd.arg(p.linux);
                    }
                    None => {
                        cmd.arg(a);
                    }
                }
            }
            return cmd;
        }
    }
    let mut cmd = crate::winproc::command("git");
    cmd.arg("-C").arg(repo_path).args(args);
    cmd.envs(GIT_ENV);
    cmd
}

/// Run `git` in `repo_path` and return stdout on success, mapping a non-zero
/// exit (with stderr) to [`Error::Git`].
async fn git(repo_path: &str, args: &[&str]) -> Result<String, Error> {
    let output = git_command(repo_path, args)
        .output()
        .await
        .map_err(|e| Error::Git(e.to_string()))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(Error::Git(stderr.trim().to_string()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

/// [`git`] for a command that talks to a remote: killed (not left running)
/// once `limit` passes, with an error that says so.
async fn git_network(repo_path: &str, args: &[&str], limit: Duration) -> Result<String, Error> {
    let mut cmd = git_command(repo_path, args);
    cmd.kill_on_drop(true);
    let output = match tokio::time::timeout(limit, cmd.output()).await {
        Ok(output) => output.map_err(|e| Error::Git(e.to_string()))?,
        Err(_) => {
            return Err(Error::Git(format!(
                "git {} did not finish in {} s; the remote did not answer",
                args.first().copied().unwrap_or_default(),
                limit.as_secs()
            )))
        }
    };
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(Error::Git(stderr.trim().to_string()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

/// Like [`git`] but tolerates exit code 1, which `git diff --no-index` uses to
/// signal "files differ" (not an error). Any other non-zero is still an error.
async fn git_diff_tolerant(repo_path: &str, args: &[&str]) -> Result<String, Error> {
    let output = git_command(repo_path, args)
        .output()
        .await
        .map_err(|e| Error::Git(e.to_string()))?;
    match output.status.code() {
        Some(0) | Some(1) => Ok(String::from_utf8_lossy(&output.stdout).to_string()),
        _ => Err(Error::Git(
            String::from_utf8_lossy(&output.stderr).trim().to_string(),
        )),
    }
}

/// Whether `path` is inside a git work tree. Answered by libgit2 the way git
/// answers it, without a subprocess — this is asked for every project on every
/// reconcile pass; a WSL path, or anything libgit2 cannot tell, is `git`'s to
/// answer.
pub async fn is_git_repo(path: &str) -> bool {
    if !crate::wsl::is_wsl_path(path) {
        let p = path.to_string();
        if let Ok(Some(answer)) =
            tokio::task::spawn_blocking(move || crate::gitfast::inside_work_tree(&p)).await
        {
            return answer;
        }
    }
    matches!(
        git(path, &["rev-parse", "--is-inside-work-tree"]).await,
        Ok(out) if out.trim() == "true"
    )
}

/// The git identity commits are authored with, plus the two facts that decide
/// what a fresh worktree starts from and what the CLI can do (spec `02c` §2.1).
/// Every field is optional: an unset identity is a real, reportable state — it
/// is what makes `git commit` fail — and a missing `git` binary must not turn
/// the settings pane into an error.
#[derive(Debug, Clone, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitIdentity {
    /// `user.name`.
    pub name: Option<String>,
    /// `user.email`.
    pub email: Option<String>,
    /// `init.defaultBranch` — what `git init` names the first branch.
    pub default_branch: Option<String>,
    /// The `git --version` number, e.g. `2.45.1`. `None` = git is not on PATH.
    pub version: Option<String>,
}

/// Read a git config value, or `None` when it isn't set (`git config --get`
/// exits 1 for a missing key, which the [`git`] helper reports as an error).
async fn config_value(cwd: &str, args: &[&str]) -> Option<String> {
    let mut argv = vec!["config", "--get"];
    argv.extend_from_slice(args);
    let out = git(cwd, &argv).await.ok()?;
    let value = out.trim().to_string();
    (!value.is_empty()).then_some(value)
}

/// The **global** value of `key`, falling back to whatever git resolves from
/// `cwd` when nothing is set globally — that covers a system-level identity
/// (`/etc/gitconfig`, or a corporate install) without reporting a repository's
/// own override as if it applied everywhere.
async fn global_or_effective(cwd: &str, key: &str) -> Option<String> {
    if let Some(value) = config_value(cwd, &["--global", key]).await {
        return Some(value);
    }
    config_value(cwd, &["--system", key]).await
}

/// The identity git will author with outside any particular repository, for
/// Settings → Git. `cwd` only anchors the process (the home directory); the
/// values themselves come from the global/system config, never from a repo.
pub async fn identity(cwd: &str) -> GitIdentity {
    GitIdentity {
        name: global_or_effective(cwd, "user.name").await,
        email: global_or_effective(cwd, "user.email").await,
        default_branch: global_or_effective(cwd, "init.defaultBranch").await,
        version: git(cwd, &["--version"])
            .await
            .ok()
            .and_then(|out| parse_git_version(&out)),
    }
}

/// Pull the number out of `git version 2.45.1.windows.1` → `2.45.1.windows.1`.
/// Pure so it's unit-tested; returns `None` for output that isn't a version line.
fn parse_git_version(output: &str) -> Option<String> {
    let rest = output.trim().strip_prefix("git version ")?.trim();
    (!rest.is_empty()).then(|| rest.to_string())
}

/// Human-friendly name for a repo path (its final path component).
pub fn repo_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string())
}

/// A git remote's hosting owner/org, resolved from `origin` so the UI can offer
/// the account avatar as a project icon. `avatar_url` is set only for hosts whose
/// per-account avatar URL we know how to build (GitHub, GitLab); otherwise it's
/// `None` and the caller just shows the parsed owner.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteOwner {
    /// The remote host, e.g. `github.com`.
    pub host: String,
    /// The owner / organization segment, e.g. `luisgamas`.
    pub owner: String,
    /// A directly-fetchable avatar URL for the owner, when the host supports one.
    pub avatar_url: Option<String>,
}

/// Resolve `origin` to its hosting owner/org for the avatar option. Returns
/// `None` when there's no `origin` remote or its URL can't be parsed.
pub async fn remote_owner(repo_path: &str) -> Option<RemoteOwner> {
    let url = remote_url(repo_path, "origin").await.ok()?;
    parse_remote_owner(url.trim())
}

/// The configured URL of a named remote (`git remote get-url <remote>`). Used by
/// the GitHub layer to derive `owner/repo`.
pub async fn remote_url(repo_path: &str, remote: &str) -> Result<String, Error> {
    git(repo_path, &["remote", "get-url", remote])
        .await
        .map(|s| s.trim().to_string())
}

/// The short name of the branch currently checked out in `repo_path`
/// (`git rev-parse --abbrev-ref HEAD`; `HEAD` when detached).
pub async fn current_branch(repo_path: &str) -> Result<String, Error> {
    git(repo_path, &["rev-parse", "--abbrev-ref", "HEAD"])
        .await
        .map(|s| s.trim().to_string())
}

/// Fetch a refspec from `origin` (e.g. `pull/42/head`) into `FETCH_HEAD`. Used to
/// materialize a PR's head commit before adding a worktree at it. Targeted
/// fetches skip tags because neither PR nor issue worktree creation uses them.
pub async fn fetch(repo_path: &str, refspec: &str) -> Result<(), Error> {
    git_network(repo_path, &fetch_args(refspec), FETCH_TIMEOUT)
        .await
        .map(|_| ())
}

fn fetch_args(refspec: &str) -> [&str; 5] {
    ["fetch", "--quiet", "--no-tags", "origin", refspec]
}

/// Fetch branch `branch` from `remote` into its remote-tracking ref
/// (`refs/remotes/<remote>/<branch>`), so a worktree can be based on it and
/// track it. Tags are skipped, like every targeted fetch here.
pub async fn fetch_branch(repo_path: &str, remote: &str, branch: &str) -> Result<(), Error> {
    if !is_valid_branch_name(branch) {
        return Err(Error::Invalid(format!("invalid branch name: {branch:?}")));
    }
    let refspec = format!("+refs/heads/{branch}:refs/remotes/{remote}/{branch}");
    git(
        repo_path,
        &["fetch", "--quiet", "--no-tags", remote, &refspec],
    )
    .await
    .map(|_| ())
}

/// Make sure a remote named `name` points at `url`, adding it when missing.
/// Returns the remote's name to use: `name` itself, or — when a remote by that
/// name already points somewhere else — `fork-<name>` (added or reused the
/// same way). Never rewrites an existing remote's URL.
pub async fn ensure_remote(repo_path: &str, name: &str, url: &str) -> Result<String, Error> {
    let candidates = [name.to_string(), format!("fork-{name}")];
    for candidate in candidates {
        if !is_valid_branch_name(&candidate) {
            return Err(Error::Invalid(format!(
                "invalid remote name: {candidate:?}"
            )));
        }
        match remote_url(repo_path, &candidate).await {
            Ok(existing) if same_remote_url(&existing, url) => return Ok(candidate),
            Ok(_) => continue,
            Err(_) => {
                git(repo_path, &["remote", "add", &candidate, url]).await?;
                return Ok(candidate);
            }
        }
    }
    Err(Error::Invalid(format!(
        "remotes {name:?} and \"fork-{name}\" already point elsewhere"
    )))
}

/// Two remote URLs name the same repository (ignoring a trailing `.git` or
/// slash). Pure.
fn same_remote_url(a: &str, b: &str) -> bool {
    let norm = |u: &str| {
        let u = u.trim().trim_end_matches('/');
        u.strip_suffix(".git").unwrap_or(u).to_ascii_lowercase()
    };
    norm(a) == norm(b)
}

/// Make `branch` track `<remote>/<merge_branch>` — what `git push` and `git
/// pull` then use. The remote-tracking ref must exist (see [`fetch_branch`]).
pub async fn set_upstream(
    repo_path: &str,
    branch: &str,
    remote: &str,
    merge_branch: &str,
) -> Result<(), Error> {
    let upstream = format!("{remote}/{merge_branch}");
    git(
        repo_path,
        &["branch", &format!("--set-upstream-to={upstream}"), branch],
    )
    .await
    .map(|_| ())
}

/// The diff of the current branch against `base` (`git diff <base>...HEAD`), used
/// to feed the AI PR-body drafter. Tolerant of a non-zero exit.
pub async fn branch_diff(repo_path: &str, base: &str) -> Result<String, Error> {
    let base = resolve_diff_base(repo_path, base).await;
    git_diff_tolerant(repo_path, &["diff", &format!("{base}...HEAD")]).await
}

/// Prefer `origin/<base>` over a bare `<base>` when the tracking ref exists.
/// GitHub compares a PR against the branch **on the remote**, so diffing a stale
/// local `main` would describe changes the PR doesn't actually carry. A base that
/// already names a remote ref, or has no tracking counterpart, is left alone.
async fn resolve_diff_base(repo_path: &str, base: &str) -> String {
    if base.contains('/') || base == "HEAD" {
        return base.to_string();
    }
    let remote = format!("origin/{base}");
    if git(repo_path, &["rev-parse", "--verify", "--quiet", &remote])
        .await
        .is_ok()
    {
        return remote;
    }
    base.to_string()
}

/// Add a worktree checking out an **existing** local branch
/// (`git worktree add <path> <branch>`). Used for the issue→worktree flow after
/// `gh issue develop` created the linked branch.
pub async fn add_worktree_existing(
    repo_path: &str,
    branch: &str,
    worktree_path: &str,
) -> Result<(), Error> {
    git(repo_path, &["worktree", "add", worktree_path, branch])
        .await
        .map(|_| ())
}

/// A git config value, or `None` when the key is unset (`--get` exits 1, which
/// [`git`] reports as an error). Reads whatever git resolves from `repo_path`,
/// repository config included — unlike [`identity`], which asks about the
/// machine.
pub async fn config_get(repo_path: &str, key: &str) -> Option<String> {
    let out = git(repo_path, &["config", "--get", key]).await.ok()?;
    let value = out.trim().to_string();
    (!value.is_empty()).then_some(value)
}

/// Whether a ref exists (`refs/heads/…`, `refs/remotes/origin/…`, a tag).
pub async fn ref_exists(repo_path: &str, reference: &str) -> bool {
    git(repo_path, &["rev-parse", "--verify", "--quiet", reference])
        .await
        .is_ok()
}

/// Worktrees git still lists whose directory is gone from disk.
///
/// `git worktree list` keeps reporting a worktree after its folder is deleted —
/// the bookkeeping in `.git/worktrees/` outlives it until someone prunes. So the
/// sidebar shows checkouts that are not there, and opening one fails.
///
/// The repository's own main worktree is never included: if *that* is missing,
/// the whole repository is, which is a different problem with a different
/// answer (see `repos_missing`).
pub async fn stale_worktrees(repo_path: &str) -> Vec<String> {
    list_worktrees(repo_path)
        .await
        .unwrap_or_default()
        .into_iter()
        .filter(|e| !e.is_main && !Path::new(&e.path).is_dir())
        .map(|e| e.path)
        .collect()
}

/// The main worktree of the repository `path` belongs to, or `None` when git
/// cannot say. Used to place a worktree that sits somewhere the app did not put
/// it — a hand-made one, or one from the dialog's custom location.
pub async fn main_worktree_of(path: &str) -> Option<String> {
    list_worktrees(path)
        .await
        .ok()?
        .into_iter()
        .find(|e| e.is_main)
        .map(|e| e.path)
}

/// Whether the repository has any remote configured. A repository with none has
/// nowhere else its history exists, which is what makes deleting its folder
/// unconditional data loss.
pub async fn has_remote(repo_path: &str) -> bool {
    matches!(git(repo_path, &["remote"]).await, Ok(out) if !out.trim().is_empty())
}

/// How many commits on local branches exist on **no** remote — the number that
/// decides whether deleting a clone loses work.
///
/// `git rev-list --branches --not --remotes --count`: everything reachable from
/// a local branch, minus everything reachable from any remote-tracking ref.
/// `None` when git could not answer, which callers must treat as "unknown", not
/// as zero — a count we failed to read is not proof that there is nothing to
/// lose.
pub async fn unpushed_commits(repo_path: &str) -> Option<u32> {
    let out = git(
        repo_path,
        &["rev-list", "--branches", "--not", "--remotes", "--count"],
    )
    .await
    .ok()?;
    out.trim().parse().ok()
}

/// Drop the admin entries of worktrees whose directories are gone
/// (`git worktree prune`). Best-effort: a repository that cannot be pruned is
/// not worth failing a cleanup that already removed the folders.
pub async fn prune_worktrees(repo_path: &str) {
    let _ = git(repo_path, &["worktree", "prune"]).await;
}

/// Whether a local branch named `branch` exists (`refs/heads/<branch>`).
async fn local_branch_exists(repo_path: &str, branch: &str) -> bool {
    git(
        repo_path,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            &format!("refs/heads/{branch}"),
        ],
    )
    .await
    .is_ok()
}

/// Check out an **already-existing** branch into a new worktree — the "existing
/// branch" mode of the new-worktree dialog. Two cases:
/// - a **local** branch is checked out directly (`git worktree add <path> <branch>`);
/// - a **remote-only** branch (`origin/<branch>`, no local counterpart) gets a
///   local tracking branch created for it
///   (`git worktree add --track -b <branch> <path> origin/<branch>`), so the
///   worktree starts on a real local branch that pushes/pulls against origin.
///
/// Git refuses to check a branch out into a second worktree when it's already
/// checked out elsewhere; that error is surfaced to the user unchanged.
pub async fn add_worktree_from_existing(
    repo_path: &str,
    branch: &str,
    worktree_path: &str,
) -> Result<(), Error> {
    if local_branch_exists(repo_path, branch).await {
        return git(repo_path, &["worktree", "add", worktree_path, branch])
            .await
            .map(|_| ());
    }
    let remote_ref = format!("origin/{branch}");
    git(
        repo_path,
        &[
            "worktree",
            "add",
            "--track",
            "-b",
            branch,
            worktree_path,
            &remote_ref,
        ],
    )
    .await
    .map(|_| ())
}

/// Parse a git remote URL (SSH `git@host:owner/repo.git`, `ssh://…`, or
/// `https://host/owner/repo.git`, optionally with `user@`/token) into its host +
/// owner, deriving a known avatar URL where possible. Pure so it's unit-tested.
fn parse_remote_owner(url: &str) -> Option<RemoteOwner> {
    if url.is_empty() {
        return None;
    }
    // Split off the scheme / user, leaving `host<sep>path`. SCP-like SSH URLs use
    // `host:owner/repo`; URL forms use `host/owner/repo`.
    let rest = if let Some(idx) = url.find("://") {
        // scheme://[user@]host/owner/repo
        let after = &url[idx + 3..];
        after.rsplit_once('@').map(|(_, h)| h).unwrap_or(after)
    } else if let Some((before, after)) = url.split_once(':') {
        // git@host:owner/repo (SCP-like). Guard against a `host:port/...` URL
        // without a scheme by requiring the pre-colon part to carry a user.
        if before.contains('@') {
            let host_and_path = format!("{}/{after}", before.rsplit_once('@').unwrap().1);
            return split_host_owner(&host_and_path);
        }
        after
    } else {
        url
    };
    split_host_owner(rest)
}

/// From a `host/owner/repo[...]` string, take the host and the first path
/// segment (the owner), building the avatar URL for known hosts.
fn split_host_owner(host_and_path: &str) -> Option<RemoteOwner> {
    let mut segs = host_and_path.split('/').filter(|s| !s.is_empty());
    let host = segs.next()?.to_lowercase();
    let owner = segs.next()?.trim_end_matches(".git").to_string();
    if host.is_empty() || owner.is_empty() {
        return None;
    }
    let avatar_url = match host.as_str() {
        "github.com" => Some(format!("https://github.com/{owner}.png?size=200")),
        "gitlab.com" => Some(format!("https://gitlab.com/{owner}.png")),
        _ => None,
    };
    Some(RemoteOwner {
        host,
        owner,
        avatar_url,
    })
}

// Where a new worktree lands is decided by `worktreeloc.rs`, which owns both
// layouts (the managed root and the legacy sibling) and the settings that pick
// between them. It is deliberately not duplicated here: the app used to compute
// this path in three places — Rust, the Svelte dialog and the phone — and they
// had already drifted apart into three different folder names.

/// Normalize a path for comparison only: forward slashes, no trailing slash, and
/// lowercased on Windows (its filesystem is case-insensitive). Pure so it's
/// unit-tested. Never returned to callers — used to match two spellings of the
/// same path.
pub fn norm_path_for_cmp(path: &str) -> String {
    let s = path.replace('\\', "/");
    let s = s.trim_end_matches('/');
    if cfg!(windows) {
        s.to_lowercase()
    } else {
        s.to_string()
    }
}

/// Re-list the repo's worktrees and return the one whose path matches
/// `worktree_path` (compared via [`norm_path_for_cmp`], so a custom-location or
/// symlinked path still matches git's own spelling). Used right after creating a
/// worktree so the returned entry carries git's canonical path/branch/head — the
/// frontend keys its per-worktree workspace off exactly that spelling.
pub async fn find_worktree_entry(repo_path: &str, worktree_path: &str) -> Option<WorktreeEntry> {
    let target = norm_path_for_cmp(worktree_path);
    list_worktrees(repo_path)
        .await
        .ok()?
        .into_iter()
        .find(|e| norm_path_for_cmp(&e.path) == target)
}

/// Create a worktree on a new branch
/// (`git worktree add --no-track -b <branch> <path> [<base>]`). `--no-track`
/// avoids inheriting the base's upstream so the new branch is not reported as
/// "behind" before its first push (spec §2.1). When `base` is `None` the new
/// branch starts from the repo's current `HEAD`.
pub async fn add_worktree(
    repo_path: &str,
    branch: &str,
    worktree_path: &str,
    base: Option<&str>,
) -> Result<(), Error> {
    let mut args = vec!["worktree", "add", "--no-track", "-b", branch, worktree_path];
    if let Some(base) = base {
        args.push(base);
    }
    git(repo_path, &args).await.map(|_| ())
}

/// List the repo's local branch names. Used to populate the base-branch picker
/// when creating a worktree.
pub async fn list_branches(repo_path: &str) -> Result<Vec<String>, Error> {
    let out = git(
        repo_path,
        &["for-each-ref", "--format=%(refname:short)", "refs/heads"],
    )
    .await?;
    Ok(parse_branch_lines(&out))
}

/// Parse one-ref-per-line output (`for-each-ref --format=%(refname:short)`) into
/// a clean, de-blanked list.
fn parse_branch_lines(input: &str) -> Vec<String> {
    input
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
}

/// Whether `name` is a branch name git would accept (a subset of
/// `git check-ref-format --branch`, covering the rules a user can trip over in a
/// name field). Checked up front so a bad name fails naming the field, instead of
/// surfacing a raw git error from three calls deeper — and so a name can never be
/// smuggled into a `git`/`gh` invocation as a flag. Pure, so it's unit-tested.
pub fn is_valid_branch_name(name: &str) -> bool {
    if name.is_empty()
        || name.starts_with('-')
        || name.starts_with('/')
        || name.starts_with('.')
        || name.ends_with('/')
        || name.ends_with('.')
        || name.ends_with(".lock")
        || name == "@"
    {
        return false;
    }
    if name.contains("..")
        || name.contains("//")
        || name.contains("@{")
        || name.contains("\\")
        || name.contains("//")
    {
        return false;
    }
    // git forbids these outright, plus any control character or space.
    !name.chars().any(|c| {
        c.is_control()
            || c.is_whitespace()
            || matches!(c, '~' | '^' | ':' | '?' | '*' | '[' | '\x7f')
    })
}

/// List the branches that exist on `origin`, short-named with the remote prefix
/// stripped (`origin/main` → `main`). This — not [`list_branches`] — is the right
/// set for a PR **base**: GitHub can only target a branch that exists on the
/// remote, so offering local-only branches would build a PR gh must reject.
pub async fn list_remote_branches(repo_path: &str) -> Result<Vec<String>, Error> {
    let out = git(
        repo_path,
        &["for-each-ref", "--format=%(refname:short)", "refs/remotes"],
    )
    .await?;
    Ok(parse_remote_branch_lines(&out))
}

/// Strip the remote prefix from `for-each-ref refs/remotes` output, dropping the
/// `origin/HEAD` alias (a symref to the default branch, not a branch of its own)
/// and de-duplicating what's left. Pure so it's unit-tested.
fn parse_remote_branch_lines(input: &str) -> Vec<String> {
    let mut seen = Vec::new();
    for line in parse_branch_lines(input) {
        // `origin/main` → `main`; a bare ref with no `/` isn't a remote branch.
        let Some((_remote, branch)) = line.split_once('/') else {
            continue;
        };
        if branch.is_empty() || branch == "HEAD" || seen.iter().any(|b| b == branch) {
            continue;
        }
        seen.push(branch.to_string());
    }
    seen
}

/// Resolve the most appropriate base ref for a new branch, probing in priority
/// order (spec §2.1): the remote HEAD's target (e.g. `origin/main`), then a
/// local `main`, then `master`, falling back to `HEAD`. Returns the short ref.
pub async fn default_base(repo_path: &str) -> String {
    if let Ok(out) = git(
        repo_path,
        &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
    )
    .await
    {
        let r = out.trim();
        if !r.is_empty() {
            return r.to_string();
        }
    }
    for candidate in ["main", "master"] {
        if git(repo_path, &["rev-parse", "--verify", "--quiet", candidate])
            .await
            .is_ok()
        {
            return candidate.to_string();
        }
    }
    "HEAD".to_string()
}

/// Whether a worktree has no uncommitted changes (its porcelain status is empty).
pub async fn is_worktree_clean(worktree_path: &str) -> Result<bool, Error> {
    let out = git(worktree_path, &["status", "--porcelain"]).await?;
    Ok(out.trim().is_empty())
}

/// Summarize a worktree's working-tree status (changed entries + ahead/behind)
/// for its sidebar card. Fast path: `git2`; CLI fallback.
pub async fn worktree_status(worktree_path: &str) -> Result<WorktreeStatus, Error> {
    // git2 (libgit2) can't see a WSL repo the way the in-distro git does, so for
    // a WSL path we skip the fast path and use the CLI (routed through wsl.exe).
    if !crate::wsl::is_wsl_path(worktree_path) {
        let p = worktree_path.to_string();
        if let Ok(Ok(v)) =
            tokio::task::spawn_blocking(move || crate::gitfast::worktree_status(&p)).await
        {
            return Ok(v);
        }
    }
    worktree_status_cli(worktree_path).await
}

/// CLI fallback for [`worktree_status`] (`status --porcelain=v1 --branch`).
async fn worktree_status_cli(worktree_path: &str) -> Result<WorktreeStatus, Error> {
    let out = git(worktree_path, &["status", "--porcelain=v1", "--branch"]).await?;
    Ok(parse_status_porcelain(&out))
}

/// Combined [`status_files`] + [`worktree_status`] plus the current HEAD in a
/// single working-tree scan — for the 3 s status watcher, which needs all three
/// and would otherwise walk the tree twice per tick. Fast path: one `git2` scan
/// ([`crate::gitfast::status_with_summary`]). On a WSL path or a `git2` failure
/// it falls back to running the two existing CLI fallbacks sequentially — the
/// CLI path is the rare case, so paying for two scans there is acceptable.
pub async fn status_with_summary(
    worktree_path: &str,
) -> Result<(Vec<FileChange>, WorktreeStatus, Option<String>), Error> {
    // WSL repos go straight to the CLI (routed through wsl.exe); see worktree_status.
    if !crate::wsl::is_wsl_path(worktree_path) {
        let p = worktree_path.to_string();
        if let Ok(Ok(v)) =
            tokio::task::spawn_blocking(move || crate::gitfast::status_with_summary(&p)).await
        {
            return Ok(v);
        }
    }
    let files = status_files_cli(worktree_path).await?;
    let status = worktree_status_cli(worktree_path).await?;
    // WSL and the rare libgit2 fallback still carry HEAD in the same logical
    // snapshot. `rev-parse` failing is expected for an unborn branch.
    let head = git(worktree_path, &["rev-parse", "--verify", "HEAD"])
        .await
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    Ok((files, status, head))
}

/// A repository's branches and the default base, for the new-worktree dialog.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BranchList {
    /// Local branch names (the base picker + the "existing branch" picker).
    pub branches: Vec<String>,
    /// Branches that exist on `origin`, short-named (`origin/main` → `main`),
    /// so a remote-only branch can be checked out into a fresh worktree. Empty
    /// when the repository has no remote.
    pub remote_branches: Vec<String>,
    /// The base ref the dialog preselects (remote HEAD → main → master → HEAD).
    pub default_base: String,
}

/// Read a repository's [`BranchList`]. A repository with no remote simply has
/// no remote branches; that never fails the dialog.
pub async fn branch_list(repo_path: &str) -> Result<BranchList, Error> {
    let branches = list_branches(repo_path).await?;
    let remote_branches = list_remote_branches(repo_path).await.unwrap_or_default();
    let default_base = default_base(repo_path).await;
    Ok(BranchList {
        branches,
        remote_branches,
        default_base,
    })
}

/// Everything the Changes panel draws about a worktree, in one answer: the
/// changed files, their line counts, the distance from the upstream and
/// `HEAD`. One call rather than three because on a host each call is a round
/// trip, and the panel asks for all of them at once.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub files: Vec<FileChange>,
    pub numstat: Vec<FileNumstat>,
    #[serde(flatten)]
    pub status: WorktreeStatus,
    /// `HEAD`, so the History tab knows when it has to reload.
    pub head: Option<String>,
    /// False when the folder is not a repository: a plain folder has no
    /// changes, and that is a different answer from "clean".
    pub is_repo: bool,
}

/// Read a worktree's [`Review`]. A folder that is not a repository answers
/// `is_repo: false` rather than an error.
pub async fn review(worktree_path: &str) -> Result<Review, Error> {
    if !is_git_repo(worktree_path).await {
        return Ok(Review::default());
    }
    let ((files, status, head), numstat) =
        tokio::try_join!(status_with_summary(worktree_path), numstat(worktree_path))?;
    Ok(Review {
        files,
        numstat,
        status,
        head,
        is_repo: true,
    })
}

/// What a project's row shows about one worktree: its branch and its
/// changed/ahead/behind counts.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RepoStatus {
    /// The branch, or `None` when detached.
    pub branch: Option<String>,
    #[serde(flatten)]
    pub status: WorktreeStatus,
    /// False when the folder is not a repository — which the row must show as
    /// "not read", never as zeroes that read as "clean".
    pub is_repo: bool,
}

/// Working-tree scans [`repo_status`] runs at once. A sweep asks for every
/// worktree together; past a few scans they only contend for the same disk and
/// cores, and every other command waits behind them.
const REPO_STATUS_SLOTS: usize = 4;
static REPO_STATUS_GATE: tokio::sync::Semaphore =
    tokio::sync::Semaphore::const_new(REPO_STATUS_SLOTS);

/// Read a worktree's [`RepoStatus`]: from libgit2 in one open when it can (no
/// subprocess — this runs for every worktree on every sweep), else from the CLI.
/// At most [`REPO_STATUS_SLOTS`] run at a time; the rest queue.
pub async fn repo_status(worktree_path: &str) -> Result<RepoStatus, Error> {
    let _slot = REPO_STATUS_GATE
        .acquire()
        .await
        .expect("the repo-status gate is never closed");
    if !crate::wsl::is_wsl_path(worktree_path) {
        let p = worktree_path.to_string();
        if let Ok(Ok(v)) =
            tokio::task::spawn_blocking(move || crate::gitfast::repo_status(&p)).await
        {
            return Ok(v);
        }
    }
    if !is_git_repo(worktree_path).await {
        return Ok(RepoStatus::default());
    }
    let status = worktree_status(worktree_path).await?;
    let branch = current_branch(worktree_path)
        .await
        .ok()
        .map(|b| b.trim().to_string())
        .filter(|b| !b.is_empty() && b != "HEAD");
    Ok(RepoStatus {
        branch,
        status,
        is_repo: true,
    })
}

/// Parse `git status --porcelain=v1 --branch` output: the first `## ` line
/// carries the upstream ahead/behind (`[ahead N, behind M]`) — or, when it
/// names a branch with no `...<upstream>`, says the branch is unpublished;
/// every other non-empty line is one changed entry.
pub fn parse_status_porcelain(input: &str) -> WorktreeStatus {
    let mut status = WorktreeStatus::default();
    for line in input.lines() {
        if let Some(branch) = line.strip_prefix("## ") {
            status.unpublished = branch_line_is_unpublished(branch);
            if let (Some(open), Some(close)) = (branch.find('['), branch.find(']')) {
                for part in branch[open + 1..close].split(',') {
                    let part = part.trim();
                    if let Some(n) = part.strip_prefix("ahead ") {
                        status.ahead = n.trim().parse().unwrap_or(0);
                    } else if let Some(n) = part.strip_prefix("behind ") {
                        status.behind = n.trim().parse().unwrap_or(0);
                    }
                }
            }
        } else if !line.trim().is_empty() {
            status.dirty += 1;
        }
    }
    status
}

/// Whether a porcelain `## ` branch line names a branch without an upstream.
/// `main...origin/main` has one; `HEAD (no branch)` is detached and
/// `No commits yet on main` / `Initial commit on main` is unborn — neither can
/// be published, so neither counts.
fn branch_line_is_unpublished(branch: &str) -> bool {
    let head = branch.split(" [").next().unwrap_or(branch).trim();
    !head.is_empty()
        && !head.contains("...")
        && !head.starts_with("HEAD (")
        && !head.starts_with("No commits yet on ")
        && !head.starts_with("Initial commit on ")
}

/// Remove a worktree with safeguards (spec §2.3). With `force = false`, refuses
/// when the worktree has uncommitted changes. After removal it prunes the
/// administrative files, then does **only the branch cleanup the caller opted
/// into** via `cleanup` — by default a worktree removal touches nothing but the
/// worktree, so no branch is ever deleted behind the user's back.
///
/// When `cleanup.delete_local` is set: a *safe* delete (`git branch -d`) first;
/// if that's refused for unmerged commits, an explicit `cleanup.force_local`
/// (`-D`) or a confirmed squash-merge ([`is_squash_merged`], also `-D`) still
/// deletes it — otherwise the branch is **kept** and reported as unmerged so the
/// UI can offer a forced retry. When `cleanup.delete_remote` is set, the
/// `origin/<branch>` branch is deleted (`git push origin --delete`). The
/// [`RemoveOutcome`] reports what happened to each so the UI can tell the user.
pub async fn remove_worktree(
    repo_path: &str,
    worktree_path: &str,
    branch: Option<&str>,
    force: bool,
    cleanup: BranchCleanup,
) -> Result<RemoveOutcome, Error> {
    // Only block on uncommitted changes when the worktree is still a valid,
    // intact checkout. If `status` errors (a half-removed / broken worktree),
    // fall through so this call can finish cleaning it up.
    if !force {
        match is_worktree_clean(worktree_path).await {
            Ok(true) => {}
            Ok(false) => {
                return Err(Error::Invalid(
                    "worktree has uncommitted changes; commit, stash, or force-remove".to_string(),
                ));
            }
            Err(_) => {}
        }
    }
    // Try a graceful remove, then a forced one. Ignore their errors — git can
    // reject a broken/locked worktree ("not a working tree"), but the prune +
    // directory cleanup below still tidies up, so removal is best-effort and
    // idempotent rather than fatal.
    if git(repo_path, &["worktree", "remove", worktree_path])
        .await
        .is_err()
    {
        let _ = git(repo_path, &["worktree", "remove", "--force", worktree_path]).await;
    }
    // Drop stale admin entries, then delete any directory git left behind (on
    // Windows a process that still had its CWD inside can block the delete; the
    // frontend kills the worktree's terminals first, and we retry briefly).
    let _ = git(repo_path, &["worktree", "prune"]).await;
    remove_dir_with_retry(worktree_path).await;

    let mut outcome = RemoveOutcome::default();
    let Some(branch) = branch else {
        return Ok(outcome);
    };

    // Local branch deletion (opt-in). Delete it before the remote so `-d`'s
    // merge check (which considers the upstream) stays meaningful.
    if cleanup.delete_local {
        // Safe delete first: succeeds only when the branch's commits are an
        // ancestor of some ref (truly merged), so it can never lose work.
        if git(repo_path, &["branch", "-d", branch]).await.is_ok() {
            outcome.local_branch_deleted = true;
        } else if cleanup.force_local {
            // The user explicitly asked to force it, unmerged or not. A `-D` that
            // fails is NOT "nothing happened" — the branch is still there and its
            // removal was explicitly requested — so capture why. git refuses while
            // the branch is checked out anywhere, which is exactly what a
            // half-removed worktree (a process still holding its directory on
            // Windows) leaves behind.
            match git(repo_path, &["branch", "-D", branch]).await {
                Ok(_) => outcome.local_branch_deleted = true,
                Err(e) => outcome.local_branch_error = Some(e.to_string()),
            }
        } else {
            // `-d` was refused (unmerged commits). The work may still have landed
            // as a *squash* merge — a single commit on the base carrying the same
            // net diff. If we can confirm that patch-equivalence, force-delete is
            // safe; otherwise keep the branch and report it as unmerged.
            let base = default_base(repo_path).await;
            if base != branch && is_squash_merged(repo_path, branch, &base).await {
                match git(repo_path, &["branch", "-D", branch]).await {
                    Ok(_) => {
                        outcome.local_branch_deleted = true;
                        outcome.squash_merged = true;
                    }
                    // Confirmed squash-merged but the delete still failed. Calling
                    // that "unmerged" would be a lie: report the real reason.
                    Err(e) => outcome.local_branch_error = Some(e.to_string()),
                }
            } else {
                outcome.local_branch_unmerged = true;
            }
        }
    }

    // Remote branch deletion (opt-in). A missing remote branch is a no-op; a real
    // failure (offline, protected, no `origin`) is captured for the toast.
    if cleanup.delete_remote {
        match delete_remote_branch(repo_path, branch).await {
            Ok(_) => outcome.remote_branch_deleted = true,
            Err(RemoteDeleteError::NoSuchBranch) => {}
            Err(RemoteDeleteError::Failed(msg)) => outcome.remote_error = Some(msg),
        }
    }

    Ok(outcome)
}

/// Why [`delete_remote_branch`] didn't delete anything.
enum RemoteDeleteError {
    /// `origin` has no such branch — nothing to delete (treated as success-ish).
    NoSuchBranch,
    /// The `git push --delete` failed for a real reason (offline, protected, …).
    Failed(String),
}

/// Delete `branch` on `origin` (`git push origin --delete <branch>`). Skips the
/// push when the remote-tracking ref `origin/<branch>` doesn't exist locally, so
/// a branch that was never pushed doesn't produce a confusing git error.
async fn delete_remote_branch(repo_path: &str, branch: &str) -> Result<(), RemoteDeleteError> {
    let remote_ref = format!("refs/remotes/origin/{branch}");
    if git(
        repo_path,
        &["rev-parse", "--verify", "--quiet", &remote_ref],
    )
    .await
    .is_err()
    {
        return Err(RemoteDeleteError::NoSuchBranch);
    }
    git_network(
        repo_path,
        &["push", "origin", "--delete", branch],
        FETCH_TIMEOUT,
    )
    .await
    .map(|_| ())
    .map_err(|e| RemoteDeleteError::Failed(e.to_string()))
}

/// Whether `branch`'s work already landed in the repo's default base — either as
/// real ancestry (what `git branch -d` accepts) or as a **squash merge**
/// ([`is_squash_merged`]).
///
/// Read-only: the same question [`remove_worktree`] answers on its way to
/// deleting a branch, asked without deleting anything. That is what lets the
/// sidebar say "this one is finished" *before* you decide to close it, instead
/// of only finding out inside the removal dialog.
///
/// Best-effort like the checks it wraps: any git error yields `false`, so an
/// unreadable repo is reported as "not finished" rather than inviting a close.
/// A branch that IS the base answers `false` — you never close the base. So does
/// a branch that has not moved off its base yet (see below).
pub async fn branch_integrated(repo_path: &str, branch: &str) -> bool {
    let base = default_base(repo_path).await;
    if base.is_empty() || base == branch {
        return false;
    }
    // A branch that never moved has not *landed* — it has not started, and the
    // difference matters because the sidebar offers to close what it calls
    // finished. Ancestry alone cannot tell the two apart: a branch that
    // contributed nothing has every one of its commits trivially reachable from
    // the base, so `--is-ancestor` says yes about a worktree you created this
    // morning and never touched.
    if !branch_has_diverged(repo_path, branch, &base).await {
        return false;
    }
    // Real ancestry: the common case for a merge commit. `--is-ancestor` exits 0
    // when every commit on `branch` is already reachable from `base`.
    if git(repo_path, &["merge-base", "--is-ancestor", branch, &base])
        .await
        .is_ok()
    {
        return true;
    }
    is_squash_merged(repo_path, branch, &base).await
}

/// Whether `branch` has done anything since it was created — the question
/// ancestry cannot answer.
///
/// Two branches can be **literally the same commit** (create one from another's
/// tip and touch neither) while one of them landed real work and the other never
/// began, so no walk of the commit graph can separate them. What separates them
/// is movement, and git records that in the branch's **reflog**: its oldest entry
/// is the commit the branch was created at.
///
/// Falls back to the shape of the history when there is no reflog — expired
/// (90 days by default), disabled, or a branch from a clone that never had one.
/// A tip sitting on the base's own first-parent chain is simply an older point of
/// the base line, not a contribution to it; a merged branch's tip hangs off it as
/// a merge's second parent. That fallback is weaker — it cannot see the
/// same-commit case above — but it catches the common one: forked from the base,
/// never touched, base moved on.
///
/// Best-effort in the safe direction: when git tells us nothing, answer `false`
/// so the space is reported as unfinished. Under-reporting costs a manual close;
/// over-reporting offers to delete work that never happened.
async fn branch_has_diverged(repo_path: &str, branch: &str, base: &str) -> bool {
    let Ok(tip) = git(repo_path, &["rev-parse", "--verify", "--quiet", branch]).await else {
        return false;
    };
    let tip = tip.trim();
    if tip.is_empty() {
        return false;
    }

    // The reflog, when there is one: oldest entry = where the branch started.
    if let Ok(log) = git(repo_path, &["rev-list", "-g", branch]).await {
        if let Some(created_at) = log.split_whitespace().last() {
            return created_at != tip;
        }
    }

    // No reflog. Is the tip a plain older commit of the base line?
    let Ok(first_parents) = git(repo_path, &["rev-list", "--first-parent", base]).await else {
        return false;
    };
    !first_parents.split_whitespace().any(|sha| sha == tip)
}

/// Whether `branch`'s net changes are already present in `base` as a squash
/// merge (patch-equivalence), even though its commits aren't ancestors of `base`
/// (so `git branch -d` refuses it). We synthesize a dangling commit holding the
/// branch's tree on top of `merge-base(base, branch)`, then ask `git cherry`
/// whether `base` already contains an equivalent patch — a `-`-prefixed line.
/// This is the canonical squash-merge check (used by e.g. git-delete-squashed).
/// Best-effort: any git error yields `false`, so the branch is kept rather than
/// risk deleting unmerged work.
async fn is_squash_merged(repo_path: &str, branch: &str, base: &str) -> bool {
    let Ok(merge_base) = git(repo_path, &["merge-base", base, branch]).await else {
        return false;
    };
    let merge_base = merge_base.trim();
    if merge_base.is_empty() {
        return false;
    }
    let tree_ref = format!("{branch}^{{tree}}");
    let Ok(tree) = git(repo_path, &["rev-parse", &tree_ref]).await else {
        return false;
    };
    let tree = tree.trim();
    if tree.is_empty() {
        return false;
    }
    // A commit with the branch's full tree, parented on the merge base, so its
    // single patch equals the branch's whole contribution since it diverged.
    let Ok(dangling) = git(
        repo_path,
        &["commit-tree", tree, "-p", merge_base, "-m", "_"],
    )
    .await
    else {
        return false;
    };
    let dangling = dangling.trim();
    if dangling.is_empty() {
        return false;
    }
    // `git cherry <upstream> <head>` marks each commit `+` (not in upstream) or
    // `-` (an equivalent patch already in upstream). A `-` means squash-merged.
    match git(repo_path, &["cherry", base, dangling]).await {
        Ok(out) => out.lines().any(|l| l.trim_start().starts_with('-')),
        Err(_) => false,
    }
}

/// Delete `path` if it still exists, retrying a few times so a just-released
/// Windows directory handle has a moment to clear.
async fn remove_dir_with_retry(path: &str) {
    let p = Path::new(path);
    for _ in 0..4 {
        if !p.exists() {
            return;
        }
        if tokio::fs::remove_dir_all(p).await.is_ok() {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(150)).await;
    }
}

/// List all worktrees of a repo (ADE-created and external). A registered folder
/// that isn't a git repo has no worktrees, so we synthesize a single "main"
/// entry pointing at the folder itself — the project still works as a terminal /
/// file-tree workspace, only its git-only panels stay empty.
pub async fn list_worktrees(repo_path: &str) -> Result<Vec<WorktreeEntry>, Error> {
    if !is_git_repo(repo_path).await {
        return Ok(vec![WorktreeEntry {
            path: repo_path.to_string(),
            branch: None,
            head: None,
            is_main: true,
            created_by_uxnan: false,
        }]);
    }
    let out = git(repo_path, &["worktree", "list", "--porcelain"]).await?;
    let mut entries = parse_worktree_porcelain(&out);
    // When routed through WSL, git reports Linux paths (`/home/u/repo`); map them
    // back to the UNC form the app registered so per-worktree workspace keys line
    // up (the frontend matches worktrees to projects by path). Runtime
    // `cfg!(windows)` so this compiles identically everywhere; it's a no-op off
    // Windows (and for non-WSL repos `parse` returns `None`).
    if cfg!(windows) {
        if let Some(w) = crate::wsl::parse(repo_path) {
            for entry in &mut entries {
                if entry.path.starts_with('/') {
                    entry.path = crate::wsl::to_unc(&w.host, &w.distro, &entry.path);
                }
            }
        }
    }
    for entry in &mut entries {
        if !entry.is_main {
            entry.created_by_uxnan = is_created(&entry.path, repo_path).await;
        }
    }
    Ok(entries)
}

// --- Who created a worktree --------------------------------------------------
//
// `git worktree list` says nothing about an author, and the managed folder is
// only a convention (the `sibling` and `custom` layouts, and a changed setting,
// all break "it is under our root"). So whoever creates a worktree for Uxnan —
// this engine, and the bridge's own `createWorktree` — leaves a record **inside
// the worktree's git admin directory** (`<common dir>/worktrees/<name>/`).
// There it has the worktree's own lifetime: `git worktree remove` and `prune`
// delete the directory, `git worktree move` keeps it, nothing needs cleaning up,
// and it is keyed by the worktree rather than by a path that can be re-spelled.
// Git ignores unknown files there. The left panel reads it to tell a worktree
// Uxnan made from one that appeared on its own (`sidebar-visibility.ts`).

/// The file whose presence says "Uxnan created this worktree".
pub const CREATED_MARKER: &str = "uxnan-created";

/// The worktree's git admin directory, from the `gitdir:` line of its `.git`
/// file. `None` for the primary worktree (its `.git` is a directory) and for
/// anything unreadable. Relative targets resolve against the worktree; a WSL
/// repo's Linux path is mapped to the UNC form this process can read.
async fn worktree_admin_dir(worktree_path: &str, repo_path: &str) -> Option<std::path::PathBuf> {
    let dot_git = Path::new(worktree_path).join(".git");
    let text = tokio::fs::read_to_string(&dot_git).await.ok()?;
    let target = text.lines().find_map(|l| l.strip_prefix("gitdir:"))?.trim();
    if target.is_empty() {
        return None;
    }
    if cfg!(windows) && target.starts_with('/') {
        if let Some(w) = crate::wsl::parse(repo_path) {
            return Some(std::path::PathBuf::from(crate::wsl::to_unc(
                &w.host, &w.distro, target,
            )));
        }
    }
    let target = Path::new(target);
    Some(if target.is_absolute() {
        target.to_path_buf()
    } else {
        Path::new(worktree_path).join(target)
    })
}

/// Record that Uxnan created the worktree at `worktree_path`. Best-effort by
/// design: a creation must not fail because a record could not be written — the
/// worktree would then merely look external, which the panel shows (hidden, with
/// a way back) rather than losing anything.
pub async fn mark_created(worktree_path: &str, repo_path: &str) {
    if let Some(dir) = worktree_admin_dir(worktree_path, repo_path).await {
        let _ = tokio::fs::write(dir.join(CREATED_MARKER), b"").await;
    }
}

/// Whether Uxnan created the worktree at `worktree_path` (see [`mark_created`]).
pub async fn is_created(worktree_path: &str, repo_path: &str) -> bool {
    match worktree_admin_dir(worktree_path, repo_path).await {
        Some(dir) => tokio::fs::metadata(dir.join(CREATED_MARKER)).await.is_ok(),
        None => false,
    }
}

/// Parse `git worktree list --porcelain` output. Blocks are separated by blank
/// lines; the first block is the primary worktree.
pub fn parse_worktree_porcelain(input: &str) -> Vec<WorktreeEntry> {
    let mut entries: Vec<WorktreeEntry> = Vec::new();
    let mut current: Option<WorktreeEntry> = None;

    for line in input.lines() {
        if line.trim().is_empty() {
            if let Some(entry) = current.take() {
                entries.push(entry);
            }
            continue;
        }
        if let Some(path) = line.strip_prefix("worktree ") {
            if let Some(entry) = current.take() {
                entries.push(entry);
            }
            current = Some(WorktreeEntry {
                path: path.to_string(),
                branch: None,
                head: None,
                is_main: false,
                created_by_uxnan: false,
            });
        } else if let Some(head) = line.strip_prefix("HEAD ") {
            if let Some(entry) = current.as_mut() {
                entry.head = Some(head.to_string());
            }
        } else if let Some(branch) = line.strip_prefix("branch ") {
            if let Some(entry) = current.as_mut() {
                entry.branch = Some(branch.trim_start_matches("refs/heads/").to_string());
            }
        }
        // Other markers ("bare", "detached", "locked", ...) are ignored.
    }
    if let Some(entry) = current.take() {
        entries.push(entry);
    }
    if let Some(first) = entries.first_mut() {
        first.is_main = true;
    }
    entries
}

// --- Status, diffs & staging (Phase 3) -------------------------------------

/// List a worktree's changed files. Fast path: `git2` (no subprocess); falls
/// back to the git CLI if `git2` can't handle the repo.
pub async fn status_files(worktree_path: &str) -> Result<Vec<FileChange>, Error> {
    // WSL repos go straight to the CLI (routed through wsl.exe); see worktree_status.
    if !crate::wsl::is_wsl_path(worktree_path) {
        let p = worktree_path.to_string();
        if let Ok(Ok(v)) =
            tokio::task::spawn_blocking(move || crate::gitfast::status_files(&p)).await
        {
            return Ok(v);
        }
    }
    status_files_cli(worktree_path).await
}

/// CLI fallback for [`status_files`] (`git status --porcelain=v1 -z
/// --untracked-files=all`). NUL-terminated so paths with spaces/newlines are
/// safe; rename/copy entries carry the original path in a trailing NUL field.
async fn status_files_cli(worktree_path: &str) -> Result<Vec<FileChange>, Error> {
    let out = git(
        worktree_path,
        &["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    )
    .await?;
    Ok(parse_status_files(&out))
}

/// Parse the NUL-separated `status --porcelain=v1 -z` output into [`FileChange`]s.
pub fn parse_status_files(input: &str) -> Vec<FileChange> {
    let fields: Vec<&str> = input.split('\0').collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < fields.len() {
        let entry = fields[i];
        // Each entry is "XY <path>"; trailing empty field after the last NUL.
        if entry.len() < 4 {
            i += 1;
            continue;
        }
        let index = entry[0..1].to_string();
        let worktree = entry[1..2].to_string();
        let path = entry[3..].to_string();
        // Rename/copy entries are followed by the original path in the next field.
        if index == "R" || index == "C" || worktree == "R" || worktree == "C" {
            i += 1;
        }
        out.push(FileChange {
            path,
            index,
            worktree,
        });
        i += 1;
    }
    out
}

/// Unified diff for one file. `staged` selects the index-vs-HEAD diff; otherwise
/// the worktree-vs-index diff. Fast path: `git2`; CLI fallback.
pub async fn diff_file(worktree_path: &str, file: &str, staged: bool) -> Result<String, Error> {
    // WSL repos go straight to the CLI (routed through wsl.exe); see worktree_status.
    if !crate::wsl::is_wsl_path(worktree_path) {
        let (p, f) = (worktree_path.to_string(), file.to_string());
        if let Ok(Ok(v)) =
            tokio::task::spawn_blocking(move || crate::gitfast::diff_file(&p, &f, staged)).await
        {
            // git2 returns an empty diff for an untracked file unless asked; if it's
            // empty, fall through to the CLI which handles the untracked `--no-index`
            // whole-file case.
            if !v.trim().is_empty() {
                return Ok(v);
            }
        }
    }
    diff_file_cli(worktree_path, file, staged).await
}

/// CLI fallback for [`diff_file`], incl. the untracked whole-file "added" diff.
async fn diff_file_cli(worktree_path: &str, file: &str, staged: bool) -> Result<String, Error> {
    if staged {
        return git(worktree_path, &["diff", "--staged", "--", file]).await;
    }
    let tracked = git(worktree_path, &["diff", "--", file]).await?;
    if !tracked.trim().is_empty() {
        return Ok(tracked);
    }
    // Untracked: show the whole file as added (`--no-index` exits 1 on diff).
    git_diff_tolerant(
        worktree_path,
        &["diff", "--no-index", "--", "/dev/null", file],
    )
    .await
}

/// Per-file added/deleted line counts vs `HEAD`, for the changed-files list. The
/// `path` is worktree-relative (forward-slash, matching `status_files`). Binary
/// files report 0/0. Untracked files have no `HEAD` baseline and are omitted (the
/// frontend marks them as wholly new on its own).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileNumstat {
    pub path: String,
    pub added: u32,
    pub deleted: u32,
}

/// Added/deleted line counts per changed file vs `HEAD`. Fast path: `git2`;
/// CLI fallback (`git diff --numstat HEAD`).
pub async fn numstat(worktree_path: &str) -> Result<Vec<FileNumstat>, Error> {
    // WSL repos go straight to the CLI (routed through wsl.exe); see worktree_status.
    if !crate::wsl::is_wsl_path(worktree_path) {
        let p = worktree_path.to_string();
        if let Ok(Ok(v)) = tokio::task::spawn_blocking(move || crate::gitfast::numstat(&p)).await {
            return Ok(v);
        }
    }
    numstat_cli(worktree_path).await
}

/// CLI fallback for [`numstat`].
async fn numstat_cli(worktree_path: &str) -> Result<Vec<FileNumstat>, Error> {
    let out = git(worktree_path, &["diff", "--numstat", "HEAD"]).await?;
    Ok(parse_numstat(&out))
}

/// Parse `git diff --numstat HEAD` output: `<added>\t<deleted>\t<path>` per line
/// (`-` counts for binary files become 0).
pub fn parse_numstat(input: &str) -> Vec<FileNumstat> {
    let mut out = Vec::new();
    for line in input.lines() {
        let mut parts = line.splitn(3, '\t');
        let (Some(a), Some(d), Some(path)) = (parts.next(), parts.next(), parts.next()) else {
            continue;
        };
        out.push(FileNumstat {
            added: a.trim().parse().unwrap_or(0),
            deleted: d.trim().parse().unwrap_or(0),
            path: path.to_string(),
        });
    }
    out
}

/// Working-tree-vs-`HEAD` diff for one file (`git diff HEAD -- <file>`), used by
/// the editor's change gutter: it shows every line that differs from the last
/// commit (staged *and* unstaged together), which is what an IDE gutter marks.
/// Returns an empty string for a clean or untracked file (untracked files have
/// no `HEAD` baseline — the frontend treats those as wholly added on its own).
pub async fn diff_head(worktree_path: &str, file: &str) -> Result<String, Error> {
    // WSL repos go straight to the CLI (routed through wsl.exe); see worktree_status.
    if !crate::wsl::is_wsl_path(worktree_path) {
        let (p, f) = (worktree_path.to_string(), file.to_string());
        if let Ok(Ok(v)) =
            tokio::task::spawn_blocking(move || crate::gitfast::diff_head(&p, &f)).await
        {
            return Ok(v);
        }
    }
    git(worktree_path, &["diff", "HEAD", "--", file]).await
}

/// Stage a file (`git add`).
pub async fn stage_file(worktree_path: &str, file: &str) -> Result<(), Error> {
    git(worktree_path, &["add", "--", file]).await.map(|_| ())
}

/// Unstage a file (`git restore --staged`).
pub async fn unstage_file(worktree_path: &str, file: &str) -> Result<(), Error> {
    git(worktree_path, &["restore", "--staged", "--", file])
        .await
        .map(|_| ())
}

/// Stage every change (`git add -A`).
pub async fn stage_all(worktree_path: &str) -> Result<(), Error> {
    git(worktree_path, &["add", "-A"]).await.map(|_| ())
}

/// Unstage everything (`git reset -q`).
pub async fn unstage_all(worktree_path: &str) -> Result<(), Error> {
    git(worktree_path, &["reset", "-q"]).await.map(|_| ())
}

/// Discard a file's local changes. For a tracked file, restore it to `HEAD`
/// (both index and worktree); for an untracked file, delete it (`git clean`).
/// Destructive — the frontend confirms first.
pub async fn discard_file(worktree_path: &str, file: &str, untracked: bool) -> Result<(), Error> {
    if untracked {
        git(worktree_path, &["clean", "-fd", "--", file])
            .await
            .map(|_| ())
    } else {
        git(
            worktree_path,
            &[
                "restore",
                "--source=HEAD",
                "--staged",
                "--worktree",
                "--",
                file,
            ],
        )
        .await
        .map(|_| ())
    }
}

/// Apply a unified-diff `patch` to the worktree, feeding it on stdin (so odd
/// paths/content are safe). `cached` targets the index (stage); `reverse`
/// reverses the patch. Powers hunk-level staging — the frontend sends a
/// single-hunk sub-patch built from the file's diff:
/// - stage hunk: `cached = true,  reverse = false`
/// - unstage hunk: `cached = true,  reverse = true`  (from the staged diff)
/// - discard hunk: `cached = false, reverse = true`  (destructive; confirmed)
pub async fn apply_patch(
    worktree_path: &str,
    patch: &str,
    cached: bool,
    reverse: bool,
) -> Result<(), Error> {
    use std::process::Stdio;
    use tokio::io::AsyncWriteExt;

    let mut args: Vec<&str> = vec!["apply", "--whitespace=nowarn"];
    if cached {
        args.push("--cached");
    }
    if reverse {
        args.push("--reverse");
    }
    // `git_command` adds `-C <worktree_path>` and routes a WSL repo through
    // wsl.exe; the patch (forward-slash relative paths) is fed on stdin and is
    // valid in either environment.
    let mut child = git_command(worktree_path, &args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| Error::Git(e.to_string()))?;
    // Feed the patch on stdin while draining git's output concurrently: writing
    // the whole patch before reading would deadlock if git filled its stdout/
    // stderr pipe (a chatty failure on a large patch) while blocked on our read.
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| Error::Git("failed to open git stdin".to_string()))?;
    let patch_bytes = patch.as_bytes().to_vec();
    let writer = async move {
        let res = stdin.write_all(&patch_bytes).await;
        drop(stdin); // EOF so git stops reading
        res
    };
    let (write_res, output) = tokio::join!(writer, child.wait_with_output());
    write_res.map_err(|e| Error::Git(e.to_string()))?;
    let output = output.map_err(|e| Error::Git(e.to_string()))?;
    if !output.status.success() {
        return Err(Error::Git(
            String::from_utf8_lossy(&output.stderr).trim().to_string(),
        ));
    }
    Ok(())
}

/// Commit the staged changes with `message` (`git commit -m`). With `amend`,
/// rewrites the current `HEAD` commit instead of creating a new one
/// (`git commit --amend -m`), which also works to reword with nothing staged.
/// With `sign_off`, appends a `Signed-off-by:` trailer using the configured git
/// identity (`-s`). Without `amend`, fails (surfaced to the user) when nothing is
/// staged.
pub async fn commit(
    worktree_path: &str,
    message: &str,
    amend: bool,
    sign_off: bool,
) -> Result<(), Error> {
    let mut args = vec!["commit", "-m", message];
    if amend {
        args.push("--amend");
    }
    if sign_off {
        args.push("-s");
    }
    git(worktree_path, &args).await.map(|_| ())
}

/// The full staged diff (`git diff --staged`), used to feed the AI
/// commit-message generator (spec `02c` §4.5). Routes through `wsl.exe` for WSL
/// repos like every other command here.
pub async fn staged_diff(worktree_path: &str) -> Result<String, Error> {
    git(worktree_path, &["diff", "--staged"]).await
}

/// Fetch updates for the current branch's remote (`git fetch`) so the local
/// remote-tracking refs — and therefore ahead/behind — reflect the server. A
/// read-only network op that never touches the working tree; it just lets the
/// user check whether there are new upstream commits to pull. Errors (offline, no
/// remote configured) surface to the caller.
pub async fn fetch_remote(worktree_path: &str) -> Result<(), Error> {
    git_network(worktree_path, &["fetch"], FETCH_TIMEOUT)
        .await
        .map(|_| ())
}

/// Push the current branch. Never retried (not idempotent).
///
/// A branch that tracks an upstream is a plain `git push`. One that does not —
/// every new worktree branch, created `--no-track` on purpose so it is not
/// reported as behind its base — is **published**: `git push -u <remote> HEAD`
/// creates the remote branch and records it as the upstream, so the next status
/// read measures ahead/behind against it. The remote is the one git itself
/// would push to ([`pick_publish_remote`]). Uxnan never edits the repository's
/// git configuration to get there (no `push.autoSetupRemote`): the upstream is
/// set by this push, exactly as a user's own `push -u` would.
pub async fn push(worktree_path: &str) -> Result<(), Error> {
    if has_upstream(worktree_path).await {
        return git_network(worktree_path, &["push"], PUSH_TIMEOUT)
            .await
            .map(|_| ());
    }
    let branch = current_branch(worktree_path).await?;
    if branch.is_empty() || branch == "HEAD" {
        return Err(Error::Invalid(
            "a detached HEAD has no branch to publish".to_string(),
        ));
    }
    let config = |key: String| async move {
        git(worktree_path, &["config", "--get", &key])
            .await
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
    };
    let push_remote = config(format!("branch.{branch}.pushRemote")).await;
    let push_default = config("remote.pushDefault".to_string()).await;
    let branch_remote = config(format!("branch.{branch}.remote")).await;
    let remotes = git(worktree_path, &["remote"]).await.unwrap_or_default();
    let remotes: Vec<&str> = remotes
        .lines()
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .collect();
    let remote = pick_publish_remote(
        push_remote.as_deref(),
        push_default.as_deref(),
        branch_remote.as_deref(),
        &remotes,
    )
    .ok_or_else(|| Error::Invalid("this repository has no remote to publish to".to_string()))?;
    git_network(
        worktree_path,
        &["push", "-u", &remote, "HEAD"],
        PUSH_TIMEOUT,
    )
    .await
    .map(|_| ())
}

/// Whether the checked-out branch tracks an upstream (`@{u}` resolves).
async fn has_upstream(worktree_path: &str) -> bool {
    git(
        worktree_path,
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    )
    .await
    .is_ok()
}

/// The remote a first push publishes to, in git's own order of preference:
/// the branch's `pushRemote`, then `remote.pushDefault`, then the branch's
/// `remote` (a `.` there means "this repository", never a publish target),
/// then `origin`, then the only remote when there is exactly one. `None` when
/// nothing qualifies — several remotes and no rule picks one. Pure.
pub fn pick_publish_remote(
    branch_push_remote: Option<&str>,
    push_default: Option<&str>,
    branch_remote: Option<&str>,
    remotes: &[&str],
) -> Option<String> {
    let known = |r: &&str| *r != "." && remotes.contains(r);
    if let Some(r) = [branch_push_remote, push_default, branch_remote]
        .into_iter()
        .flatten()
        .find(known)
    {
        return Some(r.to_string());
    }
    if remotes.contains(&"origin") {
        return Some("origin".to_string());
    }
    match remotes {
        [only] => Some((*only).to_string()),
        _ => None,
    }
}

/// Pull with fast-forward only (`git pull --ff-only`), so a pull never starts a
/// surprise merge; the user resolves diverged history explicitly.
pub async fn pull(worktree_path: &str) -> Result<(), Error> {
    git_network(worktree_path, &["pull", "--ff-only"], FETCH_TIMEOUT)
        .await
        .map(|_| ())
}

// --- History log & commit show (right-panel "History" tab) -----------------

/// Field separator (US) and record separator (RS) used in the `git log` pretty
/// format. Both are control chars that never appear in a commit message, so they
/// parse a multi-line body unambiguously.
const LOG_FIELD_SEP: char = '\u{1f}';
const LOG_RECORD_SEP: char = '\u{1e}';

/// The `--pretty=format:` template for [`log_cli`], matching the field order
/// [`parse_log`] expects (hash, short, parents, name, email, time, refs, subject,
/// body), terminated by the record separator.
pub const LOG_FORMAT: &str = "format:%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1f%b%x1e";

/// List the worktree's commit history (newest first, date order while keeping
/// children before parents), `limit` commits starting `skip` from `HEAD`. Fast
/// path: `git2` revwalk (`Sort::TOPOLOGICAL | TIME`); CLI fallback (`git log
/// --date-order`, the CLI equivalent). An unborn `HEAD` (a repo with no commits)
/// yields an empty list rather than an error.
pub async fn log(worktree_path: &str, limit: usize, skip: usize) -> Result<Vec<CommitInfo>, Error> {
    // WSL repos go straight to the CLI (routed through wsl.exe); see worktree_status.
    if !crate::wsl::is_wsl_path(worktree_path) {
        let p = worktree_path.to_string();
        if let Ok(Ok(v)) =
            tokio::task::spawn_blocking(move || crate::gitfast::log(&p, limit, skip)).await
        {
            return Ok(v);
        }
    }
    log_cli(worktree_path, limit, skip).await
}

/// CLI fallback for [`log`]. Tolerates the "no commits yet" case (empty list).
async fn log_cli(worktree_path: &str, limit: usize, skip: usize) -> Result<Vec<CommitInfo>, Error> {
    let limit_s = limit.to_string();
    let skip_s = format!("--skip={skip}");
    let pretty = format!("--pretty={LOG_FORMAT}");
    let out = match git(
        worktree_path,
        &[
            "log",
            "--date-order",
            &skip_s,
            "-n",
            &limit_s,
            "--decorate=short",
            &pretty,
        ],
    )
    .await
    {
        Ok(out) => out,
        // A fresh repo with no commits: not an error for the history view.
        Err(Error::Git(e)) if e.contains("does not have any commits") => String::new(),
        Err(e) => return Err(e),
    };
    Ok(parse_log(&out))
}

/// Parse the `git log` output produced by [`LOG_FORMAT`] into [`CommitInfo`]s.
/// Records are RS-separated; fields within a record are US-separated.
pub fn parse_log(input: &str) -> Vec<CommitInfo> {
    let mut out = Vec::new();
    for record in input.split(LOG_RECORD_SEP) {
        // Trim the inter-record newline git inserts; skip the trailing empty one.
        let record = record.trim_matches(['\n', '\r']);
        if record.is_empty() {
            continue;
        }
        let fields: Vec<&str> = record.split(LOG_FIELD_SEP).collect();
        if fields.len() < 9 {
            continue;
        }
        out.push(CommitInfo {
            hash: fields[0].to_string(),
            short_hash: fields[1].to_string(),
            parents: fields[2].split_whitespace().map(str::to_string).collect(),
            author_name: fields[3].to_string(),
            author_email: fields[4].to_string(),
            timestamp: fields[5].trim().parse().unwrap_or(0),
            refs: parse_refs(fields[6]),
            subject: fields[7].to_string(),
            body: fields[8].trim_end().to_string(),
        });
    }
    out
}

/// Parse `git log`'s `%D` decoration field (e.g. `HEAD -> main, origin/main,
/// tag: v1.0`) into a flat list of labels. `HEAD -> x` becomes `HEAD` + `x`;
/// `tag: x` is kept as `tag: x` so the frontend can style tags distinctly.
fn parse_refs(input: &str) -> Vec<String> {
    input
        .split(',')
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .flat_map(|p| match p.split_once("->") {
            Some((head, branch)) => vec![head.trim().to_string(), branch.trim().to_string()],
            None => vec![p.to_string()],
        })
        .collect()
}

/// Unified diff a single commit introduced (its first-parent diff). `hash` is
/// validated as hex before use. Fast path: `git2`; CLI fallback (`git show`).
pub async fn show(worktree_path: &str, hash: &str) -> Result<String, Error> {
    if hash.is_empty() || !hash.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(Error::Invalid(format!("invalid commit hash: {hash}")));
    }
    // WSL repos go straight to the CLI (routed through wsl.exe); see worktree_status.
    if !crate::wsl::is_wsl_path(worktree_path) {
        let (p, h) = (worktree_path.to_string(), hash.to_string());
        if let Ok(Ok(v)) = tokio::task::spawn_blocking(move || crate::gitfast::show(&p, &h)).await {
            if !v.trim().is_empty() {
                return Ok(v);
            }
        }
    }
    git(worktree_path, &["show", "--format=", "-p", hash]).await
}

// --- Image diffs (visual before/after, spec `02c` §4.2) --------------------

/// One side of an image diff: the image bytes as a base64 data-URL payload plus
/// its MIME type, ready for the frontend to render as `data:<mime>;base64,<…>`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ImageData {
    pub mime: String,
    pub base64: String,
}

/// Before/after image versions for a changed image file. Either side is `None`
/// when it doesn't exist (an added file has no `old`; a deleted file has no
/// `new`), so the frontend can render an "added"/"removed" state.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImageDiff {
    pub old: Option<ImageData>,
    pub new: Option<ImageData>,
}

pub use crate::fs::image_mime;

/// Raw stdout bytes of a git command (no UTF-8 lossy conversion), for reading
/// binary blobs. Routes through `wsl.exe` for WSL repos like [`git`].
async fn git_bytes(repo_path: &str, args: &[&str]) -> Result<Vec<u8>, Error> {
    let output = git_command(repo_path, args)
        .output()
        .await
        .map_err(|e| Error::Git(e.to_string()))?;
    if !output.status.success() {
        return Err(Error::Git(
            String::from_utf8_lossy(&output.stderr).trim().to_string(),
        ));
    }
    Ok(output.stdout)
}

/// The bytes of `rev_spec` (e.g. `HEAD:img/logo.png` or `:img/logo.png` for the
/// index), or `None` when the blob doesn't exist there (added/deleted side).
async fn blob_bytes(repo_path: &str, rev_spec: &str) -> Option<Vec<u8>> {
    git_bytes(repo_path, &["show", rev_spec])
        .await
        .ok()
        .filter(|b| !b.is_empty())
}

/// Before/after versions of an image `file` for the visual diff viewer. `staged`
/// mirrors [`diff_file`]: the staged view compares `HEAD` → index, the working
/// view compares index → the file on disk. Bytes are base64-encoded for the
/// frontend to render inline; a missing side (added/deleted) is `None`.
pub async fn image_diff(worktree_path: &str, file: &str, staged: bool) -> Result<ImageDiff, Error> {
    let mime = image_mime(file)
        .unwrap_or("application/octet-stream")
        .to_string();
    let encode = |bytes: Vec<u8>| ImageData {
        mime: mime.clone(),
        base64: BASE64.encode(&bytes),
    };

    // Old side: HEAD for the staged view, the index for the working view.
    let old_rev = if staged {
        format!("HEAD:{file}")
    } else {
        format!(":{file}")
    };
    let old = blob_bytes(worktree_path, &old_rev).await.map(encode);

    // New side: the index for the staged view, the working-tree file otherwise.
    let new = if staged {
        blob_bytes(worktree_path, &format!(":{file}"))
            .await
            .map(encode)
    } else {
        let full = format!("{}/{}", worktree_path.trim_end_matches('/'), file);
        tokio::fs::read(&full)
            .await
            .ok()
            .filter(|b| !b.is_empty())
            .map(encode)
    };

    Ok(ImageDiff { old, new })
}

/// Best-effort: which of `paths` (absolute, native or forward-slash) git
/// ignores, in the repository that contains `dir`. Returns one bool per input
/// path, in order — all `false` when `dir` isn't inside a git repo, so the file
/// tree keeps working outside a repository. Mirrors `git check-ignore`: tracked
/// files are never reported ignored even when a rule matches. Used to dim
/// ignored entries in the file-tree tab.
pub fn ignored_flags(dir: &str, paths: &[String]) -> Vec<bool> {
    let mut out = vec![false; paths.len()];
    let Ok(repo) = git2::Repository::discover(dir) else {
        return out;
    };
    // `is_path_ignored` wants a path relative to the workdir; `strip_prefix`
    // compares by component, so mixed `/` vs `\` separators still line up.
    let workdir = repo.workdir().map(std::path::Path::to_path_buf);
    for (i, p) in paths.iter().enumerate() {
        let abs = std::path::PathBuf::from(p);
        let rel = match &workdir {
            Some(w) => abs
                .strip_prefix(w)
                .map(std::path::Path::to_path_buf)
                .unwrap_or(abs),
            None => abs,
        };
        out[i] = repo.is_path_ignored(&rel).unwrap_or(false);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `<parent>/<repo>--<name>`: a worktree beside the repository, where the
    /// app's sibling layout puts one.
    fn sibling(repo_path: &str, name: &str) -> String {
        let repo = Path::new(repo_path);
        let parent = repo
            .parent()
            .unwrap_or(repo)
            .to_string_lossy()
            .replace('\\', "/");
        let leaf = repo.file_name().unwrap().to_string_lossy();
        format!("{}/{leaf}--{name}", parent.trim_end_matches('/'))
    }

    #[test]
    fn every_git_carries_the_background_environment() {
        let cmd = git_command("/repo", &["status"]);
        let envs: Vec<(String, Option<String>)> = cmd
            .as_std()
            .get_envs()
            .map(|(k, v)| {
                (
                    k.to_string_lossy().into_owned(),
                    v.map(|v| v.to_string_lossy().into_owned()),
                )
            })
            .collect();
        for (key, value) in GIT_ENV {
            assert!(
                envs.contains(&(key.to_string(), Some(value.to_string()))),
                "{key} not set"
            );
        }
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_network_git_that_never_answers_is_killed_at_its_limit() {
        let tmp = tempfile::tempdir().unwrap();
        let repo = tmp.path().to_string_lossy().into_owned();
        git(&repo, &["init", "-q"]).await.unwrap();
        // A "remote" whose transport never says a word: fetch would wait on it
        // forever without the limit.
        let started = std::time::Instant::now();
        let err = git_network(
            &repo,
            &[
                "-c",
                "protocol.ext.allow=always",
                "fetch",
                "ext::sh -c sleep% 20",
            ],
            Duration::from_millis(800),
        )
        .await
        .unwrap_err();
        assert!(started.elapsed() < Duration::from_secs(10));
        assert!(err.to_string().contains("did not finish"), "{err}");
    }

    #[test]
    fn targeted_fetch_is_quiet_and_skips_tags() {
        assert_eq!(
            fetch_args("pull/42/head"),
            ["fetch", "--quiet", "--no-tags", "origin", "pull/42/head"]
        );
    }

    #[test]
    fn parses_porcelain_with_main_and_worktrees() {
        let input = "worktree /repo/main\nHEAD aaa111\nbranch refs/heads/main\n\nworktree /repo--feature\nHEAD bbb222\nbranch refs/heads/feature/x\n\nworktree /repo--detached\nHEAD ccc333\ndetached\n";
        let entries = parse_worktree_porcelain(input);
        assert_eq!(entries.len(), 3);

        assert_eq!(entries[0].path, "/repo/main");
        assert_eq!(entries[0].branch.as_deref(), Some("main"));
        assert!(entries[0].is_main);

        assert_eq!(entries[1].branch.as_deref(), Some("feature/x"));
        assert!(!entries[1].is_main);

        assert_eq!(entries[2].branch, None); // detached
        assert_eq!(entries[2].head.as_deref(), Some("ccc333"));
    }

    #[test]
    fn empty_output_yields_no_entries() {
        assert!(parse_worktree_porcelain("").is_empty());
    }

    #[tokio::test]
    async fn stale_worktrees_are_the_ones_git_lists_but_disk_does_not_have() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let alive = sibling(&repo_path, "alive");
        let gone = sibling(&repo_path, "gone");
        add_worktree(&repo_path, "alive", &alive, Some("main"))
            .await
            .unwrap();
        add_worktree(&repo_path, "gone", &gone, Some("main"))
            .await
            .unwrap();
        assert!(stale_worktrees(&repo_path).await.is_empty());

        // Deleted from outside the app — git keeps listing it until pruned,
        // which is exactly why the sidebar showed checkouts that are not there.
        std::fs::remove_dir_all(&gone).unwrap();
        assert_eq!(stale_worktrees(&repo_path).await, vec![gone.clone()]);

        // The main worktree is never reported: if THAT is gone the whole
        // repository is, which is a different problem.
        assert!(!stale_worktrees(&repo_path).await.contains(&repo_path));

        prune_worktrees(&repo_path).await;
        assert!(stale_worktrees(&repo_path).await.is_empty());
        // Pruning touched records, not files: the live worktree is untouched.
        assert!(std::path::Path::new(&alive).is_dir());
    }

    #[test]
    fn parses_the_git_version_line() {
        assert_eq!(
            parse_git_version("git version 2.45.1.windows.1\n").as_deref(),
            Some("2.45.1.windows.1")
        );
        assert_eq!(
            parse_git_version("git version 2.45.1").as_deref(),
            Some("2.45.1")
        );
        // Anything that isn't a version line reports "unknown", not a bogus value.
        assert_eq!(parse_git_version(""), None);
        assert_eq!(parse_git_version("command not found"), None);
        assert_eq!(parse_git_version("git version "), None);
    }

    #[tokio::test]
    async fn identity_reads_the_configured_author_and_version() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        // `init_repo` sets the author LOCALLY. The identity is deliberately read
        // from the global/system config, so a repo's own override must not show
        // up here — otherwise the pane would report an identity the user does
        // not actually have anywhere else.
        let id = identity(&repo_path).await;
        assert_ne!(id.name.as_deref(), Some("Uxnan Test"));
        assert_ne!(id.email.as_deref(), Some("test@uxnan.dev"));
        // git is on PATH in every environment that runs these tests.
        assert!(id.version.is_some(), "no git version reported");
    }

    #[test]
    fn repo_name_is_final_component() {
        assert_eq!(repo_name("/home/u/myrepo"), "myrepo");
    }

    #[test]
    fn parses_remote_owner_across_url_forms() {
        // SCP-like SSH.
        let r = parse_remote_owner("git@github.com:luisgamas/uxnan.git").unwrap();
        assert_eq!(r.host, "github.com");
        assert_eq!(r.owner, "luisgamas");
        assert_eq!(
            r.avatar_url.as_deref(),
            Some("https://github.com/luisgamas.png?size=200")
        );

        // HTTPS with the `.git` suffix.
        let r = parse_remote_owner("https://github.com/luisgamas/uxnan.git").unwrap();
        assert_eq!(r.owner, "luisgamas");

        // HTTPS with an embedded token/user is stripped to the host.
        let r = parse_remote_owner("https://x-token:secret@github.com/acme/app").unwrap();
        assert_eq!(r.host, "github.com");
        assert_eq!(r.owner, "acme");

        // ssh:// scheme form.
        let r = parse_remote_owner("ssh://git@gitlab.com/group/proj.git").unwrap();
        assert_eq!(r.host, "gitlab.com");
        assert_eq!(
            r.avatar_url.as_deref(),
            Some("https://gitlab.com/group.png")
        );

        // Unknown host: parsed, but no avatar URL.
        let r = parse_remote_owner("https://bitbucket.org/team/repo.git").unwrap();
        assert_eq!(r.host, "bitbucket.org");
        assert!(r.avatar_url.is_none());

        // Garbage / empty return None rather than a bogus owner.
        assert!(parse_remote_owner("").is_none());
        assert!(parse_remote_owner("not-a-url").is_none());
    }

    #[test]
    fn parses_status_dirty_and_ahead_behind() {
        let input =
            "## main...origin/main [ahead 2, behind 1]\n M src/a.rs\n?? new.txt\nA  added.rs\n";
        let s = parse_status_porcelain(input);
        assert_eq!(s.dirty, 3);
        assert_eq!(s.ahead, 2);
        assert_eq!(s.behind, 1);
    }

    #[test]
    fn parses_status_clean_no_upstream() {
        let s = parse_status_porcelain("## main\n");
        assert_eq!(
            s,
            WorktreeStatus {
                unpublished: true,
                ..WorktreeStatus::default()
            }
        );
    }

    #[test]
    fn same_remote_url_ignores_git_suffix_and_case() {
        assert!(same_remote_url(
            "git@github.com:Alice/app.git",
            "git@github.com:alice/app"
        ));
        assert!(same_remote_url("https://h/a/b/", "https://h/a/b.git"));
        assert!(!same_remote_url("https://h/a/b", "https://h/a/c"));
    }

    /// A change request checked out from a fork tracks the fork's branch: the
    /// fork becomes a named remote and the worktree branch's upstream.
    #[tokio::test]
    async fn a_checked_out_fork_branch_tracks_the_fork() {
        let repo = tempfile::tempdir().unwrap();
        let fork = tempfile::tempdir().unwrap();
        let linked = tempfile::tempdir().unwrap();
        let repo_path = repo.path().to_string_lossy().to_string();
        let fork_path = fork.path().to_string_lossy().to_string();
        init_repo(&fork_path).await;
        run_git(&fork_path, &["checkout", "-b", "patch-1"]).await;
        init_repo(&repo_path).await;

        let remote = ensure_remote(&repo_path, "alice", &fork_path)
            .await
            .unwrap();
        assert_eq!(remote, "alice");
        // Reusing it is idempotent; a clash picks the `fork-` name.
        assert_eq!(
            ensure_remote(&repo_path, "alice", &fork_path)
                .await
                .unwrap(),
            "alice"
        );
        assert_eq!(
            ensure_remote(&repo_path, "alice", "https://example.invalid/x/y.git")
                .await
                .unwrap(),
            "fork-alice"
        );

        fetch_branch(&repo_path, "alice", "patch-1").await.unwrap();
        let wt = linked.path().join("wt").to_string_lossy().to_string();
        add_worktree(&repo_path, "patch-1", &wt, Some("alice/patch-1"))
            .await
            .unwrap();
        set_upstream(&repo_path, "patch-1", "alice", "patch-1")
            .await
            .unwrap();
        assert!(has_upstream(&wt).await);
        assert!(!worktree_status_cli(&wt).await.unwrap().unpublished);
        assert!(fetch_branch(&repo_path, "alice", "-x").await.is_err());
    }

    #[test]
    fn publish_remote_follows_gits_preference_order() {
        let both = ["origin", "fork"];
        assert_eq!(
            pick_publish_remote(Some("fork"), Some("origin"), None, &both).as_deref(),
            Some("fork")
        );
        assert_eq!(
            pick_publish_remote(None, Some("fork"), Some("origin"), &both).as_deref(),
            Some("fork")
        );
        assert_eq!(
            pick_publish_remote(None, None, Some("fork"), &both).as_deref(),
            Some("fork")
        );
        // `.` (the repository itself) and unknown names never win.
        assert_eq!(
            pick_publish_remote(None, None, Some("."), &both).as_deref(),
            Some("origin")
        );
        assert_eq!(
            pick_publish_remote(Some("gone"), None, None, &both).as_deref(),
            Some("origin")
        );
        assert_eq!(
            pick_publish_remote(None, None, None, &["upstream"]).as_deref(),
            Some("upstream")
        );
        assert_eq!(pick_publish_remote(None, None, None, &["a", "b"]), None);
        assert_eq!(pick_publish_remote(None, None, None, &[]), None);
    }

    #[test]
    fn only_a_named_branch_without_upstream_is_unpublished() {
        for (line, unpublished) in [
            ("## main...origin/main", false),
            ("## main...origin/main [ahead 1]", false),
            ("## wt/quiet-fox", true),
            ("## HEAD (no branch)", false),
            ("## No commits yet on main", false),
            ("## Initial commit on main", false),
        ] {
            assert_eq!(
                parse_status_porcelain(line).unpublished,
                unpublished,
                "{line}"
            );
        }
    }

    #[test]
    fn branch_lines_are_trimmed_and_deblanked() {
        let input = "main\n feature/x \n\nrelease/1.0\n";
        assert_eq!(
            parse_branch_lines(input),
            vec!["main", "feature/x", "release/1.0"]
        );
    }

    #[test]
    fn parses_status_files_codes_and_paths() {
        // NUL-separated: staged-modified, unstaged-modified, untracked, staged-add.
        let input = "M  src/a.rs\0 M src/b.rs\0?? new file.txt\0A  added.rs\0";
        let files = parse_status_files(input);
        assert_eq!(files.len(), 4);
        assert_eq!(files[0].path, "src/a.rs");
        assert_eq!(
            (files[0].index.as_str(), files[0].worktree.as_str()),
            ("M", " ")
        );
        assert_eq!(
            (files[1].index.as_str(), files[1].worktree.as_str()),
            (" ", "M")
        );
        assert_eq!(files[2].path, "new file.txt");
        assert_eq!(files[2].index, "?");
        assert_eq!(files[3].index, "A");
    }

    #[test]
    fn parses_status_files_consumes_rename_orig_path() {
        // A rename entry is followed by the original path in the next NUL field.
        let input = "R  new.rs\0old.rs\0 M other.rs\0";
        let files = parse_status_files(input);
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].index, "R");
        assert_eq!(files[0].path, "new.rs"); // orig "old.rs" consumed, not its own entry
        assert_eq!(files[1].path, "other.rs");
    }

    #[test]
    fn parses_status_files_empty() {
        assert!(parse_status_files("").is_empty());
    }

    #[test]
    fn parses_numstat_counts_and_binary() {
        let input = "3\t1\tsrc/a.rs\n0\t5\tsrc/b.rs\n-\t-\timg.png\n";
        let stats = parse_numstat(input);
        assert_eq!(stats.len(), 3);
        assert_eq!((stats[0].added, stats[0].deleted), (3, 1));
        assert_eq!(stats[0].path, "src/a.rs");
        assert_eq!((stats[1].added, stats[1].deleted), (0, 5));
        // Binary "-\t-" parses to 0/0.
        assert_eq!((stats[2].added, stats[2].deleted), (0, 0));
        assert_eq!(stats[2].path, "img.png");
    }

    #[test]
    fn parses_numstat_empty() {
        assert!(parse_numstat("").is_empty());
    }

    #[test]
    fn parses_log_records_fields_and_merges() {
        // Two records (US between fields, RS terminates each). The second is a
        // merge (two parents) with a multi-line body and a HEAD/branch decoration.
        let input = "h1\u{1f}h1s\u{1f}p0\u{1f}Ann\u{1f}ann@x\u{1f}1700000000\u{1f}\u{1f}first\u{1f}\u{1e}\nh2\u{1f}h2s\u{1f}p1 p0\u{1f}Bob\u{1f}bob@x\u{1f}1700000100\u{1f}HEAD -> main, tag: v1\u{1f}merge branch\u{1f}line one\nline two\u{1e}\n";
        let commits = parse_log(input);
        assert_eq!(commits.len(), 2);

        assert_eq!(commits[0].hash, "h1");
        assert_eq!(commits[0].short_hash, "h1s");
        assert_eq!(commits[0].parents, vec!["p0"]);
        assert_eq!(commits[0].author_name, "Ann");
        assert_eq!(commits[0].timestamp, 1700000000);
        assert_eq!(commits[0].subject, "first");
        assert!(commits[0].body.is_empty());
        assert!(commits[0].refs.is_empty());

        assert_eq!(commits[1].parents, vec!["p1", "p0"]); // merge
        assert_eq!(commits[1].body, "line one\nline two");
        assert_eq!(commits[1].refs, vec!["HEAD", "main", "tag: v1"]);
    }

    #[test]
    fn parses_log_empty() {
        assert!(parse_log("").is_empty());
        assert!(parse_log("\n").is_empty());
    }

    #[test]
    fn parse_refs_splits_head_arrow_and_keeps_tags() {
        assert_eq!(
            parse_refs("HEAD -> main, origin/main, tag: v1.0"),
            vec!["HEAD", "main", "origin/main", "tag: v1.0"]
        );
        assert!(parse_refs("").is_empty());
    }

    // --- Squash-merge branch cleanup (integration; needs the git CLI) ---------

    /// Run a git command in `dir`, panicking with context on failure.
    async fn run_git(dir: &str, args: &[&str]) {
        git(dir, args)
            .await
            .unwrap_or_else(|e| panic!("git {args:?} in {dir} failed: {e:?}"));
    }

    #[test]
    fn valid_branch_names_accepted() {
        for name in [
            "pr-42",
            "issue-17",
            "feat/github-integration",
            "17-fix-the-login",
            "release_1.2",
        ] {
            assert!(is_valid_branch_name(name), "{name} should be valid");
        }
    }

    #[test]
    fn invalid_branch_names_rejected() {
        for name in [
            "",            // empty
            "-force",      // could be read as a flag
            "/leading",    // leading slash
            "trailing/",   // trailing slash
            ".hidden",     // leading dot
            "trailing.",   // trailing dot
            "feat..bug",   // double dot
            "feat//bug",   // double slash
            "a b",         // space
            "wip.lock",    // .lock suffix
            "@",           // the reflog shorthand
            "head@{0}",    // @{ sequence
            "back\\slash", // backslash
            "star*",       // glob
            "tilde~1",     // ancestry
            "caret^",      // ancestry
            "colon:name",  // refspec separator
            "question?",   // glob
            "brack[et",    // glob
        ] {
            assert!(!is_valid_branch_name(name), "{name:?} should be rejected");
        }
    }

    #[test]
    fn remote_branch_lines_strip_prefix_and_drop_head() {
        let out = "origin/HEAD\norigin/main\norigin/feat/github\nupstream/main\n\n";
        let branches = parse_remote_branch_lines(out);
        // `origin/HEAD` is a symref alias, not a branch; `upstream/main` is the
        // same branch as `origin/main` once short-named, so it de-duplicates.
        assert_eq!(branches, vec!["main", "feat/github"]);
    }

    #[test]
    fn remote_branch_lines_ignore_refs_without_a_remote() {
        assert!(parse_remote_branch_lines("main\n").is_empty());
    }

    /// Init a repo on `main` with a deterministic identity and signing off, plus
    /// one initial commit so branches have a shared base.
    async fn init_repo(dir: &str) {
        run_git(dir, &["init", "-b", "main"]).await;
        run_git(dir, &["config", "user.email", "test@uxnan.dev"]).await;
        run_git(dir, &["config", "user.name", "Uxnan Test"]).await;
        run_git(dir, &["config", "commit.gpgsign", "false"]).await;
        // Keep line endings byte-exact so a captured diff round-trips on Windows.
        run_git(dir, &["config", "core.autocrlf", "false"]).await;
        std::fs::write(format!("{dir}/README.md"), "base\n").unwrap();
        run_git(dir, &["add", "-A"]).await;
        run_git(dir, &["commit", "-m", "initial"]).await;
    }

    /// A fresh worktree branch (created `--no-track`) is unpublished, and one
    /// push publishes it: the remote gains the branch and the local branch
    /// tracks it, so status stops calling it unpublished.
    #[tokio::test]
    async fn push_publishes_a_new_worktree_branch_and_sets_its_upstream() {
        let repo = tempfile::tempdir().unwrap();
        let remote = tempfile::tempdir().unwrap();
        let linked = tempfile::tempdir().unwrap();
        let repo_path = repo.path().to_string_lossy().to_string();
        let remote_path = remote.path().to_string_lossy().to_string();
        init_repo(&repo_path).await;
        run_git(&remote_path, &["init", "--bare", "-b", "main"]).await;
        run_git(&repo_path, &["remote", "add", "origin", &remote_path]).await;
        run_git(&repo_path, &["push", "-u", "origin", "main"]).await;

        let wt = linked.path().join("wt").to_string_lossy().to_string();
        add_worktree(&repo_path, "wt/fresh", &wt, Some("main"))
            .await
            .unwrap();
        let before = worktree_status_cli(&wt).await.unwrap();
        assert!(before.unpublished, "a --no-track branch starts unpublished");

        push(&wt).await.unwrap();

        assert!(has_upstream(&wt).await);
        let after = worktree_status_cli(&wt).await.unwrap();
        assert!(!after.unpublished);
        let remote_heads = run_git_stdout(&remote_path, &["branch", "--list", "wt/fresh"]).await;
        assert!(remote_heads.contains("wt/fresh"), "{remote_heads}");
    }

    /// What the CLI answers for a row — the path `repo_status` takes when
    /// libgit2 cannot open the folder.
    async fn repo_status_by_cli(path: &str) -> RepoStatus {
        if !is_git_repo(path).await {
            return RepoStatus::default();
        }
        RepoStatus {
            branch: current_branch(path)
                .await
                .ok()
                .map(|b| b.trim().to_string())
                .filter(|b| !b.is_empty() && b != "HEAD"),
            status: worktree_status_cli(path).await.unwrap(),
            is_repo: true,
        }
    }

    /// The sweep's libgit2 row reads exactly what the CLI reads, in every state
    /// a row can be in — so dropping the two `git` spawns per worktree changes
    /// no badge and no branch name.
    #[tokio::test]
    async fn a_row_read_by_libgit2_matches_the_cli() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        let same = |label: &'static str, path: String| async move {
            let fast = crate::gitfast::repo_status(&path).unwrap();
            assert_eq!(fast, repo_status_by_cli(&path).await, "{label}");
            assert_eq!(repo_status(&path).await.unwrap(), fast, "{label}");
        };

        // A branch, clean, then dirty (a modified file and an untracked one).
        same("clean branch", repo_path.clone()).await;
        std::fs::write(format!("{repo_path}/README.md"), "edited\n").unwrap();
        std::fs::create_dir_all(format!("{repo_path}/new/deep")).unwrap();
        std::fs::write(format!("{repo_path}/new/deep/a.md"), "x").unwrap();
        same("dirty branch", repo_path.clone()).await;

        // A linked worktree on its own branch.
        let linked = tempfile::tempdir().unwrap();
        let linked_path = format!("{}/wt", crate::worktreeloc::canonical_temp(linked.path()));
        run_git(
            &repo_path,
            &["worktree", "add", "-b", "feat/x", &linked_path],
        )
        .await;
        same("linked worktree", linked_path.clone()).await;

        // Detached HEAD: no branch.
        run_git(&linked_path, &["checkout", "--detach"]).await;
        same("detached", linked_path).await;

        // A branch with no commit yet.
        let unborn = tempfile::tempdir().unwrap();
        let unborn_path = crate::worktreeloc::canonical_temp(unborn.path());
        run_git(&unborn_path, &["init", "-b", "fresh"]).await;
        same("unborn branch", unborn_path).await;

        // Not a repository: libgit2 refuses it, and the CLI path answers.
        let plain = tempfile::tempdir().unwrap();
        let plain_path = crate::worktreeloc::canonical_temp(plain.path());
        assert!(crate::gitfast::repo_status(&plain_path).is_err());
        assert_eq!(
            repo_status(&plain_path).await.unwrap(),
            RepoStatus::default()
        );
    }

    /// "Is it a repository?" answered by libgit2 for a worktree root agrees
    /// with `git rev-parse --is-inside-work-tree`, and everything libgit2 does
    /// not prove is still git's to answer — a subfolder inside a repository is
    /// one, a plain folder and a bare repository are not.
    #[tokio::test]
    async fn is_git_repo_agrees_with_git_everywhere() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        let sub = format!("{repo_path}/sub/deeper");
        std::fs::create_dir_all(&sub).unwrap();
        let linked_dir = tempfile::tempdir().unwrap();
        let linked = format!(
            "{}/wt",
            crate::worktreeloc::canonical_temp(linked_dir.path())
        );
        run_git(&repo_path, &["worktree", "add", "-b", "feat/y", &linked]).await;
        let plain = tempfile::tempdir().unwrap();
        let plain_path = crate::worktreeloc::canonical_temp(plain.path());
        let bare = tempfile::tempdir().unwrap();
        let bare_path = crate::worktreeloc::canonical_temp(bare.path());
        run_git(&bare_path, &["init", "--bare"]).await;

        for (label, path, expected) in [
            ("root", repo_path.clone(), true),
            ("subfolder", sub, true),
            ("linked worktree", linked, true),
            ("plain folder", plain_path, false),
            ("bare repository", bare_path, false),
            (
                "inside the git directory",
                format!("{repo_path}/.git/refs"),
                false,
            ),
        ] {
            let by_git = matches!(
                git(&path, &["rev-parse", "--is-inside-work-tree"]).await,
                Ok(out) if out.trim() == "true"
            );
            assert_eq!(by_git, expected, "git, {label}");
            assert_eq!(is_git_repo(&path).await, expected, "is_git_repo, {label}");
        }
    }

    /// A worktree made by plain `git worktree add` — what an agent or a person
    /// does outside Uxnan — carries no record, one Uxnan made does, and the
    /// primary worktree is never "created".
    #[tokio::test]
    async fn listing_tells_a_worktree_uxnan_made_from_one_that_appeared_on_its_own() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let outside = sibling(&repo_path, "outside");
        run_git(&repo_path, &["worktree", "add", "-b", "outside", &outside]).await;
        let ours = sibling(&repo_path, "ours");
        add_worktree(&repo_path, "ours", &ours, Some("main"))
            .await
            .unwrap();
        mark_created(&ours, &repo_path).await;

        let listed = list_worktrees(&repo_path).await.unwrap();
        let by = |path: &str| listed.iter().find(|e| e.path == path).unwrap().clone();
        assert!(
            !by(&repo_path).created_by_uxnan,
            "the primary is not 'created'"
        );
        assert!(!by(&outside).created_by_uxnan, "outside: {listed:?}");
        assert!(by(&ours).created_by_uxnan, "ours: {listed:?}");
    }

    /// The record has the worktree's own lifetime: it moves with `git worktree
    /// move` and is gone with `git worktree remove` — nothing to clean up.
    #[tokio::test]
    async fn the_creation_record_follows_the_worktree_and_dies_with_it() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        let wt = sibling(&repo_path, "ours");
        add_worktree(&repo_path, "ours", &wt, Some("main"))
            .await
            .unwrap();
        mark_created(&wt, &repo_path).await;
        assert!(is_created(&wt, &repo_path).await);

        let moved = sibling(&repo_path, "moved");
        run_git(&repo_path, &["worktree", "move", &wt, &moved]).await;
        assert!(is_created(&moved, &repo_path).await, "a move keeps it");

        let admin = worktree_admin_dir(&moved, &repo_path).await.unwrap();
        assert!(admin.join(CREATED_MARKER).exists());
        run_git(&repo_path, &["worktree", "remove", &moved]).await;
        assert!(!admin.exists(), "git deletes the whole admin directory");
    }

    #[tokio::test]
    async fn a_folder_without_a_git_file_is_not_created_by_uxnan_and_marking_it_is_harmless() {
        let dir = tempfile::tempdir().unwrap();
        let path = crate::worktreeloc::canonical_temp(dir.path());
        mark_created(&path, &path).await; // no `.git` file: nothing to write, no panic
        assert!(!is_created(&path, &path).await);
        // The primary worktree's `.git` is a directory, not a `gitdir:` file.
        std::fs::create_dir(format!("{path}/.git")).unwrap();
        assert!(!is_created(&path, &path).await);
    }

    #[tokio::test]
    async fn a_review_and_a_row_read_the_repository_in_one_answer_each() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        std::fs::write(format!("{repo_path}/README.md"), "base\nmore\n").unwrap();

        let review = review(&repo_path).await.unwrap();
        assert!(review.is_repo);
        assert_eq!(review.files.len(), 1, "{review:?}");
        assert_eq!(review.files[0].path, "README.md");
        assert_eq!(review.numstat[0].added, 1);
        assert_eq!(review.status.dirty, 1);
        assert!(review.head.as_deref().is_some_and(|h| h.len() == 40));

        let row = repo_status(&repo_path).await.unwrap();
        assert!(row.is_repo);
        assert_eq!(row.branch.as_deref(), Some("main"));
        assert_eq!(row.status.dirty, 1);

        // The wire shape the app's panels read: the counts flattened in.
        let wire = serde_json::to_value(&row).unwrap();
        assert_eq!(wire["dirty"], 1);
        assert_eq!(wire["isRepo"], true);
    }

    #[tokio::test]
    async fn remove_worktree_keeps_branch_by_default() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        // A feature worktree — even a fully-merged branch stays untouched when no
        // cleanup is opted into: removing a worktree removes only the worktree.
        let wt = sibling(&repo_path, "feature");
        add_worktree(&repo_path, "feature", &wt, Some("main"))
            .await
            .unwrap();

        let outcome = remove_worktree(
            &repo_path,
            &wt,
            Some("feature"),
            false,
            BranchCleanup::default(),
        )
        .await
        .unwrap();
        assert!(!outcome.local_branch_deleted, "branch is kept by default");
        assert!(!outcome.remote_branch_deleted);
        assert!(!outcome.local_branch_unmerged);
        // The branch is still there; the worktree is gone.
        let branches = list_branches(&repo_path).await.unwrap();
        assert!(branches.iter().any(|b| b == "feature"));
        assert!(!std::path::Path::new(&wt).exists());
    }

    #[tokio::test]
    async fn remove_worktree_deletes_squash_merged_branch_when_requested() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        // A feature worktree with its own commit.
        let wt = sibling(&repo_path, "feature");
        add_worktree(&repo_path, "feature", &wt, Some("main"))
            .await
            .unwrap();
        std::fs::write(format!("{wt}/feature.txt"), "hello\n").unwrap();
        run_git(&wt, &["add", "-A"]).await;
        run_git(&wt, &["commit", "-m", "add feature"]).await;

        // Squash-merge it into main: the same net diff, a different commit — so
        // `git branch -d feature` would refuse it.
        run_git(&repo_path, &["merge", "--squash", "feature"]).await;
        run_git(&repo_path, &["commit", "-m", "squash feature"]).await;

        let cleanup = BranchCleanup {
            delete_local: true,
            ..Default::default()
        };
        let outcome = remove_worktree(&repo_path, &wt, Some("feature"), false, cleanup)
            .await
            .unwrap();
        assert!(outcome.local_branch_deleted, "branch should be deleted");
        assert!(outcome.squash_merged, "via squash-merge detection");
        assert!(!outcome.local_branch_unmerged);
        // The branch is really gone.
        let branches = list_branches(&repo_path).await.unwrap();
        assert!(!branches.iter().any(|b| b == "feature"));
    }

    #[tokio::test]
    async fn remove_worktree_keeps_unmerged_branch_unless_forced() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "wip");
        add_worktree(&repo_path, "wip", &wt, Some("main"))
            .await
            .unwrap();
        std::fs::write(format!("{wt}/wip.txt"), "unmerged\n").unwrap();
        run_git(&wt, &["add", "-A"]).await;
        run_git(&wt, &["commit", "-m", "wip work"]).await;

        // Requested a local delete, but the branch is genuinely unmerged and no
        // force was given → it's kept and reported unmerged (no work lost).
        let cleanup = BranchCleanup {
            delete_local: true,
            ..Default::default()
        };
        let outcome = remove_worktree(&repo_path, &wt, Some("wip"), false, cleanup)
            .await
            .unwrap();
        assert!(outcome.local_branch_unmerged, "unmerged branch is kept");
        assert!(!outcome.local_branch_deleted);
        assert!(!outcome.squash_merged);
        let branches = list_branches(&repo_path).await.unwrap();
        assert!(branches.iter().any(|b| b == "wip"));
    }

    #[tokio::test]
    async fn branch_integrated_sees_a_merged_branch() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "feature");
        add_worktree(&repo_path, "feature", &wt, Some("main"))
            .await
            .unwrap();
        std::fs::write(format!("{wt}/f.txt"), "work\n").unwrap();
        run_git(&wt, &["add", "-A"]).await;
        run_git(&wt, &["commit", "-m", "feature work"]).await;

        assert!(
            !branch_integrated(&repo_path, "feature").await,
            "unmerged work is not finished"
        );

        run_git(&repo_path, &["merge", "--no-ff", "-m", "merge", "feature"]).await;
        assert!(
            branch_integrated(&repo_path, "feature").await,
            "a merged branch is finished"
        );
    }

    #[tokio::test]
    async fn branch_integrated_sees_a_squash_merged_branch() {
        // The case plain ancestry misses: the base carries the same net diff as a
        // single commit, so no commit of the branch is an ancestor of it.
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "squashed");
        add_worktree(&repo_path, "squashed", &wt, Some("main"))
            .await
            .unwrap();
        std::fs::write(format!("{wt}/s.txt"), "squashed work\n").unwrap();
        run_git(&wt, &["add", "-A"]).await;
        run_git(&wt, &["commit", "-m", "part one"]).await;

        run_git(&repo_path, &["merge", "--squash", "squashed"]).await;
        run_git(&repo_path, &["commit", "-m", "squashed work"]).await;

        assert!(
            branch_integrated(&repo_path, "squashed").await,
            "a squash-merged branch is finished even though its commits aren't ancestors"
        );
    }

    #[tokio::test]
    async fn branch_integrated_ignores_an_untouched_branch_after_the_base_moves() {
        // Reported from real use, and the case the first guard missed: the
        // worktree was created from `main`, never touched, and `main` moved on.
        // The tips no longer match, so comparing them proves nothing — but the
        // branch is still just an older point of the base line, and ancestry says
        // yes about it. It showed the "landed" chip next to genuinely merged
        // branches.
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "untouched");
        add_worktree(&repo_path, "untouched", &wt, Some("main"))
            .await
            .unwrap();

        // The base moves on, without the branch contributing anything.
        std::fs::write(format!("{repo_path}/later.txt"), "moved on\n").unwrap();
        run_git(&repo_path, &["add", "-A"]).await;
        run_git(&repo_path, &["commit", "-m", "base moves on"]).await;

        assert!(
            !branch_integrated(&repo_path, "untouched").await,
            "a branch that never moved has not landed, however far the base went"
        );
    }

    #[tokio::test]
    async fn branch_integrated_separates_two_branches_on_the_same_commit() {
        // The case no walk of the commit graph can decide: create a branch from a
        // merged branch's tip and touch neither, and the two refs are literally
        // the same commit. One did the work, the other never started. Only the
        // reflog — which records where each branch began — tells them apart.
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "did-the-work");
        add_worktree(&repo_path, "did-the-work", &wt, Some("main"))
            .await
            .unwrap();
        std::fs::write(format!("{wt}/w.txt"), "real work\n").unwrap();
        run_git(&wt, &["add", "-A"]).await;
        run_git(&wt, &["commit", "-m", "the work"]).await;
        run_git(
            &repo_path,
            &["merge", "--no-ff", "-m", "merge", "did-the-work"],
        )
        .await;

        // A second branch created at the first one's tip, never touched.
        run_git(&repo_path, &["branch", "never-started", "did-the-work"]).await;

        assert!(
            branch_integrated(&repo_path, "did-the-work").await,
            "it contributed the commit the base merged"
        );
        assert!(
            !branch_integrated(&repo_path, "never-started").await,
            "same commit, but this one never did anything"
        );
    }

    #[tokio::test]
    async fn branch_integrated_does_not_call_a_brand_new_branch_finished() {
        // Reported from real use: create a worktree, launch an agent, close its
        // terminal, and the row immediately claimed the branch had landed. A
        // fresh branch shares its base's tip and contributes nothing, so plain
        // ancestry says yes — and the batch close would then have offered to
        // delete the workspace that had just been set up.
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "brand-new");
        add_worktree(&repo_path, "brand-new", &wt, Some("main"))
            .await
            .unwrap();

        assert!(
            !branch_integrated(&repo_path, "brand-new").await,
            "a branch that has not moved off its base has not landed"
        );

        // One commit and it is genuinely unmerged — still not finished.
        std::fs::write(format!("{wt}/n.txt"), "work\n").unwrap();
        run_git(&wt, &["add", "-A"]).await;
        run_git(&wt, &["commit", "-m", "first commit"]).await;
        assert!(!branch_integrated(&repo_path, "brand-new").await);

        // Merged for real — now it is.
        run_git(
            &repo_path,
            &["merge", "--no-ff", "-m", "merge", "brand-new"],
        )
        .await;
        assert!(branch_integrated(&repo_path, "brand-new").await);
    }

    #[tokio::test]
    async fn branch_integrated_never_reports_the_base_itself() {
        // Guard against inviting the user to close the branch everything lands on.
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        assert!(!branch_integrated(&repo_path, "main").await);
    }

    #[tokio::test]
    async fn remove_worktree_reports_a_forced_delete_that_git_refused() {
        // The failure this covers is real and used to be invisible: the user ticks
        // "delete local branch (force)", git refuses the `-D`, every outcome flag
        // stays false, and because the frontend composes its message from those
        // flags the toast reads "Worktree removed" — as if the branch were gone.
        //
        // In the wild git refuses because the branch is still checked out
        // somewhere (a half-removed worktree whose directory a process still
        // holds, which is the common Windows case). Here we reproduce that
        // refusal deterministically by pointing the cleanup at the branch the
        // PRIMARY worktree has checked out; the git error is identical
        // ("cannot delete branch ... checked out at ...") and the contract under
        // test is the reporting, not the cause.
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "side");
        add_worktree(&repo_path, "side", &wt, Some("main"))
            .await
            .unwrap();

        let cleanup = BranchCleanup {
            delete_local: true,
            force_local: true,
            ..Default::default()
        };
        // `main` is checked out in the primary worktree, so `-D main` must fail.
        let outcome = remove_worktree(&repo_path, &wt, Some("main"), false, cleanup)
            .await
            .unwrap();

        assert!(!outcome.local_branch_deleted, "the branch is still there");
        assert!(
            !outcome.local_branch_unmerged,
            "we DID try; reporting 'unmerged' would be the wrong reason"
        );
        assert!(
            outcome.local_branch_error.is_some(),
            "a refused forced delete must say so instead of reading as success"
        );
        let branches = list_branches(&repo_path).await.unwrap();
        assert!(branches.iter().any(|b| b == "main"));
    }

    #[tokio::test]
    async fn remove_worktree_force_deletes_unmerged_local_branch() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let wt = sibling(&repo_path, "wip");
        add_worktree(&repo_path, "wip", &wt, Some("main"))
            .await
            .unwrap();
        std::fs::write(format!("{wt}/wip.txt"), "unmerged\n").unwrap();
        run_git(&wt, &["add", "-A"]).await;
        run_git(&wt, &["commit", "-m", "wip work"]).await;

        // Explicit force → the unmerged branch is deleted (`-D`).
        let cleanup = BranchCleanup {
            delete_local: true,
            force_local: true,
            ..Default::default()
        };
        let outcome = remove_worktree(&repo_path, &wt, Some("wip"), false, cleanup)
            .await
            .unwrap();
        assert!(outcome.local_branch_deleted, "forced delete removes it");
        assert!(!outcome.local_branch_unmerged);
        let branches = list_branches(&repo_path).await.unwrap();
        assert!(!branches.iter().any(|b| b == "wip"));
    }

    #[tokio::test]
    async fn add_worktree_from_existing_checks_out_local_branch() {
        let repo = tempfile::tempdir().unwrap();
        // Resolve to the real (long) path before deriving the worktree path: on a
        // Windows CI runner the temp dir is an 8.3 short path (`RUNNER~1`) that git
        // echoes back expanded (`runneradmin`) in `git worktree list`. Since
        // `find_worktree_entry` compares path spellings, the short-vs-long mismatch
        // made the lookup miss and the `.unwrap()` below panic. `canonicalize`
        // yields the long form (a `\\?\` verbatim prefix on Windows, stripped
        // here); it is effectively a no-op on the Linux runner.
        let canon = std::fs::canonicalize(repo.path()).unwrap();
        let repo_path = canon.to_string_lossy().replace('\\', "/");
        let repo_path = repo_path
            .strip_prefix("//?/")
            .unwrap_or(&repo_path)
            .to_string();
        init_repo(&repo_path).await;

        // A local branch that isn't checked out anywhere yet.
        run_git(&repo_path, &["branch", "existing"]).await;

        let wt = sibling(&repo_path, "existing");
        add_worktree_from_existing(&repo_path, "existing", &wt)
            .await
            .unwrap();

        // The worktree exists on that exact branch — no new branch was created.
        let entry = find_worktree_entry(&repo_path, &wt).await.unwrap();
        assert_eq!(entry.branch.as_deref(), Some("existing"));
        assert!(!entry.is_main);
    }

    #[test]
    fn norm_path_for_cmp_flattens_slashes_and_trailing() {
        assert_eq!(norm_path_for_cmp("a\\b\\c/"), norm_path_for_cmp("a/b/c"));
        assert_eq!(norm_path_for_cmp("/x/y/"), "/x/y");
    }

    #[test]
    fn image_mime_maps_known_extensions() {
        assert_eq!(image_mime("a/b/logo.png"), Some("image/png"));
        assert_eq!(image_mime("photo.JPG"), Some("image/jpeg"));
        assert_eq!(image_mime("icon.svg"), Some("image/svg+xml"));
        assert_eq!(image_mime("anim.webp"), Some("image/webp"));
        assert_eq!(image_mime("notes.txt"), None);
        assert_eq!(image_mime("no_extension"), None);
    }

    #[tokio::test]
    async fn image_diff_reports_old_and_new_for_working_change() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        // Commit an "image" file (arbitrary bytes — image_diff treats it opaquely).
        std::fs::write(format!("{repo_path}/logo.png"), [0u8, 1, 2, 3]).unwrap();
        run_git(&repo_path, &["add", "-A"]).await;
        run_git(&repo_path, &["commit", "-m", "add logo"]).await;
        // Modify the working tree only (unstaged).
        std::fs::write(format!("{repo_path}/logo.png"), [9u8, 9, 9, 9, 9]).unwrap();

        let diff = image_diff(&repo_path, "logo.png", false).await.unwrap();
        let old = diff.old.expect("committed/index version exists");
        let new = diff.new.expect("working-tree version exists");
        assert_eq!(old.mime, "image/png");
        assert_eq!(new.mime, "image/png");
        // Old = index bytes [0,1,2,3]; new = working-tree bytes [9,9,9,9,9].
        assert_eq!(old.base64, BASE64.encode([0u8, 1, 2, 3]));
        assert_eq!(new.base64, BASE64.encode([9u8, 9, 9, 9, 9]));
    }

    #[tokio::test]
    async fn image_diff_has_no_old_for_untracked_added_file() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        // A brand-new, never-committed image → no old side, new from disk.
        std::fs::write(format!("{repo_path}/new.png"), [7u8, 7, 7]).unwrap();

        let diff = image_diff(&repo_path, "new.png", false).await.unwrap();
        assert!(diff.old.is_none(), "added file has no baseline");
        assert_eq!(diff.new.unwrap().base64, BASE64.encode([7u8, 7, 7]));
    }

    // --- Staging / discard / apply_patch / commit (mutation characterization) --
    //
    // These drive the real git CLI against a throwaway repo to pin what the
    // destructive git surface does today — staging, discard, hunk apply and
    // commit — so a regression in an argument mapping (e.g. apply_patch's
    // cached/reverse pair) fails loudly instead of silently staging or
    // discarding the wrong thing. They complement the parser tests above.

    /// Like [`run_git`] but returns git's stdout, for asserting on `log`/`diff`.
    async fn run_git_stdout(dir: &str, args: &[&str]) -> String {
        git(dir, args)
            .await
            .unwrap_or_else(|e| panic!("git {args:?} in {dir} failed: {e:?}"))
    }

    /// The `(index, worktree)` porcelain code pair for `path`, or `None` when the
    /// file is clean (absent from `status_files`, the function the UI consumes).
    async fn status_of(repo: &str, path: &str) -> Option<(String, String)> {
        status_files(repo)
            .await
            .unwrap()
            .into_iter()
            .find(|c| c.path == path)
            .map(|c| (c.index, c.worktree))
    }

    #[tokio::test]
    async fn stage_and_unstage_file_roundtrip() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        std::fs::write(format!("{repo_path}/README.md"), "base\nmore\n").unwrap();
        // Unstaged modification: worktree "M", index clear.
        assert_eq!(
            status_of(&repo_path, "README.md").await,
            Some((" ".into(), "M".into()))
        );

        stage_file(&repo_path, "README.md").await.unwrap();
        assert_eq!(
            status_of(&repo_path, "README.md").await,
            Some(("M".into(), " ".into())),
            "staged: index M, worktree clear"
        );

        unstage_file(&repo_path, "README.md").await.unwrap();
        assert_eq!(
            status_of(&repo_path, "README.md").await,
            Some((" ".into(), "M".into())),
            "unstaged again"
        );
    }

    #[tokio::test]
    async fn stage_all_and_unstage_all() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        std::fs::write(format!("{repo_path}/README.md"), "base\nmore\n").unwrap();
        std::fs::write(format!("{repo_path}/new.txt"), "fresh\n").unwrap();
        assert_eq!(
            status_of(&repo_path, "README.md").await,
            Some((" ".into(), "M".into()))
        );
        assert_eq!(
            status_of(&repo_path, "new.txt").await,
            Some(("?".into(), "?".into())),
            "untracked before staging"
        );

        stage_all(&repo_path).await.unwrap();
        assert_eq!(
            status_of(&repo_path, "README.md").await,
            Some(("M".into(), " ".into()))
        );
        assert_eq!(
            status_of(&repo_path, "new.txt").await,
            Some(("A".into(), " ".into())),
            "new file staged as added"
        );

        unstage_all(&repo_path).await.unwrap();
        assert_eq!(
            status_of(&repo_path, "README.md").await,
            Some((" ".into(), "M".into()))
        );
        assert_eq!(
            status_of(&repo_path, "new.txt").await,
            Some(("?".into(), "?".into())),
            "back to untracked"
        );
    }

    #[tokio::test]
    async fn discard_tracked_file_restores_head() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        std::fs::write(format!("{repo_path}/README.md"), "base\nedited\n").unwrap();
        stage_file(&repo_path, "README.md").await.unwrap();

        discard_file(&repo_path, "README.md", false).await.unwrap();

        assert_eq!(
            std::fs::read_to_string(format!("{repo_path}/README.md")).unwrap(),
            "base\n",
            "file content restored to HEAD"
        );
        assert_eq!(
            status_of(&repo_path, "README.md").await,
            None,
            "clean after discard"
        );
    }

    #[tokio::test]
    async fn discard_untracked_file_deletes_it() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        let junk = format!("{repo_path}/junk.txt");
        std::fs::write(&junk, "temporary\n").unwrap();
        assert!(std::path::Path::new(&junk).exists());

        discard_file(&repo_path, "junk.txt", true).await.unwrap();

        assert!(
            !std::path::Path::new(&junk).exists(),
            "untracked file removed by git clean"
        );
    }

    /// Commit a tracked multi-line `file.txt` so a hunk apply has real context.
    async fn commit_multiline_file(repo_path: &str) {
        std::fs::write(format!("{repo_path}/file.txt"), "one\ntwo\nthree\nfour\n").unwrap();
        run_git(repo_path, &["add", "-A"]).await;
        run_git(repo_path, &["commit", "-m", "add file"]).await;
    }

    #[tokio::test]
    async fn apply_patch_stage_hunk() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        commit_multiline_file(&repo_path).await;

        // Unstaged edit; capture the worktree diff and stage it via apply.
        std::fs::write(format!("{repo_path}/file.txt"), "one\nTWO\nthree\nfour\n").unwrap();
        let patch = run_git_stdout(&repo_path, &["diff", "--", "file.txt"]).await;

        apply_patch(&repo_path, &patch, true, false).await.unwrap();

        // cached=true, reverse=false stages the change without touching the disk
        // file: the index now carries the edit (M), the worktree is unchanged.
        assert_eq!(
            status_of(&repo_path, "file.txt").await.unwrap().0,
            "M",
            "staged"
        );
        assert_eq!(
            std::fs::read_to_string(format!("{repo_path}/file.txt")).unwrap(),
            "one\nTWO\nthree\nfour\n",
            "worktree file untouched"
        );
    }

    #[tokio::test]
    async fn apply_patch_unstage_hunk() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        commit_multiline_file(&repo_path).await;

        std::fs::write(format!("{repo_path}/file.txt"), "one\nTWO\nthree\nfour\n").unwrap();
        stage_file(&repo_path, "file.txt").await.unwrap();
        let staged = run_git_stdout(&repo_path, &["diff", "--cached", "--", "file.txt"]).await;

        apply_patch(&repo_path, &staged, true, true).await.unwrap();

        // cached=true, reverse=true removes the change from the index only: the
        // index returns to HEAD (clean) while the worktree stays modified.
        assert_eq!(
            status_of(&repo_path, "file.txt").await,
            Some((" ".into(), "M".into())),
            "index clean, worktree still modified"
        );
        assert_eq!(
            std::fs::read_to_string(format!("{repo_path}/file.txt")).unwrap(),
            "one\nTWO\nthree\nfour\n"
        );
    }

    #[tokio::test]
    async fn apply_patch_discard_hunk() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;
        commit_multiline_file(&repo_path).await;

        std::fs::write(format!("{repo_path}/file.txt"), "one\nTWO\nthree\nfour\n").unwrap();
        let patch = run_git_stdout(&repo_path, &["diff", "--", "file.txt"]).await;

        apply_patch(&repo_path, &patch, false, true).await.unwrap();

        // cached=false, reverse=true reverses the change in the worktree itself
        // (destructive discard): the file returns to HEAD and status is clean.
        assert_eq!(
            status_of(&repo_path, "file.txt").await,
            None,
            "clean after discard"
        );
        assert_eq!(
            std::fs::read_to_string(format!("{repo_path}/file.txt")).unwrap(),
            "one\ntwo\nthree\nfour\n",
            "worktree reverted to HEAD"
        );
    }

    #[tokio::test]
    async fn apply_patch_invalid_patch_errors() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        match apply_patch(&repo_path, "not a patch\n", false, false).await {
            Err(Error::Git(msg)) => {
                assert!(!msg.trim().is_empty(), "git's stderr is surfaced");
            }
            other => panic!("expected Err(Git), got {other:?}"),
        }
    }

    #[tokio::test]
    async fn commit_creates_commit_with_message() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        std::fs::write(format!("{repo_path}/README.md"), "base\nchange\n").unwrap();
        stage_file(&repo_path, "README.md").await.unwrap();

        commit(&repo_path, "characterize commit", false, false)
            .await
            .unwrap();

        assert_eq!(
            run_git_stdout(&repo_path, &["log", "-1", "--format=%s"])
                .await
                .trim(),
            "characterize commit"
        );
        assert!(
            status_files(&repo_path).await.unwrap().is_empty(),
            "working tree clean after commit"
        );
    }

    #[tokio::test]
    async fn commit_amend_rewrites_head() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        std::fs::write(format!("{repo_path}/README.md"), "base\nfirst\n").unwrap();
        stage_file(&repo_path, "README.md").await.unwrap();
        commit(&repo_path, "first", false, false).await.unwrap();
        let count_before = run_git_stdout(&repo_path, &["rev-list", "--count", "HEAD"]).await;

        std::fs::write(format!("{repo_path}/README.md"), "base\nsecond\n").unwrap();
        stage_file(&repo_path, "README.md").await.unwrap();
        commit(&repo_path, "reworded", true, false).await.unwrap();

        assert_eq!(
            count_before.trim(),
            run_git_stdout(&repo_path, &["rev-list", "--count", "HEAD"])
                .await
                .trim(),
            "amend rewrites HEAD, does not add a commit"
        );
        assert_eq!(
            run_git_stdout(&repo_path, &["log", "-1", "--format=%s"])
                .await
                .trim(),
            "reworded"
        );
    }

    #[tokio::test]
    async fn commit_sign_off_appends_trailer() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        std::fs::write(format!("{repo_path}/README.md"), "base\nsigned\n").unwrap();
        stage_file(&repo_path, "README.md").await.unwrap();
        commit(&repo_path, "with trailer", false, true)
            .await
            .unwrap();

        let body = run_git_stdout(&repo_path, &["log", "-1", "--format=%B"]).await;
        assert!(
            body.contains("Signed-off-by: Uxnan Test"),
            "sign-off trailer present in body: {body:?}"
        );
    }

    #[tokio::test]
    async fn commit_nothing_staged_errors() {
        let repo = tempfile::tempdir().unwrap();
        let repo_path = crate::worktreeloc::canonical_temp(repo.path());
        init_repo(&repo_path).await;

        // Nothing staged (and no amend) → git commit fails, surfaced as an error.
        assert!(
            commit(&repo_path, "nothing here", false, false)
                .await
                .is_err(),
            "commit with an empty index errors"
        );
    }

    #[test]
    fn ignored_flags_matches_gitignore_for_files_and_dirs() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        git2::Repository::init(dir).unwrap();
        std::fs::write(dir.join(".gitignore"), "ignored.txt\nbuild/\n").unwrap();
        std::fs::write(dir.join("ignored.txt"), "x").unwrap();
        std::fs::write(dir.join("kept.txt"), "x").unwrap();
        std::fs::create_dir(dir.join("build")).unwrap();

        // Forward-slash absolute paths, exactly as `list_dir` hands them over.
        let paths: Vec<String> = ["ignored.txt", "kept.txt", "build", ".gitignore"]
            .iter()
            .map(|n| dir.join(n).to_string_lossy().replace('\\', "/"))
            .collect();
        let flags = ignored_flags(&dir.to_string_lossy(), &paths);
        // ignored.txt + build/ matched; kept.txt + .gitignore are not ignored.
        assert_eq!(flags, vec![true, false, true, false]);
    }

    #[test]
    fn ignored_flags_all_false_outside_a_repo() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp
            .path()
            .join("a.txt")
            .to_string_lossy()
            .replace('\\', "/");
        // No repo at/above the temp dir → every entry un-flagged, no panic.
        assert_eq!(
            ignored_flags(&tmp.path().to_string_lossy(), &[p]),
            vec![false]
        );
    }
}
