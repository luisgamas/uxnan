//! Source providers — the one layer between Uxnan and the services that host
//! a repository's change requests, work items and pipelines (GitHub, GitLab).
//!
//! # Shape
//! - [`model`] is the neutral vocabulary every adapter answers in.
//! - [`remote`] turns a git remote into a [`RemoteRepository`] (host, full
//!   namespace, name).
//! - [`github`] and [`gitlab`] are the adapters. Each one shells out to its
//!   provider's own CLI (`gh`, `glab`) through [`cli`], which owns the
//!   credentials — Uxnan never reads, passes or stores a token.
//! - This module resolves which provider a worktree's `origin` belongs to and
//!   dispatches the neutral operations to it. Commands call only these
//!   functions; nothing above this layer names a provider to decide behavior.
//!
//! # Which provider
//! `github.com` is GitHub and `gitlab.com` is GitLab. Any other host counts as
//! a provider only when that provider's CLI is signed in to it (a GitHub
//! Enterprise or self-hosted GitLab instance): a hostname is never guessed
//! from its spelling. A host no CLI claims is an *unknown provider* — the
//! context still names its host so the UI can say so.
//!
//! # Capabilities
//! Each adapter declares what it supports ([`ProviderCapabilities`]); an
//! operation a provider does not support fails here with a clear message and
//! is never offered by the UI.

pub mod cli;
pub mod github;
pub mod gitlab;
pub mod model;
pub mod remote;

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub use model::*;

use crate::error::AppError;

/// Review threads handed to an agent at most (and read from a provider).
pub const THREAD_LIMIT: usize = 20;

/// How long a worktree's resolved provider is reused. A remote changing under
/// a worktree is rare; resolving it on every call would add a `git` spawn to
/// every provider read.
const RESOLVE_TTL: Duration = Duration::from_secs(60);

/// How long a CLI's signed-in host inventory is reused (refreshed sooner by
/// [`status`], which reads it anyway).
const INVENTORY_TTL: Duration = Duration::from_secs(300);

/// A worktree's `origin`, resolved: its repository and, when one claims it,
/// its provider.
#[derive(Debug, Clone)]
pub struct ResolvedRepo {
    pub provider: Option<SourceProviderId>,
    pub repository: RemoteRepository,
    /// The `origin` URL as configured, for building a fork's URL in the same
    /// scheme.
    pub origin_url: String,
}

type ResolveCache = HashMap<String, (Instant, Option<ResolvedRepo>)>;
static RESOLVED: Mutex<Option<ResolveCache>> = Mutex::new(None);

/// One CLI's signed-in hosts: `(host a remote may name, the instance host)`.
type Inventory = Vec<(String, String)>;
static INVENTORIES: Mutex<Option<HashMap<SourceProviderId, (Instant, Inventory)>>> =
    Mutex::new(None);

/// Which provider owns `host`, given the signed-in host inventories. The two
/// public hosts are known without asking; anything else must be claimed by a
/// signed-in CLI. Returns the provider and the instance host (an SSH host of a
/// self-hosted GitLab maps to its web host). Pure.
pub fn provider_for_host(
    host: &str,
    github_hosts: &[(String, String)],
    gitlab_hosts: &[(String, String)],
) -> Option<(SourceProviderId, String)> {
    let host = host.to_ascii_lowercase();
    match host.as_str() {
        "github.com" => return Some((SourceProviderId::Github, host)),
        "gitlab.com" => return Some((SourceProviderId::Gitlab, host)),
        _ => {}
    }
    let claim = |inv: &[(String, String)]| {
        inv.iter()
            .find(|(alias, _)| alias.eq_ignore_ascii_case(&host))
            .map(|(_, instance)| instance.clone())
    };
    if let Some(instance) = claim(github_hosts) {
        return Some((SourceProviderId::Github, instance));
    }
    claim(gitlab_hosts).map(|instance| (SourceProviderId::Gitlab, instance))
}

