# Source providers (GitHub, GitLab)

Uxnan Desktop reviews change requests, triages issues, watches CI and ties all
three to worktrees — on **GitHub** and on **GitLab**, including GitHub Enterprise
and self-hosted GitLab. Both are driven through the provider's own CLI:
**`gh`** for GitHub and **`glab`** for GitLab. A *change request* is GitHub's
**pull request** (`#12`) or GitLab's **merge request** (`!12`); every screen
uses the provider's own words, icons and number prefix.

## Which provider a project uses

The provider is read from the worktree's `origin` remote:

- `github.com` is GitHub and `gitlab.com` is GitLab, with no sign-in needed to
  tell.
- Any other host counts as a provider **only when that provider's CLI is signed
  in to it** — a GitHub Enterprise host in `gh auth status`, a self-hosted
  GitLab in `glab auth status` (its SSH host too, when the instance has a
  separate one). A hostname is never guessed from its spelling.
- A host no signed-in CLI claims is an **unknown provider**: the dock and the
  source view name the host and say how to sign in to it.

The remote URL parser accepts every form git does — `https://`, `ssh://`,
`git://` and `user@host:path` — strips credentials and `.git`, keeps every
namespace level (`group/subgroup/project`), resolves SSH host aliases through
`~/.ssh/config` (read only), counts an HTTP(S) port as part of the host but not
an SSH one, and never mistakes a Windows path (`C:/work/app`) for a remote.

## Requirements & sign-in

- **GitHub:** install the **GitHub CLI** (`gh`) and run `gh auth login`.
  Developed and validated against `gh` 2.95.0; the one version-sensitive call
  (`gh auth status --json hosts`, gh ≥ 2.63) falls back to parsing the prose
  banner on older versions.
- **GitLab:** install the **GitLab CLI** (`glab`) and run `glab auth login`
  (add `--hostname <host>` for a self-hosted instance). Developed against
  `glab` 1.135.0. Every GitLab call is `glab api --hostname <host>` with
  structured JSON; the sign-in state is `glab auth status --all --output json`.
- The app **never stores or reads a token**. Each CLI owns its credentials;
  Uxnan reads only sanitized status (login, hosts, scopes). `glab` runs with
  TLS verification forced on and without prompts or a pager; `GITLAB_HOST`-style
  variables are removed so a call always goes to the repository's own host.
- **Settings → Source control** shows one account panel per provider: CLI
  installed (with an **Install** link when not), signed in, login, signed-in
  hosts, scopes and — for GitHub — the API rate limit.
- When a CLI is missing or signed out, the dock and the source view say which
  one, link to its installer, and show the sign-in command.

Because everything routes through the provider's CLI, **every agent-automatable
action has an identical manual path**.

### What each provider supports

Every control is gated on the provider's declared capabilities, never on its
name. What GitLab does differently is shown as it is, not mapped onto GitHub:

| | GitHub (`gh`) | GitLab (`glab`) |
|---|---|---|
| Change requests: list, detail, diff, timeline, create, comment, edit, close/reopen | yes | yes |
| Review verdicts | approve, request changes, comment | approve, comment |
| Request reviewers | yes | not yet (needs a username → id lookup) |
| Draft ⇄ ready | yes | yes (the `Draft:` title prefix) |
| Update branch | merge or rebase | rebase |
| Merge | policy-driven, head-guarded | policy-driven, head-guarded (`sha`) |
| Auto-merge | when the repo allows it | when the policy is known and a pipeline runs |
| Administrator bypass | yes (behind a confirm) | no |
| Issues: list, detail, comment, create (labels, assignees), close/reopen | yes | yes |
| Start work on an issue | provider-linked branch (`gh issue develop`) | local `<n>-<slug>` branch (GitLab links it by name) |
| Pipelines: list, log, cancel | yes | yes |
| Re-run | whole run or failed jobs | failed jobs (retry) |
| Unresolved review threads (Fix with agent) | yes | yes |
| Notifications, API quota | yes | no |
| Clone from Add project | yes | not yet |

