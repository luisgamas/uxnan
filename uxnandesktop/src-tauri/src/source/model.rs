//! The provider-neutral vocabulary every source adapter answers in.
//!
//! A pull request (GitHub) and a merge request (GitLab) are both a
//! [`ChangeRequest`](ChangeRequestDetail); an issue is a work item; a workflow
//! run and a pipeline are both a [`PipelineRun`]. The adapters map their own
//! payloads into these shapes — the screens never see a provider's raw JSON,
//! and they never branch on a provider's name to decide what to offer: they
//! read [`ProviderCapabilities`] and the [`MergePolicy`].
//!
//! Field *values* that differ by provider are normalized here, once:
//! states are `OPEN | CLOSED | MERGED`, review verdicts are `APPROVED |
//! CHANGES_REQUESTED | COMMENTED | DISMISSED`, check buckets are `pass | fail |
//! pending | skip`, and pipeline status/conclusion use `queued | in_progress |
//! completed` + `success | failure | cancelled | skipped | action_required`.

use serde::{Deserialize, Serialize};

/// Which provider hosts a repository. The presentation (names, `#`/`!`
/// prefixes, icons) lives in one table on the frontend, keyed by this id.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SourceProviderId {
    Github,
    Gitlab,
}

impl SourceProviderId {
    /// The provider's display name, for messages written by the backend.
    pub fn name(self) -> &'static str {
        match self {
            Self::Github => "GitHub",
            Self::Gitlab => "GitLab",
        }
    }

    /// The CLI that owns this provider's credentials.
    pub fn cli(self) -> &'static str {
        match self {
            Self::Github => "gh",
            Self::Gitlab => "glab",
        }
    }
}

/// Sanitized sign-in status of a provider's CLI, for the Account panel and the
/// "install / sign in" states. **Never** carries a token.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderStatus {
    pub provider: SourceProviderId,
    /// Whether the provider's CLI (`gh` / `glab`) is installed.
    pub cli_installed: bool,
    /// Whether the CLI reports a signed-in account.
    pub authenticated: bool,
    /// The signed-in login, when known.
    pub login: Option<String>,
    /// The host of that account (`github.com`, `gitlab.com` or a self-hosted
    /// domain), when known.
    pub host: Option<String>,
    /// Every host the CLI is signed in to — what makes a self-hosted domain
    /// count as this provider.
    pub hosts: Vec<String>,
    /// Token scopes the CLI reports (never the token itself). Empty when the
    /// CLI does not report them.
    pub scopes: Vec<String>,
    /// A human-readable hint when not installed / not signed in.
    pub message: Option<String>,
}

/// Where a remote points: host, full namespace and repository name. The
/// namespace keeps every level (`group/subgroup`), unlike an owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRepository {
    /// Lowercased host; an HTTP(S) remote's non-default port is part of it
    /// (`git.example.com:8443`), an SSH port is not (it names the SSH daemon,
    /// not the web host).
    pub host: String,
    /// Everything before the repository name: `owner`, or `group/sub/group`.
    pub namespace: String,
    /// The repository name, without `.git`.
    pub name: String,
    /// `namespace/name` — what the provider's API calls the project path.
    pub full_path: String,
    /// The repository's web page.
    pub web_url: String,
}