/// A provider CLI's signed-in hosts, cached for [`INVENTORY_TTL`].
async fn inventory(provider: SourceProviderId) -> Inventory {
    if let Some((at, inv)) = INVENTORIES
        .lock()
        .ok()
        .and_then(|g| g.as_ref().and_then(|m| m.get(&provider).cloned()))
    {
        if at.elapsed() < INVENTORY_TTL {
            return inv;
        }
    }
    let inv = match provider {
        SourceProviderId::Github => {
            if github::gh_installed() {
                github::status()
                    .await
                    .hosts
                    .into_iter()
                    .map(|h| (h.clone(), h))
                    .collect()
            } else {
                Vec::new()
            }
        }
        SourceProviderId::Gitlab => gitlab::host_inventory().await,
    };
    remember_inventory(provider, inv.clone());
    inv
}

fn remember_inventory(provider: SourceProviderId, inv: Inventory) {
    if let Ok(mut guard) = INVENTORIES.lock() {
        guard
            .get_or_insert_with(HashMap::new)
            .insert(provider, (Instant::now(), inv));
    }
    // A sign-in can change which provider owns a host: re-resolve.
    if let Ok(mut guard) = RESOLVED.lock() {
        *guard = None;
    }
}

/// Resolve a worktree's `origin` into its repository and provider. `None`
/// when there is no `origin` or its URL is not a network remote. Cached for
/// [`RESOLVE_TTL`] per path.
pub async fn resolve(worktree_path: &str) -> Option<ResolvedRepo> {
    if let Some((at, hit)) = RESOLVED
        .lock()
        .ok()
        .and_then(|g| g.as_ref().and_then(|m| m.get(worktree_path).cloned()))
    {
        if at.elapsed() < RESOLVE_TTL {
            return hit;
        }
    }
    let resolved = resolve_uncached(worktree_path).await;
    if let Ok(mut guard) = RESOLVED.lock() {
        guard.get_or_insert_with(HashMap::new).insert(
            worktree_path.to_string(),
            (Instant::now(), resolved.clone()),
        );
    }
    resolved
}

async fn resolve_uncached(worktree_path: &str) -> Option<ResolvedRepo> {
    let origin_url = crate::git::remote_url(worktree_path, "origin").await.ok()?;
    let ssh_config = remote::read_ssh_config();
    let mut repository = remote::repository_from_url(&origin_url, ssh_config.as_deref())?;
    // The public hosts need no probe; only an unknown host asks the CLIs.
    let known = matches!(repository.host.as_str(), "github.com" | "gitlab.com");
    let (github_hosts, gitlab_hosts) = if known {
        (Vec::new(), Vec::new())
    } else {
        (
            inventory(SourceProviderId::Github).await,
            inventory(SourceProviderId::Gitlab).await,
        )
    };
    let provider = match provider_for_host(&repository.host, &github_hosts, &gitlab_hosts) {
        Some((provider, instance)) => {
            if instance != repository.host {
                repository = remote::identity(&instance, &repository.full_path);
            }
            Some(provider)
        }
        None => None,
    };
    Some(ResolvedRepo {
        provider,
        repository,
        origin_url,
    })
}

/// Resolve a worktree that must belong to a known provider.
async fn require(worktree_path: &str) -> Result<(SourceProviderId, ResolvedRepo), AppError> {
    let resolved = resolve(worktree_path).await.ok_or_else(|| {
        AppError::Source("this worktree has no origin remote on a known provider".into())
    })?;
    match resolved.provider {
        Some(provider) => Ok((provider, resolved)),
        None => Err(AppError::Source(format!(
            "{} is not a host any signed-in provider CLI knows",
            resolved.repository.host
        ))),
    }
}

/// What `provider` supports.
pub fn capabilities(provider: SourceProviderId) -> ProviderCapabilities {
    match provider {
        SourceProviderId::Github => github::capabilities(),
        SourceProviderId::Gitlab => gitlab::capabilities(),
    }
}