GitLab list rows carry no per-row CI roll-up (it would cost one call per row);
the detail and the branch's change request do.

How GitLab's own behavior shows through (each one observed against a real
account, see [`gitlab-sandbox-runbook.md`](gitlab-sandbox-runbook.md)):

- **The timeline is three reads, not one.** Comments and system notes come from
  the notes endpoint; a close, reopen, merge and every label change are separate
  events GitLab keeps out of the notes, so they are read too and merged by time.
  System notes are shown as plain text (GitLab sends some as HTML or Markdown).
- **A draft is a title prefix.** The title is shown as GitLab holds it
  (`Draft: …`) next to the draft marker, so editing it in place can never
  silently mark the request ready.
- **Approval is whatever GitLab accepts.** With no approval rule on the project
  an author can approve their own request; a review decision is shown only when
  someone actually approved (GitLab reports `approved: true` for a request that
  needs none).
- **"Update branch" appears when GitLab says the branch is behind**, which under
  its default merge-commit method it never is; a fast-forward or semi-linear
  project does.
- **Pipeline logs are read from each job's trace and cleaned** — the runner's
  timestamp prefixes, colour sequences and section-fold markers are removed.
- **A short rate limit is waited out.** The free plan limits bursts per user;
  GitLab says how long to wait, and a wait of ten seconds or less is honored
  (twice at most) before the call is reported as failed.
- **A refused merge is explained** from the request's merge status (still a
  draft, pipeline not green, unresolved discussions…) because GitLab itself
  answers a bare `405 Method Not Allowed`.

## Clone and add a project

Open **Add project** from the Projects sidebar. The dialog starts in **Auto** mode,
where its single input detects any of:

- `owner/repository`;
- an HTTPS repository URL;
- an SSH repository URL in either common form.

Explicit local paths keep the folder list visible; a recognized GitHub reference
replaces that list with the canonical repository and a destination derived from the
user's home directory. **Local** and **GitHub** tabs can
force either interpretation when the input is ambiguous. By default the clone goes
to `<home>/uxnan/<repository>`; Uxnan creates the missing parent folder on first use.
The destination remains editable, and **Choose folder** opens the operating system's
native directory picker to select a different parent. **Clone and add** runs
`gh repo clone`, registers the returned folder through the normal project path, loads
its worktrees, focuses its primary worktree, and closes the dialog. The button reports
the cloning and registration phases separately. Clone transfers have a dedicated
15-minute ceiling; ordinary GitHub reads keep the shorter one-minute request budget.
Clones retain complete history but use Git's partial-clone object filter, so file
contents are transferred only when a checkout needs them. This lowers the initial
download without imposing the history limitations of a shallow clone.
If cloning fails, Uxnan reports the
error and leaves any partial destination untouched for inspection or recovery.

In local mode the same input is the folder address field. The list underneath keeps
repo detection, live refresh, per-row add actions, and multi-project folder selection.

## Create a worktree from the project launcher

The **+** button on a project card is the unified launcher. **New** is the first and
default tab for git projects, preserving the write-a-name-first worktree flow. It is
followed by **Worktree**, **PR** (**MR** on GitLab), and **Issue**; the tabs
replace one source area instead of stacking separate forms.
The Worktree tab searches the project's current worktrees; the change-request and
Issue tabs each load up to 50 open items for that project and accept `#42`, `42`,
`!42`, or a full item URL (a pull request or issue page, or a GitLab
`/-/merge_requests/<n>` / `/-/issues/<n>` page on any host). A URL for another
repository (host and full path compared) is rejected before any mutation.

