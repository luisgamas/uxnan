# GitLab sandbox — supervised live-run runbook

The GitLab adapter (`src-tauri/src/source/gitlab.rs`) is exercised **live**
against one disposable private project, `luisgamas/uxnan-gitlab-sandbox` on
gitlab.com. This is the procedure; what it found and what it could not check
is [*Validation status*](#validation-status) below.

## Safety model

- The **only** mutable target is `luisgamas/uxnan-gitlab-sandbox`, allowlisted
  as an exact string in `src-tauri/tests/gitlab_live.rs` and
  `scripts/gitlab/capture-sandbox.mjs`, and armed per run via
  `UXNAN_GITLAB_SANDBOX`, which must equal it exactly. Anything else —
  including the production monorepo's path — is refused by name with an
  explanation (the guard's three tests are *not* ignored, so they run in
  `cargo test`).
- The sandbox **self-identifies**: it must be `private` and carry the
  `uxnan-gitlab-sandbox` topic, re-read over the network before the first
  write of every test. A right name without the marker is refused.
- Every direct `glab` call the suite makes outside the production functions is
  built from `projects/<sandbox>/…` by one helper, so a typo cannot name another
  project. Everything else goes through the production functions.
- **No token is read, passed or printed**: `glab` owns the sign-in, exactly as in
  the app. For the suite's `git push` and for `glab repo clone` the suite hands
  git the signed-in session through the **environment of its child processes**
  (`GIT_CONFIG_*` selecting `glab auth git-credential`); no git config is
  written anywhere.
- All tests are `#[ignore]`: `cargo test` can never run them by accident.
- Every write is followed by a **re-read** through the production view; exit 0
  is never taken as success.

## Setup (once)

```bash
glab auth status                      # signed in to gitlab.com
glab api --hostname gitlab.com -X POST projects \
  -f name=uxnan-gitlab-sandbox -f path=uxnan-gitlab-sandbox \
  -f visibility=private -f initialize_with_readme=true -f default_branch=main \
  -f topics=uxnan-gitlab-sandbox \
  -f description="Disposable sandbox for Uxnan Desktop's GitLab adapter live validation."
```

Then push this `.gitlab-ci.yml` to `main` (a passing job, a failing job that is
allowed to fail, and a 2-minute sleep a pipeline can be cancelled during):

```yaml
stages: [check, slow]
hello:
  stage: check
  image: alpine:3
  script:
    - echo "uxnan sandbox hello"
    - echo "second line of the log"
allowed-to-fail:
  stage: check
  image: alpine:3
  allow_failure: true
  script:
    - echo "this job fails on purpose"
    - exit 1
slow:
  stage: slow
  image: alpine:3
  script:
    - echo "sleeping so a pipeline can be cancelled"
    - sleep 120
```

The project keeps GitLab's defaults (merge-commit method, no required
approvals, no required pipeline). The rebase test switches the merge method to
the semi-linear one for its own duration and restores it, even on a panic.

Shared runners worked on this account without extra verification. If a new
account's pipelines stay `pending` with a "needs identity verification"
reason, the pipeline test cannot pass until it is verified — record that rather
than skipping the test.

## Run

```bash
cd uxnandesktop/src-tauri
UXNAN_GITLAB_SANDBOX=luisgamas/uxnan-gitlab-sandbox \
  cargo test --test gitlab_live -- --ignored --nocapture --test-threads=1
```

Seven tests (about seven minutes, most of it waiting on GitLab):

| Test | What it proves |
|---|---|
| `gitlab_live_status_context_and_reads_resolve_the_sandbox` | sign-in status, host inventory, clone, context, branches, members, labels, pipeline list, merge-request list |
| `gitlab_live_issue_lifecycle_is_verified_remotely` | label, issue create (labeled, assigned), edit, comment, search, close, reopen, close; the timeline shows the state changes |
| `gitlab_live_mr_lifecycle_create_review_merge` | create, detail, diff, comment, inline discussion → review thread, review comment, approve, edit, close/reopen, policy, head-guarded squash merge; timeline events |
| `gitlab_live_stale_head_merge_is_refused` | the `sha` guard refuses a merge of a head that moved, and changes nothing |
| `gitlab_live_draft_refuses_merge_until_ready` | a draft cannot merge (with the reason), draft ⇄ ready, the merge after ready |
| `gitlab_live_rebase_brings_the_branch_up_to_date` | a branch behind its target reads as `BEHIND`, a rebase moves its head |
| `gitlab_live_pipelines_checks_logs_cancel_retry_and_auto_merge` | jobs as checks, the allowed-to-fail job, auto-merge arm/disarm, readable logs, cancel, retry of failed jobs, the whole-pipeline re-run refused |