/// Fail with a clear message when `provider` does not support an operation.
fn ensure(provider: SourceProviderId, supported: bool, what: &str) -> Result<(), AppError> {
    if supported {
        Ok(())
    } else {
        Err(AppError::Source(format!(
            "{} does not support {what} here",
            provider.name()
        )))
    }
}

/// The clone URL of `path` on `host`, in the same scheme as `origin_url`
/// (SSH when origin is SSH, so the user's key keeps working; HTTPS
/// otherwise). Pure.
pub fn fork_clone_url(origin_url: &str, host: &str, path: &str) -> String {
    let origin = origin_url.trim();
    let is_https = origin.starts_with("https://") || origin.starts_with("http://");
    if is_https {
        return format!("https://{host}/{path}.git");
    }
    let user = if let Some(rest) = origin.strip_prefix("ssh://") {
        rest.split_once('@').map(|(u, _)| u.to_string())
    } else {
        origin
            .split_once(':')
            .and_then(|(before, _)| before.split_once('@').map(|(u, _)| u.to_string()))
    };
    let user = user.unwrap_or_else(|| "git".to_string());
    format!("{user}@{host}:{path}.git")
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

/// A provider's sanitized sign-in status. Refreshes that provider's host
/// inventory as a side effect, so signing in shows up at once.
pub async fn status(provider: SourceProviderId) -> ProviderStatus {
    let status = match provider {
        SourceProviderId::Github => github::status().await,
        SourceProviderId::Gitlab => gitlab::status().await,
    };
    let inv = match provider {
        SourceProviderId::Github => status
            .hosts
            .iter()
            .map(|h| (h.clone(), h.clone()))
            .collect(),
        SourceProviderId::Gitlab => gitlab::host_inventory().await,
    };
    remember_inventory(provider, inv);
    status
}

/// The provider's API quota.
pub async fn rate_limit(provider: SourceProviderId) -> Result<RateLimit, AppError> {
    ensure(provider, capabilities(provider).rate_limit, "an API quota")?;
    github::rate_limit().await
}

/// Unread notifications.
pub async fn notifications_count(provider: SourceProviderId) -> Result<u64, AppError> {
    ensure(
        provider,
        capabilities(provider).notifications,
        "notifications",
    )?;
    github::notifications_count().await
}

/// Clone `reference` (`namespace/name` or a URL) into `dest`.
pub async fn clone(
    provider: SourceProviderId,
    reference: &str,
    dest: &str,
) -> Result<String, AppError> {
    ensure(provider, capabilities(provider).clone, "cloning")?;
    match provider {
        SourceProviderId::Github => github::clone(reference, dest).await,
        SourceProviderId::Gitlab => gitlab::clone(reference, dest).await,
    }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/// The worktree's source context: provider, repository, branch and the change
/// request for that branch. `None` only when `origin` is missing or not a
/// network remote — an unknown host still answers, with `provider: None`.
pub async fn context(worktree_path: &str) -> Option<SourceContext> {
    let resolved = resolve(worktree_path).await?;
    let branch = crate::git::current_branch(worktree_path)
        .await
        .ok()
        .filter(|b| !b.is_empty() && b != "HEAD");
    let change_request = match resolved.provider {
        Some(SourceProviderId::Github) => github::change_for_current(worktree_path).await,
        Some(SourceProviderId::Gitlab) => match branch.as_deref() {
            Some(b) => gitlab::change_for_branch(&resolved.repository, b).await,
            None => None,
        },
        None => None,
    };
    Some(SourceContext {
        capabilities: resolved.provider.map(capabilities),
        provider: resolved.provider,
        repository: resolved.repository,
        branch,
        change_request,
    })
}

/// Whether a number names a change request or a work item. On GitHub they
/// share one number space and the provider is asked; on GitLab `#n` is always
/// an issue (merge requests are `!n`).
pub async fn item_kind(worktree_path: &str, number: &str) -> Result<ItemKind, AppError> {
    let (provider, r) = require(worktree_path).await?;
    match provider {
        SourceProviderId::Github => github::item_kind(worktree_path, &r.repository, number).await,
        SourceProviderId::Gitlab => {
            cli::validate_number(number)?;
            Ok(ItemKind::WorkItem)
        }
    }
}

/// The branch pickers' data: local and `origin` branches from git
/// (offline-safe), the default branch from the provider when it answers.
pub async fn branches(worktree_path: &str) -> Result<BranchCandidates, AppError> {
    let local = crate::git::list_branches(worktree_path).await?;
    let remote = crate::git::list_remote_branches(worktree_path).await?;
    let current = crate::git::current_branch(worktree_path)
        .await
        .ok()
        .filter(|b| !b.is_empty() && b != "HEAD");
    let provider_default = match resolve(worktree_path).await {
        Some(ResolvedRepo {
            provider: Some(SourceProviderId::Github),
            ..
        }) => github::default_branch(worktree_path).await,
        Some(ResolvedRepo {
            provider: Some(SourceProviderId::Gitlab),
            repository,
            ..
        }) => gitlab::default_branch(&repository).await,
        _ => None,
    };
    let default_base = match provider_default {
        Some(name) => name,
        None => {
            let base = crate::git::default_base(worktree_path).await;
            base.strip_prefix("origin/").unwrap_or(&base).to_string()
        }
    };
    Ok(BranchCandidates {
        local,
        remote,
        default_base,
        current,
    })
}

// ---------------------------------------------------------------------------
// Change requests
// ---------------------------------------------------------------------------

/// List change requests. `state` is `open|closed|merged|all`.
pub async fn change_list(
    worktree_path: &str,
    state: &str,
    search: Option<&str>,
    limit: u32,
) -> Result<Vec<ChangeRequestListItem>, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).change_requests,
        "change requests",
    )?;
    match provider {
        SourceProviderId::Github => github::pr_list(worktree_path, state, search, limit).await,
        SourceProviderId::Gitlab => gitlab::mr_list(&r.repository, state, search, limit).await,
    }
}