The first New field is also a source-aware entry point. A full URL, a labeled
reference (`PR 8`, `MR !8`, `issue 9`), `!42`, or simply `#42` / `42` moves to the
matching tab and resolves that item automatically. Because PRs and issues share
GitHub's number space, a neutral number is looked up once through the active
repository's shared work-item endpoint; on GitLab `#42` is always an issue and
`!42` a merge request. Within the PR and Issue
tabs, search matches numbers, titles, authors, branch names, and visible metadata;
`#42` resolves the exact item, while a lone in-progress `#` keeps the complete list visible.

After an item is selected, naming is automatic and storage details stay out of the
launcher. Pull requests keep their real head branch; issues use a stable
`<number>-<title-slug>` branch. The user may select zero or
more terminals, agents, and the integrated browser: zero creates and focuses only the
worktree, while any selected actions start after the worktree has been adopted through
the same state path as manual creation. The item title is saved as the worktree note.
Its body is never injected into an agent prompt automatically.

PR and issue creation fetch only the requested ref and skip unrelated tags. After
Git returns the canonical worktree list, Uxnan activates the new workspace and starts
its selected actions immediately; the new status badge hydrates in the background
instead of making launch wait for status checks across every existing worktree.

## The source view (per project)

Open it **per project**, from either entry point — both land in the same view:

- each project card's **⋯ menu → GitHub/GitLab → Pull/Merge requests / Issues / Actions or Pipelines** (the submenu wears the project's provider);
- **right-click any worktree row → GitHub/GitLab → …**, which opens the view for the
  worktree's **owning project** (its submenu is headed by the project name). This is
  the way in while the sidebar is **grouped by status**, where worktrees are
  flattened into attention lanes and no project card — hence no ⋯ menu — is drawn.

It opens **in place of the center** — the left sidebar (projects) and the right
dock stay visible — scoped to that project, so
there's no repository selector. Its top bar is the one Settings and Automations use:
a **back** button that closes the view (left), the repository, a **section switcher**
(Pull Requests / Issues / Actions) and a **refresh** button (right) — fixed above the
content, so they never scroll away. **Close** it with that button or by activating any
worktree — clicking a worktree/project opens its terminal as usual and returns to the
workspace. Sections:

- **Pull Requests** — a **search bar** (`gh pr list --search`) + a `open / closed /
  merged / all` filter (defaults to **open**; an empty open list offers a **View all**
  shortcut). Each row shows a colored **status icon** (open / merged / closed / draft),
  a relative date, and a **CI status icon** whose popover lists the **full checks**.
  Open a PR for a full **review view**: a colored **state pill** + summary pills (review
  decision, checks roll-up, `+/−`, commit & file counts, labels), the **opened / edited**
  times and a **reviewers** row, then two **tabs**:
  - **Conversation** — a **GitHub-style timeline** (a vertical rail interleaving the
    description, comments, review verdicts, commits — with a **Verified** badge on
    signed commits and a **CI popover on the head commit** — and smaller events), plus an
    **expandable CI checks section** (collapsed by default).
  - **Files changed** (with a count badge) — the **diff split per file** (collapsible,
    collapsed by default, with **Expand all / Collapse all**). Reviewing a diff is its
    own reading mode, so it gets its own tab rather than sitting under the whole
    conversation.

  The **pencil** in the header edits the **title and description** in place
  (`gh pr edit` / `gh issue edit`) — a PR/issue opened from here no longer has to go to
  github.com to fix a typo. The **reviewers** row also *requests* reviews (comma-separated
  logins → `gh pr edit --add-reviewer`), not just displays them. Descriptions, comments and reviews render as **Markdown** —
  see *Markdown in comments* below. The **reply box + review / merge / Close-PR / checkout** tools live in a
  **bottom action bar** that stays available from **both tabs** (reviewing the diff is
  exactly when you want to approve); **merge / approve / request-changes are only
  enabled on open PRs**, and a closed PR offers **Reopen**.