Tests clean up after themselves: merge requests end merged or closed, their
branches are deleted. A panicking run can leave a merge request open and a
`feat/uxnan-live-*` branch; close and delete them by hand (the names carry the
run's epoch seconds).

## Seed data and the fixtures

`scripts/gitlab/capture-sandbox.mjs` freezes real, sanitized responses as
fixtures (`tests/fixtures/gitlab/`). It is read-only and scoped to the sandbox.
It reads from **seed data** the sandbox keeps open on purpose:

- **Merge request 1** (`seed/showcase`): a plain comment, two inline
  discussions on the diff (one replied to, one on a *removed* line), a resolved
  discussion, a ready toggle, an approval, and label add/remove events.
- **Merge request 2**: a merged request carrying close, reopen and merge
  events, a title change and a description change.
- **Merge request 12** (`seed/draft`): an open draft.

```bash
node scripts/gitlab/capture-sandbox.mjs --mr 1 --merged-mr 2 --draft-mr 12
```

Review the diff before committing: a changed fixture is a changed claim about
what GitLab sends. Public-project captures (merge request from a fork, nested
groups) come from `scripts/gitlab/capture-fixtures.mjs`, which needs no account.

## Validation status

Run on 2026-12-06 with `glab` 1.135.0 against gitlab.com.

**Validated live (7 of 7 live tests green)** — every read the dock needs and
every write the adapter offers except those listed below. The runs found seven
mismatches between the adapter and the real GitLab, all fixed with a test on
the captured payload:

1. **Close, reopen, merge and label changes are not notes.** The notes endpoint
   never lists them (they are `resource_state_events` / `resource_label_events`),
   so a merged merge request's timeline had no "merged". The timeline now reads
   all three.
2. **System notes can be HTML** (`<p>changed title from <code>…</code></p>`) and
   Markdown (`marked this merge request as **ready**`); the timeline showed them
   raw. They are now plain text, a title change is a `renamed` event and a draft
   toggle `ready_for_review` / `convert_to_draft`.
3. **`approved: true` with nobody approving.** A project with no approval rules
   reports every merge request as approved. A review decision now needs an
   actual approval.
4. **Job traces are not plain text.** A real trace carries the runner's
   timestamp + stream prefix on every line, ANSI colour sequences and the
   markers that fold sections in GitLab's web log. The pipeline log strips
   them.
5. **A refused merge says only `405 Method Not Allowed`.** The refusal is now
   explained from the merge request's own merge status ("it is still a draft —
   mark it ready first"). A stale head still reads GitLab's own `SHA does not
   match HEAD of source branch`.
6. **The timeline's "noted" rows showed the word "noted"** in front of the
   sentence; the verb is omitted for them.
7. **A burst of calls hits the free plan's rate limit** (`HTTP 429 … retry after
   2s`) and the adapter surfaced it as a failure. A short wait GitLab asks for is
   now waited out (twice at most); a long one (the per-minute window) is shown.

Facts the suite pins that the adapter now relies on:

- **Single-account approval:** GitLab *accepts* approving your own merge request
  when the project does not forbid it (this sandbox's defaults) — unlike GitHub,
  which refuses. `user_can_approve` reads `false` for the author regardless, so
  that field is not a usable gate.
- **A branch is `BEHIND` only under a fast-forward or semi-linear merge method.**
  With GitLab's default merge-commit method a target that moved on leaves the
  merge request `mergeable`; there is then nothing to update and the dock does
  not offer it. A rebase request works in either mode and lands asynchronously.
- **Issues' `web_url` is `/-/work_items/<n>`**, not `/-/issues/<n>`.
- **Draft state lives in the title** (`Draft: …`); the title is shown as GitLab
  holds it, so an in-place title edit cannot silently un-draft a request.
- **Auto-merge** ("merge when the pipeline succeeds") arms while a pipeline runs
  and reads back as `auto_merge_enabled`; disarming is verified.
- **A whole-pipeline re-run is unsupported** and says so; failed jobs retry.
- **Shared runners work** on this account: the sandbox's three-job pipeline
  runs in about 25 seconds, and a cancelled pipeline spends up to a minute in
  `canceling` (mapped to in-progress) before it settles.

**Not validated — needs something one account on gitlab.com cannot provide**
(`FOR-HUMAN.md` → *Self-hosted GitLab*):

- A self-hosted instance, with or without a separate SSH host (the adapter's
  host inventory is exercised against a modeled `glab auth status`).
- A project in a subgroup (nested-namespace paths are validated against a
  captured public project, not against writes).
- A merge request from a **fork** (reads are validated against a captured public
  fork request; creating one needs a second project, which the sandbox rules
  do not allow).
- Protected branches and required approvals / pipelines / discussion
  resolution (the merge policy reads them from the documented fields; the
  sandbox runs with none, so a blocked merge is validated only for the draft
  case).
- A second account approving (request changes does not exist on GitLab).
- Request reviewers (not implemented: needs a username → user-id lookup).