/// Full detail for one change request.
pub async fn change_view(
    worktree_path: &str,
    number: &str,
) -> Result<ChangeRequestDetail, AppError> {
    let (provider, r) = require(worktree_path).await?;
    match provider {
        SourceProviderId::Github => github::pr_view(worktree_path, number).await,
        SourceProviderId::Gitlab => gitlab::mr_view(&r.repository, number).await,
    }
}

/// The unified diff of a change request.
pub async fn change_diff(worktree_path: &str, number: &str) -> Result<String, AppError> {
    let (provider, r) = require(worktree_path).await?;
    match provider {
        SourceProviderId::Github => github::pr_diff(worktree_path, number).await,
        SourceProviderId::Gitlab => gitlab::mr_diff(&r.repository, number).await,
    }
}

/// The timeline of a change request or work item.
pub async fn timeline(
    worktree_path: &str,
    kind: ItemKind,
    number: &str,
) -> Result<Vec<TimelineEvent>, AppError> {
    let (provider, r) = require(worktree_path).await?;
    match provider {
        // A PR is an issue in GitHub's REST API: one endpoint serves both.
        SourceProviderId::Github => github::pr_timeline(worktree_path, number).await,
        SourceProviderId::Gitlab => gitlab::timeline(&r.repository, kind, number).await,
    }
}

/// Unresolved review threads of a change request, capped at
/// [`THREAD_LIMIT`].
pub async fn review_threads(
    worktree_path: &str,
    number: &str,
) -> Result<Vec<ReviewThread>, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).review_threads,
        "review threads",
    )?;
    match provider {
        SourceProviderId::Github => {
            github::review_threads(worktree_path, &r.repository, number).await
        }
        SourceProviderId::Gitlab => gitlab::review_threads(&r.repository, number).await,
    }
}