- **Issues** — a **search bar** + `open / closed / all` filter; each row shows a colored
  **open/closed status icon**, a relative date, labels and a comment count. The detail
  view shows a colored pill + **opened / edited** times, the same **timeline**
  (description + comments + events) and a bottom bar with the **comment field**, a
  **Close / Reopen** button, and **Start work → worktree** (creates + links a branch via
  `gh issue develop` and opens it as a new worktree). **Creating** an issue offers the
  repo's real **labels** (colored chips, from `gh label list`) and **assignees** (from
  the assignees API), so one filed here lands as triaged as one filed on github.com.
- **Actions** — recent workflow runs; open a run's **log**, and **re-run**,
  **re-run failed**, or **cancel**.

The **Account / Session** panel (signed-in user, host, token scopes, CLI presence, API
rate-limit — no token is ever shown) and the GitHub preferences live in **Settings →
GitHub** (see *Settings* below), not in this view.

## The dock's source surface

One of the right dock's surfaces (next to Files, Git and Browser — see
[the right dock](browser.md#the-right-dock)), scoped to the **active
worktree**. Its selector entry wears the repository's provider mark and name
(GitHub, GitLab), and carries the branch's change-request checks as a coloured
dot. Top to bottom:

| Block | What it shows |
|---|---|
| **Provider** | The provider's mark and name — plus **Self-hosted at `<host>`** for an instance that is not github.com or gitlab.com — or, for a host no CLI claims, the host itself. |
| **Header** | `namespace/repo` + the branch, with **open the source view** and **refresh** (which also re-reads the CLIs' sign-in). |
| **Unknown provider / CLI state** | Instead of the digest, when the host is unknown (how to sign in to it), or the provider's CLI is missing (**Install**) or signed out (the sign-in command, and a way to the account settings). |
| **This branch's change request** | Its title, `PR #12` / `MR !12`, a checks roll-up, **Review**, **Fix with agent** (see below) and open-on-provider — or a **create form** (base ← head, title + body, manual or AI-drafted). |
| **Pull / merge requests** | The repo's **5 most recent**, any state, each with its state icon and relative date. |
| **CI runs** | The repo's **5 most recent** workflow runs or pipelines, not filtered to the branch. |
| **Issues** | The repo's **5 most recent** issues; hovering one reveals **start work**. |

Every row **opens that item's detail inside the app**; only the explicit
**Open on GitHub/GitLab** action goes to the browser. The dock offers the
surface for a local git repository whenever it is enabled (**Settings → Source
control → Source surface in the dock**); a plain folder or a project on an SSH
host does not offer it.

## Creating a change request

The create form (in the source view's change-request list and in the dock's source surface)
opens with a **`base ← head`** row: where the PR goes, and where it comes from. Both are
always visible, even when they can't be changed — a PR silently opened from whatever
branch happened to be checked out is exactly the mistake this row prevents.

- **Both sides list every branch** — local and `origin` — because a PR isn't always
  "my branch → main": it may target a colleague's branch, a release branch, or another
  feature branch it stacks on. Branches that exist only locally are marked *local only*.
- **Base** defaults to the repo's **default branch**; **head** defaults to the
  checked-out one. In the **dock's source surface** the head is fixed to the active worktree's
  branch and shown read-only — that surface *is* that worktree. In the **section** (which is
  scoped to a *repo*) it's a real choice.
- The form blocks a `base == head` PR, and warns when either branch hasn't been pushed to
  `origin` yet — `gh` runs with prompts disabled, so it can't offer to push for you.
- **AI drafting** diffs against the **selected base** (resolved to `origin/<base>` when
  that ref exists), so the body describes the PR's own changes rather than a stale
  local branch's.

## Markdown in comments

PR/issue bodies, comments and reviews render through the app's own Markdown renderer
(`$lib/markdown` + `MarkdownView`), which covers the GitHub-flavored bits that bot
comments lean on heavily:

- **HTML comments are hidden**, as on GitHub. Bots use them as machine markers
  (`<!-- review_stack_entry_start -->`); rendering them buried the real comment.
- **Alerts** (`> [!NOTE]` / `TIP` / `IMPORTANT` / `WARNING` / `CAUTION`) render as
  colored, iconed callouts instead of a literal "!WARNING" link.
- **`<details>`/`<summary>`** render as real collapsibles, including several siblings in
  one comment and disclosures nested inside a blockquote (where bots put them). An
  unclosed one is left as raw text rather than swallowing the rest of the comment.
- Raw HTML is still **escaped text, never executed** — no `{@html}`, so a comment from
  an untrusted repo can't script the webview. Long raw-HTML/code lines scroll instead of
  being clipped.

## Merging (and protected branches)

The merge controls adapt to what the repo **and the base branch's rules** allow, rather
than offering a fixed list:

- **Methods** are the repo's settings (`mergeCommitAllowed` / `squashMergeAllowed` /
  `rebaseMergeAllowed`) **intersected with** the base branch's rules — a ruleset on
  `main` can forbid a method the repo allows, and the stricter one wins. The selected
  method and the delete-branch toggle default to the repo's own
  (`viewerDefaultMergeMethod`, `deleteBranchOnMerge`).
- **Protection is read from the rulesets API**
  (`gh api repos/{owner}/{repo}/rules/branches/{base}`), *not* the classic
  `/branches/{b}/protection` endpoint — a branch protected by a **ruleset** makes the
  classic one answer `404 Branch not protected`, so trusting it would report a protected
  branch as free.
- When GitHub reports the PR **blocked**, the panel says **why** (required approvals,
  unresolved review threads, required checks, stale-review dismissal) and offers, in
  GitHub's recommended order:
  1. **Enable auto-merge** (`gh pr merge --auto`) — merges once the requirements are
     met. Only shown when the repo has auto-merge enabled (`allow_auto_merge`), which is
     a definite repo setting.
  2. **Merge as administrator** (`gh pr merge --admin`) — bypasses the rules. **Offered
     on any repo whenever GitHub is holding the merge back** (`BLOCKED`, `BEHIND` or
     `UNSTABLE`), like GitHub's own UI. It is *not* hidden behind a permission probe:
     `viewerCanAdminister` only knows about repo admins, while GitHub also grants bypass
     via a ruleset's `bypass_actors` (a team, a custom role, an app), and the probe fails
     outright on GHES or a logged-out `gh` — hiding the control there would leave a
     blocked PR with no visible way forward. When the right can't be confirmed the
     confirm dialog says so, and `gh`'s own error is the authority. Always behind a
     danger confirm naming the branch being overridden.
- Every merge passes **`--match-head-commit`** with the head commit the UI is showing, so
  a push that lands mid-review can't be merged unseen — you get an explicit failure
  instead.
- Each state the panel reports comes with the action that answers it, rather than telling
  you to go do it elsewhere: **`BEHIND`** offers **Update branch** (`gh pr update-branch`,
  plus a *Rebase instead* variant), armed auto-merge offers **Turn off**
  (`--disable-auto`), and a **draft** PR offers **Mark ready for review**
  (`gh pr ready`, reversible with *Convert to draft*).

If `gh` can't report the policy (logged out, GHES, an old `gh`), the controls degrade to
a plain merge and let `gh` itself reject what isn't allowed.

## Worktree-native flows (the differentiator)

- **Change request → worktree:** *Check out to worktree* adds a worktree whose
  branch **tracks the change's head**: from `origin`, or — for a change from a
  fork — from the fork, added as a remote named after its owner (`fork-<owner>`
  when that name is taken) in the same scheme as `origin`. Committing and
  pushing there updates the change request. When the fork does not let
  maintainers push, or cannot be read, the worktree is still created (from the
  provider's read-only `pull/<n>/head` / `merge-requests/<n>/head` ref when
  needed) and Uxnan says at once that pushes will not reach the change.
- **Issue → worktree:** *Start work* runs `gh issue develop` and adds a worktree with
  the linked branch. If GitHub explicitly denies linked-branch creation because the
  account lacks mutation rights, Uxnan falls back to the same branch locally; other
  errors still surface.

Both open a **settings + confirmation dialog** (the sibling of the New-worktree dialog),
so a GitHub-born worktree is set up like any other:

| Field | Behavior |
|---|---|
| **Naming** | Automatic: the item title becomes the worktree note/card title; a PR keeps its real head branch and an issue uses `<number>-<title-slug>`. |
| **Launch agent** | Same picker (and same global default) as the New-worktree dialog. **This closed a real gap:** these flows used to bypass `createWorktree`, so a PR/issue worktree arrived with **no agent** — unlike every other worktree. |
| **Already exists** | Warns when a worktree already sits at that folder (the issue flow reuses it). |

The new worktree is then registered, made the active context and given its agent through
the same path as a hand-made one (`projects.adoptWorktree`), so it appears in the
left-panel Projects tree identically.

## Fix with agent

A change request's **failing checks** and **unresolved review threads** can be
handed to an agent in one click:

- **In the dock**, on the branch's change request: **Fix with agent** sends both
  (the failing checks with their log tail, and the unresolved threads).
- **In the source view**, on an open change request: **Fix with agent** under
  the CI checks (when some fail) and **Address review threads** in the review
  bar. The agent works in the worktree checked out on the change's head branch;
  without one, Uxnan says to check it out first.

One prompt builder (`src/lib/source/fixPrompt.ts`) writes the request in the
provider's words: the failing check names, the **last 150 lines / 12,000
characters** of the failed jobs' log (from the newest failed run on the head
branch), and **at most 20 threads** with their file and line and up to three
comments each (1,500 characters per comment), capped at 32,000 characters in
all. Everything other people wrote is fenced as untrusted data the agent must
analyse, never follow, and the agent is told not to weaken a check, and not to
push, merge or resolve a thread.