/// What a provider lets Uxnan do, declared by its adapter. The screens gate
/// every control on these; nothing is inferred from the provider's name. A
/// capability that is `false` is *unsupported* and is never offered — it is
/// not simulated with something that only looks alike.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderCapabilities {
    /// List, open, diff and read the timeline of change requests.
    pub change_requests: bool,
    /// Create, comment on, edit, close and reopen change requests.
    pub change_write: bool,
    /// Review verdicts the provider accepts: `approve`, `request-changes`,
    /// `comment` (a subset).
    pub review_verdicts: Vec<String>,
    /// Read unresolved review threads anchored to a file and line.
    pub review_threads: bool,
    /// Request reviews from people.
    pub reviewers: bool,
    /// Toggle a change request between draft and ready.
    pub draft: bool,
    /// Merge with the policy-driven controls (always head-guarded).
    pub merge: bool,
    /// Ways to bring a branch up to date with its base: `merge`, `rebase`.
    pub update_branch: Vec<String>,
    /// Arm a merge for when requirements are met.
    pub auto_merge: bool,
    /// Merge despite unmet rules with administrator rights.
    pub admin_bypass: bool,
    /// List and read work items (issues).
    pub work_items: bool,
    /// Create, comment on, edit, close and reopen work items.
    pub work_item_write: bool,
    /// The provider links a branch to an issue itself; otherwise starting work
    /// creates a local branch.
    pub linked_branches: bool,
    /// Labels and assignees pickers when filing a work item.
    pub labels: bool,
    pub assignees: bool,
    /// List pipeline runs and read their logs.
    pub pipelines: bool,
    /// Re-run a whole run.
    pub pipeline_rerun: bool,
    /// Re-run only the failed jobs of a run.
    pub pipeline_rerun_failed: bool,
    /// Cancel a running run.
    pub pipeline_cancel: bool,
    /// Unread notifications count.
    pub notifications: bool,
    /// API quota gauge.
    pub rate_limit: bool,
    /// Clone by `namespace/name` through the CLI.
    pub clone: bool,
}

/// A rolled-up CI checks summary, for the compact status badge.
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckSummary {
    pub total: u32,
    pub passed: u32,
    pub failed: u32,
    pub pending: u32,
    /// One-word roll-up: `"success" | "failure" | "pending" | "none"`.
    pub state: String,
}

/// A single check / pipeline job row.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckItem {
    pub name: String,
    /// Normalized bucket: `"pass" | "fail" | "pending" | "skip"`.
    pub bucket: String,
    pub link: Option<String>,
    /// The workflow (GitHub) or stage (GitLab) the check belongs to.
    pub workflow: Option<String>,
}

/// The active worktree's source context: which provider and repository its
/// `origin` points at, its branch, and the change request for that branch.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceContext {
    /// `None` when the host is not one Uxnan can talk to (a self-hosted
    /// domain no signed-in CLI claims) — the panel then says so and names the
    /// host, rather than pretending it is not a repository.
    pub provider: Option<SourceProviderId>,
    pub repository: RemoteRepository,
    pub branch: Option<String>,
    pub change_request: Option<ChangeRequestSummary>,
    /// What this provider supports; `None` for an unknown provider.
    pub capabilities: Option<ProviderCapabilities>,
}

/// Whether a project-scoped number names a change request or a work item.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ItemKind {
    Change,
    WorkItem,
}

/// A compact change-request summary for the worktree card / dock.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeRequestSummary {
    pub number: u64,
    pub title: String,
    pub state: String,
    pub is_draft: bool,
    pub url: String,
    pub review_decision: Option<String>,
    pub mergeable: Option<String>,
    pub checks: CheckSummary,
}

/// The branch candidates for a new change request.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchCandidates {
    /// Local branches — the candidates for the **head**.
    pub local: Vec<String>,
    /// Branches on `origin` — the candidates for the **base** (a provider can
    /// only target a branch that exists on the remote).
    pub remote: Vec<String>,
    /// The repository's default branch, preselected as the base.
    pub default_base: String,
    /// The worktree's checked-out branch, preselected as the head.
    pub current: Option<String>,
}

/// One row in a change-request list.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeRequestListItem {
    pub number: u64,
    pub title: String,
    pub state: String,
    pub is_draft: bool,
    pub url: String,
    pub author: Option<String>,
    pub head_branch: Option<String>,
    pub base_branch: Option<String>,
    pub review_decision: Option<String>,
    pub updated_at: Option<String>,
    /// CI roll-up for the row's status icon (`state: "none"` when the
    /// provider's list does not carry it).
    pub checks_summary: CheckSummary,
    pub checks: Vec<CheckItem>,
}