/// Create a change request; returns its URL.
pub async fn change_create(
    worktree_path: &str,
    opts: ChangeRequestCreateOptions,
) -> Result<String, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).change_write,
        "creating change requests",
    )?;
    match provider {
        SourceProviderId::Github => github::pr_create(worktree_path, opts).await,
        SourceProviderId::Gitlab => {
            let head = match opts
                .head
                .as_deref()
                .map(str::trim)
                .filter(|h| !h.is_empty())
            {
                Some(h) => h.to_string(),
                None => crate::git::current_branch(worktree_path)
                    .await
                    .map_err(AppError::from)?,
            };
            gitlab::mr_create(&r.repository, &head, opts).await
        }
    }
}

/// Comment on a change request's conversation.
pub async fn change_comment(worktree_path: &str, number: &str, body: &str) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).change_write, "comments")?;
    match provider {
        SourceProviderId::Github => github::pr_comment(worktree_path, number, body).await,
        SourceProviderId::Gitlab => gitlab::mr_comment(&r.repository, number, body).await,
    }
}

/// Submit a review verdict (`approve | request-changes | comment`).
pub async fn change_review(
    worktree_path: &str,
    number: &str,
    verb: &str,
    body: Option<&str>,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    let caps = capabilities(provider);
    ensure(
        provider,
        caps.review_verdicts.iter().any(|v| v == verb),
        &format!("the \"{verb}\" review"),
    )?;
    match provider {
        SourceProviderId::Github => github::pr_review(worktree_path, number, verb, body).await,
        SourceProviderId::Gitlab => gitlab::mr_review(&r.repository, number, verb, body).await,
    }
}

/// Close a change request without merging, or reopen it.
pub async fn change_set_open(
    worktree_path: &str,
    number: &str,
    open: bool,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).change_write,
        "closing change requests",
    )?;
    match (provider, open) {
        (SourceProviderId::Github, false) => github::pr_close(worktree_path, number).await,
        (SourceProviderId::Github, true) => github::pr_reopen(worktree_path, number).await,
        (SourceProviderId::Gitlab, open) => gitlab::mr_set_open(&r.repository, number, open).await,
    }
}

/// Edit a change request's title and/or body.
pub async fn change_edit(
    worktree_path: &str,
    number: &str,
    title: Option<&str>,
    body: Option<&str>,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).change_write,
        "editing change requests",
    )?;
    match provider {
        SourceProviderId::Github => github::pr_edit(worktree_path, number, title, body).await,
        SourceProviderId::Gitlab => gitlab::mr_edit(&r.repository, number, title, body).await,
    }
}

/// Bring a change request's branch up to date with its base.
pub async fn change_update_branch(
    worktree_path: &str,
    number: &str,
    rebase: bool,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    let how = if rebase { "rebase" } else { "merge" };
    ensure(
        provider,
        capabilities(provider)
            .update_branch
            .iter()
            .any(|m| m == how),
        &format!("updating a branch by {how}"),
    )?;
    match provider {
        SourceProviderId::Github => github::pr_update_branch(worktree_path, number, rebase).await,
        SourceProviderId::Gitlab => gitlab::mr_rebase(&r.repository, number).await,
    }
}

/// Mark a change request ready for review, or (with `undo`) draft.
pub async fn change_ready(worktree_path: &str, number: &str, undo: bool) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).draft, "drafts")?;
    match provider {
        SourceProviderId::Github => github::pr_ready(worktree_path, number, undo).await,
        SourceProviderId::Gitlab => gitlab::mr_ready(&r.repository, number, undo).await,
    }
}