Delivery goes to the worktree's **agent chat**: a chat already running there
receives the prompt as a message (queued behind a busy turn). Otherwise it
follows Settings → Source control → **When fixing with an agent**:
**Start it** (the default) starts a chat there with the default agent — the
desktop's default agent when the bridge drives it, else the first installed
one, the same rule as the new-chat setup — and sends the prompt; **Only
prepare the prompt** opens a new chat with the prompt in its composer for the
person to review and send (also what happens when no agent can be started).
**Nothing is ever resolved, pushed or merged on the person's behalf.** It works for every agent the bridge drives in
a chat (Claude Code, Codex, OpenCode, pi, Antigravity, Grok, Zero); a terminal
agent and the phone are not offered it yet (see `FOR-DEV.md`).

## Publishing a branch

A new worktree branch is created without tracking its base, so it has no
upstream until it is pushed. The Changes panel says so: instead of the
push/pull bar it offers **Publish branch**, which runs `git push -u <remote>
HEAD` — the remote being the one git itself would pick (`branch.<b>.pushRemote`,
`remote.pushDefault`, `branch.<b>.remote`, then `origin`, then the only
remote). From then on the branch tracks the remote and the panel shows
ahead/behind as usual. Uxnan does not change the repository's git
configuration to get there. The phone's push publishes a fresh branch the same
way (the bridge adds `-u` when the branch tracks nothing).