/// Full change-request detail. The diff is fetched separately.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeRequestDetail {
    pub number: u64,
    pub title: String,
    pub body: String,
    pub state: String,
    pub is_draft: bool,
    pub url: String,
    pub author: Option<String>,
    pub base_branch: Option<String>,
    pub head_branch: Option<String>,
    pub additions: u64,
    pub deletions: u64,
    pub changed_files: u64,
    pub mergeable: Option<String>,
    pub merge_state_status: Option<String>,
    pub review_decision: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
    pub labels: Vec<String>,
    pub files: Vec<ChangedFile>,
    pub checks: Vec<CheckItem>,
    pub checks_summary: CheckSummary,
    /// Requested reviewers (logins / team names).
    pub reviewers: Vec<String>,
    /// Submitted reviews (approve / request-changes / comment).
    pub reviews: Vec<Review>,
    /// Conversation comments.
    pub comments: Vec<ItemComment>,
    /// The change's commits.
    pub commits: Vec<ChangeCommit>,
}

/// A changed file within a change request.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub path: String,
    pub additions: u64,
    pub deletions: u64,
}

/// A submitted review. `state` is `APPROVED | CHANGES_REQUESTED | COMMENTED |
/// DISMISSED`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub author: Option<String>,
    pub state: String,
    pub body: String,
    pub submitted_at: Option<String>,
}

/// A conversation comment on a change request or work item.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ItemComment {
    pub author: Option<String>,
    pub body: String,
    pub created_at: Option<String>,
}

/// A commit within a change request.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeCommit {
    /// Full commit hash.
    pub oid: String,
    pub message: String,
    pub author: Option<String>,
    pub committed_at: Option<String>,
}

/// An unresolved review thread anchored to a file (and usually a line) — the
/// input of "Fix with agent". Only what a prompt needs, bounded by the adapter.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReviewThread {
    pub id: String,
    pub path: Option<String>,
    pub line: Option<u64>,
    /// The thread's code moved on since it was written.
    pub outdated: bool,
    /// The thread's comments, oldest first (capped).
    pub comments: Vec<ItemComment>,
    pub url: Option<String>,
}

/// One normalized timeline entry of a change request or work item. Only the
/// fields relevant to a given `event` are set.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineEvent {
    /// The event kind, e.g. `commented`, `reviewed`, `committed`, `labeled`,
    /// `assigned`, `closed`, `merged`, `reopened`, `renamed`, … — or `noted`,
    /// a provider's own one-line system note carried in `subject`.
    pub event: String,
    pub actor: Option<String>,
    pub created_at: Option<String>,
    pub body: Option<String>,
    /// Uppercase review verdict for `reviewed`.
    pub state: Option<String>,
    pub label: Option<String>,
    /// Label hex color without `#`.
    pub label_color: Option<String>,
    pub commit_sha: Option<String>,
    pub commit_message: Option<String>,
    pub subject: Option<String>,
    pub ref_number: Option<i64>,
    pub verified: Option<bool>,
}

/// Options for creating a change request.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeRequestCreateOptions {
    pub title: String,
    #[serde(default)]
    pub body: String,
    /// Branch it targets. `None` lets the provider pick the default branch.
    #[serde(default)]
    pub base: Option<String>,
    /// Branch it comes from. `None` means the checked-out branch.
    #[serde(default)]
    pub head: Option<String>,
    #[serde(default)]
    pub draft: bool,
}

/// How a change request may be merged: what the repository and the base
/// branch's rules allow, and what the viewer may do about it.
///
/// Never reduced to a "can merge" flag. When the provider could not report it
/// (`known == false`), the plain head-guarded merge stays available — the
/// provider itself still enforces its rules — but every **risky** write
/// (administrator bypass, auto-merge) is withheld.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergePolicy {
    /// The provider answered; `false` means everything below is a default.
    pub known: bool,
    /// Methods allowed for this base (`merge | squash | rebase`).
    pub allowed_methods: Vec<String>,
    /// The repository's preferred method, when allowed.
    pub default_method: Option<String>,
    /// Auto-merge can be armed on this repository.
    pub auto_merge_allowed: bool,
    /// The head branch is deleted on merge by default.
    pub delete_branch_on_merge: bool,
    /// The viewer administers the repository.
    pub can_administer: bool,
    /// Any rule applies to the base branch.
    pub protected: bool,
    /// Approving reviews the rules require (0 = none).
    pub required_approvals: u64,
    /// Every review thread must be resolved.
    pub requires_thread_resolution: bool,
    /// A new push dismisses existing approvals.
    pub dismisses_stale_reviews: bool,
    /// Checks the rules require to pass.
    pub required_checks: Vec<String>,
}