/// Turn off an armed auto-merge.
pub async fn change_disable_auto_merge(worktree_path: &str, number: &str) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).auto_merge, "auto-merge")?;
    match provider {
        SourceProviderId::Github => github::pr_disable_auto_merge(worktree_path, number).await,
        SourceProviderId::Gitlab => gitlab::mr_disable_auto_merge(&r.repository, number).await,
    }
}

/// Request reviews from people.
pub async fn change_add_reviewers(
    worktree_path: &str,
    number: &str,
    logins: &[String],
) -> Result<(), AppError> {
    let (provider, _) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).reviewers,
        "requesting reviewers",
    )?;
    github::pr_add_reviewers(worktree_path, number, logins).await
}

/// The merge policy for `base` plus the change's live state.
pub async fn merge_info(
    worktree_path: &str,
    number: &str,
    base: &str,
) -> Result<MergeInfo, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).merge, "merging")?;
    match provider {
        SourceProviderId::Github => github::merge_info(worktree_path, number, base).await,
        SourceProviderId::Gitlab => gitlab::merge_info(&r.repository, number).await,
    }
}

/// Merge a change request (or arm auto-merge). Risky options are refused when
/// the provider does not support them.
pub async fn change_merge(
    worktree_path: &str,
    number: &str,
    opts: MergeOptions,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    let caps = capabilities(provider);
    ensure(provider, caps.merge, "merging")?;
    if opts.auto {
        ensure(provider, caps.auto_merge, "auto-merge")?;
    }
    if opts.admin {
        ensure(provider, caps.admin_bypass, "an administrator merge")?;
    }
    match provider {
        SourceProviderId::Github => github::pr_merge(worktree_path, number, opts).await,
        SourceProviderId::Gitlab => gitlab::mr_merge(&r.repository, number, opts).await,
    }
}

/// Where a change request's head lives, for checking it out with an upstream.
pub async fn checkout_source(
    repo_path: &str,
    number: &str,
) -> Result<(CheckoutSource, String), AppError> {
    let (provider, r) = require(repo_path).await?;
    let source = match provider {
        SourceProviderId::Github => {
            github::checkout_source(repo_path, &r.repository, &r.origin_url, number).await?
        }
        SourceProviderId::Gitlab => {
            gitlab::checkout_source(&r.repository, &r.origin_url, number).await?
        }
    };
    // The provider's own read-only ref for the change's head, fetched from
    // origin when the head repository cannot be reached.
    let number = cli::validate_number(number)?;
    let fallback = match provider {
        SourceProviderId::Github => format!("pull/{number}/head"),
        SourceProviderId::Gitlab => format!("merge-requests/{number}/head"),
    };
    Ok((source, fallback))
}

// ---------------------------------------------------------------------------
// Work items
// ---------------------------------------------------------------------------

/// List work items (issues). `state` is `open|closed|all`.
pub async fn work_item_list(
    worktree_path: &str,
    state: &str,
    search: Option<&str>,
    limit: u32,
) -> Result<Vec<WorkItemListItem>, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).work_items, "issues")?;
    match provider {
        SourceProviderId::Github => github::issue_list(worktree_path, state, search, limit).await,
        SourceProviderId::Gitlab => gitlab::issue_list(&r.repository, state, search, limit).await,
    }
}

/// Full detail for one work item.
pub async fn work_item_view(worktree_path: &str, number: &str) -> Result<WorkItemDetail, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).work_items, "issues")?;
    match provider {
        SourceProviderId::Github => github::issue_view(worktree_path, number).await,
        SourceProviderId::Gitlab => gitlab::issue_view(&r.repository, number).await,
    }
}

/// Comment on a work item.
pub async fn work_item_comment(
    worktree_path: &str,
    number: &str,
    body: &str,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).work_item_write,
        "commenting on issues",
    )?;
    match provider {
        SourceProviderId::Github => github::issue_comment(worktree_path, number, body).await,
        SourceProviderId::Gitlab => gitlab::issue_comment(&r.repository, number, body).await,
    }
}