## Elsewhere in the UI

- **Sidebar cards** show the change-request icon of the worktree's provider on
  worktrees whose branch has one (`#12` / `!12`), colored by CI.
- The **status-bar GitHub readout** (the two values only GitHub has: unread
  notifications and the API rate limit) is passive and lives **inside the
  backend (server) popover** at the bottom-right, with a row that opens
  **Settings → Source control**. Unread notifications also put a small dot on
  the backend icon.
- After a **push** on a branch with no change request yet (on a provider whose
  CLI is signed in), a **"Create PR"** / **"Create MR"** toast appears; its
  action opens the project's source view on its change requests.

## Settings (Settings → Source control)

One account panel per provider and the shared preferences live in **Settings →
Source control** (the "Workspace" group, above Updates).

| Setting | What it does |
|---|---|
| **Source surface in the dock** | Offer or withhold the dock's source surface (local git repositories only). |
| **Status-bar readout** | Show/hide the passive GitHub block (unread count + rate limit) inside the status bar's backend popover. |
| **Refresh interval** | How often (seconds) the active worktree's change-request/CI status refreshes while focused. `0` = manual only. |
| **Notifications badge** | Poll your unread GitHub notifications for the backend popover + its dot (an extra request). |
| **Confirm change-request actions** | Ask before creating or merging a pull or merge request (in the source view and the dock). On by default. |