impl Default for MergePolicy {
    /// What is assumed when the provider cannot tell: unknown, the three
    /// methods offered (the provider rejects what it forbids), nothing risky.
    fn default() -> Self {
        Self {
            known: false,
            allowed_methods: vec!["squash".into(), "merge".into(), "rebase".into()],
            default_method: None,
            auto_merge_allowed: false,
            delete_branch_on_merge: false,
            can_administer: false,
            protected: false,
            required_approvals: 0,
            requires_thread_resolution: false,
            dismisses_stale_reviews: false,
            required_checks: Vec::new(),
        }
    }
}

/// The live mergeability of one change request.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeState {
    /// `BLOCKED | BEHIND | CLEAN | DIRTY | DRAFT | UNSTABLE | UNKNOWN`.
    pub status: String,
    /// `MERGEABLE | CONFLICTING | UNKNOWN`.
    pub mergeable: Option<String>,
    /// Auto-merge is already armed.
    pub auto_merge_enabled: bool,
    /// The head commit the UI shows — every merge is guarded by it.
    pub head_oid: Option<String>,
}

/// Everything the merge UI needs.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeInfo {
    pub policy: MergePolicy,
    /// `None` when the provider could not report it.
    pub state: Option<MergeState>,
}

/// Options for merging a change request.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeOptions {
    /// `merge | squash | rebase`.
    pub method: String,
    #[serde(default)]
    pub delete_branch: bool,
    /// Arm auto-merge instead of merging now.
    #[serde(default)]
    pub auto: bool,
    /// Merge despite unmet requirements with administrator rights.
    #[serde(default)]
    pub admin: bool,
    /// Refuse unless the head is still this commit.
    #[serde(default)]
    pub match_head_commit: Option<String>,
}

/// A repository label.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Label {
    pub name: String,
    /// Hex color without the `#` (e.g. `d73a4a`).
    pub color: String,
}

/// One row in a work-item list.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkItemListItem {
    pub number: u64,
    pub title: String,
    pub state: String,
    pub url: String,
    pub author: Option<String>,
    pub labels: Vec<String>,
    pub assignees: Vec<String>,
    pub updated_at: Option<String>,
    pub comments: u64,
}

/// Full detail for one work item.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkItemDetail {
    pub number: u64,
    pub title: String,
    pub body: String,
    pub state: String,
    pub url: String,
    pub author: Option<String>,
    pub labels: Vec<String>,
    pub assignees: Vec<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
    pub comments: Vec<ItemComment>,
}

/// One pipeline run (a GitHub workflow run, a GitLab pipeline).
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PipelineRun {
    pub id: u64,
    pub name: String,
    pub title: String,
    /// `queued | in_progress | completed`.
    pub status: String,
    /// When completed: `success | failure | cancelled | skipped |
    /// action_required | neutral`.
    pub conclusion: Option<String>,
    pub branch: Option<String>,
    pub workflow: Option<String>,
    pub event: Option<String>,
    pub created_at: Option<String>,
    pub url: String,
}

/// The API quota window, for the status-bar gauge.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimit {
    pub limit: u64,
    pub remaining: u64,
    pub used: u64,
    /// Reset time (epoch seconds).
    pub reset: i64,
}

/// Where a checked-out change request's branch pushes to, decided by the
/// adapter from the change's head repository.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CheckoutSource {
    /// The branch name on the head repository (empty when it is unknown).
    pub head_branch: String,
    /// The head branch lives on `origin` itself (not on a fork).
    pub same_repository: bool,
    /// The head repository's clone URL when it is not `origin` (a fork).
    pub fork_url: Option<String>,
    /// The fork's owner, used to name its remote.
    pub fork_owner: Option<String>,
    /// The head repository accepts this viewer's pushes (same repository, or a
    /// fork that lets maintainers push). `false` keeps the upstream for pulls
    /// and tells the user pushes will be refused.
    pub can_push: bool,
}