/// Close or reopen a work item.
pub async fn work_item_set_open(
    worktree_path: &str,
    number: &str,
    open: bool,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).work_item_write,
        "closing issues",
    )?;
    match (provider, open) {
        (SourceProviderId::Github, false) => github::issue_close(worktree_path, number).await,
        (SourceProviderId::Github, true) => github::issue_reopen(worktree_path, number).await,
        (SourceProviderId::Gitlab, open) => {
            gitlab::issue_set_open(&r.repository, number, open).await
        }
    }
}

/// Edit a work item's title and/or body.
pub async fn work_item_edit(
    worktree_path: &str,
    number: &str,
    title: Option<&str>,
    body: Option<&str>,
) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).work_item_write,
        "editing issues",
    )?;
    match provider {
        SourceProviderId::Github => github::issue_edit(worktree_path, number, title, body).await,
        SourceProviderId::Gitlab => gitlab::issue_edit(&r.repository, number, title, body).await,
    }
}

/// File a work item; returns its URL.
pub async fn work_item_create(
    worktree_path: &str,
    title: &str,
    body: &str,
    labels: &[String],
    assignees: &[String],
) -> Result<String, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).work_item_write,
        "filing issues",
    )?;
    match provider {
        SourceProviderId::Github => {
            github::issue_create(worktree_path, title, body, labels, assignees).await
        }
        SourceProviderId::Gitlab => {
            gitlab::issue_create(&r.repository, title, body, labels, assignees).await
        }
    }
}

/// Ask the provider to create and link `branch` for work item `number`. Only
/// for providers with [`ProviderCapabilities::linked_branches`]; the others
/// start work on a local branch.
pub async fn work_item_link_branch(
    repo_path: &str,
    number: &str,
    branch: &str,
) -> Result<(), AppError> {
    let (provider, _) = require(repo_path).await?;
    ensure(
        provider,
        capabilities(provider).linked_branches,
        "linked branches",
    )?;
    github::issue_develop(repo_path, number, branch).await
}

/// The repository's labels.
pub async fn labels(worktree_path: &str) -> Result<Vec<Label>, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).labels, "labels")?;
    match provider {
        SourceProviderId::Github => github::labels(worktree_path).await,
        SourceProviderId::Gitlab => gitlab::labels(&r.repository).await,
    }
}

/// People who can be assigned.
pub async fn assignees(worktree_path: &str) -> Result<Vec<String>, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).assignees, "assignees")?;
    match provider {
        SourceProviderId::Github => github::assignees(worktree_path).await,
        SourceProviderId::Gitlab => gitlab::assignees(&r.repository).await,
    }
}

// ---------------------------------------------------------------------------
// Pipelines
// ---------------------------------------------------------------------------

/// Recent pipeline runs, optionally for one branch.
pub async fn pipeline_list(
    worktree_path: &str,
    branch: Option<&str>,
    limit: u32,
) -> Result<Vec<PipelineRun>, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).pipelines, "pipelines")?;
    match provider {
        SourceProviderId::Github => github::run_list(worktree_path, branch, limit).await,
        SourceProviderId::Gitlab => gitlab::pipeline_list(&r.repository, branch, limit).await,
    }
}

/// A run's log (`failed` = the failed jobs only).
pub async fn pipeline_log(worktree_path: &str, id: &str, failed: bool) -> Result<String, AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(provider, capabilities(provider).pipelines, "pipelines")?;
    match provider {
        SourceProviderId::Github => github::run_log(worktree_path, id, failed).await,
        SourceProviderId::Gitlab => gitlab::pipeline_log(&r.repository, id, failed).await,
    }
}