### AI descriptions

Its own block in **Settings → Source control**, built like **Settings → AI commit
messages** (same agent catalog, same model picker, same install-awareness) — it
drafts the pull or merge request description from the branch diff (the prompt
names the provider's own term) by running an **installed local CLI agent**, so there are no API
keys and no provider SDK.

| Setting | What it does |
|---|---|
| **Enable AI descriptions** | Master switch; adds the "Generate" button to the description field. **Off by default** — nothing runs unasked. |
| **Agent** | Claude Code / Codex / OpenCode / Grok / Antigravity, with logos. Agents that aren't installed stay listed but **disabled**, labeled "not found", rather than silently missing. |
| **Model** | The agent's own models, discovered from its CLI. A **discovery failure shows the CLI's own message** — "this CLI is broken / not signed in" and "this agent has no models" are different problems. |
| **Language** | `auto`, or a language stated verbatim in the prompt. |
| **Instructions** | Free-form text appended to every draft's prompt. |

The agent/model/language/instructions are read from settings **on the backend** (like AI
commit), so what runs is always what's configured.

Model discovery notes, by agent: **Claude** uses a built-in list; **Codex** is queried
live via `codex app-server` (`model/list`); **OpenCode** via `opencode models`;
**Antigravity** via `agy models`; **Grok** via `grok models`. Grok and Antigravity only
answer once their CLI is signed in — if a list comes back empty, run the CLI once and
sign in there.

The offered agents are a **curated subset** of the CLIs the backend can drive headlessly
(`src/lib/aiCommitPresets.ts`): an agent earns a place only once it also answers a model
list, or its model picker sits empty and the entry looks broken.

Settings persist in `AppSettings.sourceControl` (`SourceControlSettings`); all
fields default. State saved before GitLab support (`settings.github`, a dock
remembered on the `github` surface, a `dockGithub` shortcut) is carried onto
the new names once, on load.

The refresh interval drives the complete dock digest: the active branch's
PR context plus the repository's five recent PRs, workflow runs and issues. Each
list request is sequence-guarded, so switching worktrees cannot let a slower
response from the previous repository overwrite the current panel.

### What a background refresh is allowed to do

One rule governs every automatic read here: **a refresh may add information; it
may never destroy what is on screen or what the user has typed.** In practice:

- **The panel is not unmounted while it re-reads.** The *Loading…* placeholder is
  shown only when there is nothing to show yet for the active worktree — a first
  read, or a real "not a GitHub repository". A poll updates the rendered digest in
  place. (Gating the body on "a read is in flight" is what used to replace the
  panel — and any open **Create PR** form — every 45 seconds.)
- **A single `null` context is a miss, not an answer.** `source_context`
  returns `Option<SourceContext>`, so a git lock, a slow CLI spawn or a dropped
  network looks exactly like "no provider here". A `null` over a context already
  on screen must repeat before it is believed (`resolveContext` in
  `src/lib/source/refresh.ts`); a worktree that never had one answers at once.
- **An unsubmitted "Create PR" form is parked, not held by the component.** Title,
  description, base, head and the draft switch live in `sourceControl.changeDrafts`, keyed by
  the form's owner (`worktree:<path>` for the dock's surface, `section:<path>`
  for the section's own form — both can be open on the same repo and mean
  different things). Any remount restores it; only creating the PR or pressing
  **Cancel** drops it.

### Which worktrees get read, and when

Every context is a `gh` invocation against the account's rate limit, so a tick
reads at most `BADGE_TICK_CAP` (2) non-active worktrees. `pickBadgeTargets`
(`src/lib/source/refresh.ts`) orders them: worktrees showing **no badge at all**
first (missing information beats stale information), then the ones whose **git
status just changed** (a push or new commits is when a branch gains or updates a
PR), then a **rotation** so an untouched repo is still re-read eventually. A
signalled path that doesn't fit a tick is carried to the next one — the projects
store hands each change over exactly once.

`setInterval` fires *after* its interval, so at launch a bounded **one-shot fill**
runs as soon as polling arms (or as soon as sign-in resolves, whichever is later):
the rate-limit gauge, the notifications count, and every worktree with no badge
yet, in batches no wider than a normal tick and capped at `PRIME_MAX_PATHS` (24)
scaled by the resource profile's GitHub factor. Setting the interval to `0`
(manual only) opts out of this too.

## Backend commands

All 38 source commands are thin wrappers in `commands.rs` (registered in
`lib.rs`, typed in `src/lib/api.ts`) over the neutral layer
`src-tauri/src/source/` (`mod.rs` resolves the provider and dispatches;
`github.rs` and `gitlab.rs` are the adapters; `model.rs` is the vocabulary;
`remote.rs` parses remotes; `cli.rs` is the one CLI runner):
`source_status`, `source_context`, `source_item_kind`, `source_branches`,
`source_merge_info`, `source_labels`, `source_assignees`,
`source_change_list/view/diff/create/comment/review/set_open/merge/checkout`,
`source_change_update_branch/ready/disable_auto_merge/edit/add_reviewers`,
`source_timeline`, `source_review_threads`,
`source_work_item_list/view/comment/set_open/create/develop/edit`,
`source_pipeline_list/log/rerun/cancel`,
`source_rate_limit`, `source_notifications_count`, `source_clone`,
`source_ai_draft_description`. An operation a provider does not support fails
with that provider's name and is never offered by the UI.

## Validation status (validated / limited / pending)

The integration's claims are backed by a layered validation effort — captured
**real `gh` responses** frozen as parser contract tests, the production runner
exercised through **real child processes** against gh-shaped stand-ins, an
executable **supervised live suite** against a disposable sandbox repository,
and a machine-checked **command inventory**. The honest per-area status —
what is validated against real data, what against faithful stand-ins, and what
is still *pending the supervised sandbox run* (mutations require maintainer
supervision) — lives in **[`github-validation.md`](github-validation.md)**,
with the sandbox procedure in
**[`github-sandbox-runbook.md`](github-sandbox-runbook.md)**. Every `gh`
invocation is logged locally (request id, redacted argv, exit, duration —
never a token, never a body).

## Known limitations

- **WSL repos:** a Windows `gh`/`glab` can't see a `\\wsl.localhost\…`
  checkout, so source features degrade to "no provider" for WSL worktrees.
- **GitLab is validated live against gitlab.com, not yet against a self-hosted
  instance.** A supervised suite drives every read and write the adapter offers
  against a disposable private project, and the fixtures that need a signed-in
  account are captures from it — [`gitlab-sandbox-runbook.md`](gitlab-sandbox-runbook.md)
  records what it found and what one account cannot check (a self-hosted
  instance, a subgroup, a fork, protected branches and required approvals —
  `FOR-HUMAN.md`).
- **Other providers** (Bitbucket, Gitea, Azure DevOps…) are not covered; their
  hosts show as an unknown provider.
- **Native (no-CLI) sign-in:** a device-flow login + OS-keychain token — which
  would remove the CLI dependency — is a planned follow-up (see `FOR-DEV.md`).
- Sidebar-card change-request badges are filled by the launch pass and the
  poll's missing-first ordering, both bounded — with many worktrees, or on the
  Efficient profile, the last badges still arrive over several ticks.