/// Re-run a run (`failed` = only its failed jobs).
pub async fn pipeline_rerun(worktree_path: &str, id: &str, failed: bool) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    let caps = capabilities(provider);
    if failed {
        ensure(
            provider,
            caps.pipeline_rerun_failed,
            "re-running failed jobs",
        )?;
    } else {
        ensure(provider, caps.pipeline_rerun, "re-running a whole pipeline")?;
    }
    match provider {
        SourceProviderId::Github => github::run_rerun(worktree_path, id, failed).await,
        SourceProviderId::Gitlab => gitlab::pipeline_retry(&r.repository, id).await,
    }
}

/// Cancel a running run.
pub async fn pipeline_cancel(worktree_path: &str, id: &str) -> Result<(), AppError> {
    let (provider, r) = require(worktree_path).await?;
    ensure(
        provider,
        capabilities(provider).pipeline_cancel,
        "cancelling pipelines",
    )?;
    match provider {
        SourceProviderId::Github => github::run_cancel(worktree_path, id).await,
        SourceProviderId::Gitlab => gitlab::pipeline_cancel(&r.repository, id).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inv(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs
            .iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect()
    }

    #[test]
    fn public_hosts_need_no_sign_in() {
        assert_eq!(
            provider_for_host("github.com", &[], &[]),
            Some((SourceProviderId::Github, "github.com".into()))
        );
        assert_eq!(
            provider_for_host("GitLab.com", &[], &[]),
            Some((SourceProviderId::Gitlab, "gitlab.com".into()))
        );
    }

    #[test]
    fn a_self_hosted_domain_counts_only_when_a_cli_claims_it() {
        // A hostname that merely *looks* like GitLab is unknown until glab is
        // signed in to it.
        assert_eq!(provider_for_host("gitlab.acme.dev", &[], &[]), None);
        let gl = inv(&[
            ("gitlab.acme.dev", "gitlab.acme.dev"),
            ("ssh.acme.dev", "gitlab.acme.dev"),
        ]);
        assert_eq!(
            provider_for_host("gitlab.acme.dev", &[], &gl),
            Some((SourceProviderId::Gitlab, "gitlab.acme.dev".into()))
        );
        // A self-hosted instance's SSH host maps to its web host.
        assert_eq!(
            provider_for_host("ssh.acme.dev", &[], &gl),
            Some((SourceProviderId::Gitlab, "gitlab.acme.dev".into()))
        );
        // GitHub Enterprise: claimed by gh.
        let gh = inv(&[("ghe.acme.dev", "ghe.acme.dev")]);
        assert_eq!(
            provider_for_host("ghe.acme.dev", &gh, &gl),
            Some((SourceProviderId::Github, "ghe.acme.dev".into()))
        );
        assert_eq!(provider_for_host("code.acme.dev", &gh, &gl), None);
    }

    #[test]
    fn fork_urls_follow_origins_scheme() {
        assert_eq!(
            fork_clone_url("git@github.com:team/app.git", "github.com", "alice/app"),
            "git@github.com:alice/app.git"
        );
        assert_eq!(
            fork_clone_url(
                "ssh://gitlab@git.acme.dev:2222/team/app.git",
                "git.acme.dev",
                "a/app"
            ),
            "gitlab@git.acme.dev:a/app.git"
        );
        assert_eq!(
            fork_clone_url("https://gitlab.com/team/app.git", "gitlab.com", "alice/app"),
            "https://gitlab.com/alice/app.git"
        );
    }

    #[test]
    fn capabilities_are_declared_per_provider() {
        let gh = capabilities(SourceProviderId::Github);
        let gl = capabilities(SourceProviderId::Gitlab);
        assert!(gh.admin_bypass && gh.reviewers && gh.linked_branches);
        // GitLab never gets GitHub-only rights by analogy.
        assert!(!gl.admin_bypass);
        assert!(!gl.review_verdicts.iter().any(|v| v == "request-changes"));
        assert_eq!(gl.update_branch, vec!["rebase".to_string()]);
        assert!(ensure(SourceProviderId::Gitlab, false, "x").is_err());
    }
}
