//! Contract tests: the GitLab adapter's mappers against fixtures under
//! `tests/fixtures/gitlab/`.
//!
//! Two kinds of fixture, and the tests say which they lean on:
//! - **Captured** — the real body GitLab returned for the same endpoint the
//!   adapter calls, from a public project with nested groups on gitlab.com
//!   (`scripts/gitlab/capture-fixtures.mjs` records each one's endpoint and
//!   date). They prove field names, nesting and real-world quirks: a merge
//!   request from a fork, a pipeline whose head lives in the fork's project,
//!   a deleted file in a diff, a failed job next to one allowed to fail.
//! - **Modeled** (`"modeled": true`) — endpoints GitLab answers only for a
//!   signed-in account (notes, discussions, labels, members, job logs, a
//!   signed-in `glab auth status`), written from the API documentation. They
//!   pin the mapping; a signed-in capture must still confirm them.
//!
//! No network, no `glab`: the fixtures are files.
//!
//! FOR-HUMAN: a GitLab sandbox and a signed-in `glab` (gitlab.com, ideally also a
//! self-hosted instance) to re-capture the modeled fixtures and run the writes
//! live — see `uxnandesktop/FOR-HUMAN.md` → *GitLab sandbox*. Config: none in
//! the repo (`glab` keeps the sign-in).

use super::*;

fn wrapper(name: &str) -> Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("tests")
        .join("fixtures")
        .join("gitlab")
        .join(name);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|e| panic!("cannot read fixture {}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("fixture {name} is not JSON: {e}"))
}

fn fixture(name: &str) -> Value {
    wrapper(name)
        .get("payload")
        .cloned()
        .unwrap_or_else(|| panic!("fixture {name} has no payload"))
}

fn fixture_text(name: &str) -> String {
    wrapper(name)
        .get("payloadText")
        .and_then(Value::as_str)
        .unwrap_or_else(|| panic!("fixture {name} has no payloadText"))
        .to_string()
}

fn rows(v: &Value) -> Vec<Value> {
    v.as_array().cloned().unwrap_or_default()
}

/// The captured project, as the adapter would identify it.
fn captured_repo() -> RemoteRepository {
    let project = fixture("project.json");
    let path = project["path_with_namespace"].as_str().unwrap();
    super::super::remote::identity("gitlab.com", path)
}

#[test]
fn modeled_fixtures_are_labeled_and_captures_are_not() {
    for name in [
        "mr-notes.json",
        "mr-discussions.json",
        "labels.json",
        "members.json",
        "job-trace.json",
        "auth-status-signed-in.json",
    ] {
        assert_eq!(
            wrapper(name)["modeled"],
            true,
            "{name} must say it is modeled"
        );
    }
    for name in [
        "project.json",
        "mr-list.json",
        "mr-view-5042.json",
        "pipeline-list.json",
    ] {
        let w = wrapper(name);
        assert!(w.get("modeled").is_none(), "{name} is a capture");
        assert!(w["capturedWith"]
            .as_str()
            .unwrap()
            .starts_with("glab api --hostname gitlab.com projects/"));
    }
}

#[test]
fn the_captured_project_lives_in_nested_groups() {
    let repo = captured_repo();
    assert!(repo.namespace.contains('/'), "{}", repo.namespace);
    assert_eq!(
        project_endpoint(&repo),
        format!("projects/{}", repo.full_path.replace('/', "%2F"))
    );
    // A public read carries the default branch but not the members-only merge
    // settings: the policy must say it does not know.
    let project = fixture("project.json");
    assert_eq!(project["default_branch"], "main");
    let policy = merge_policy_from(&project, &fixture("mr-approvals-5042.json"), true);
    assert!(!policy.known);
    assert!(!policy.auto_merge_allowed && !policy.can_administer);
}

#[test]
fn merge_request_list_maps_every_row() {
    let list = rows(&fixture("mr-list.json"));
    assert!(!list.is_empty());
    let items: Vec<ChangeRequestListItem> = list.iter().map(mr_list_item_from_json).collect();
    for (raw, item) in list.iter().zip(&items) {
        assert_eq!(item.number, raw["iid"].as_u64().unwrap());
        assert!(item.url.contains("/-/merge_requests/"));
        assert!(matches!(item.state.as_str(), "OPEN" | "CLOSED" | "MERGED"));
        assert!(item.author.is_some());
        assert!(item.head_branch.is_some() && item.base_branch.is_some());
        // Lists carry no pipeline: no per-row CI is invented.
        assert_eq!(item.checks_summary.state, "none");
    }
}

#[test]
fn merge_request_detail_assembles_from_real_parts() {
    let mr = fixture("mr-view-5042.json");
    let diffs = rows(&fixture("mr-diffs-5042.json"));
    let jobs = fixture("mr-head-pipeline-jobs-5042.json");
    let approvals = fixture("mr-approvals-5042.json");
    let notes = fixture("mr-notes.json");
    let detail = mr_detail_from_parts(MrParts {
        mr: &mr,
        diffs: &diffs,
        jobs: &jobs,
        approvals: &approvals,
        notes: &notes,
        commits: &Value::Null,
    });
    assert_eq!(detail.number, 5042);
    assert_eq!(detail.state, "OPEN");
    assert_eq!(detail.body, "(redacted)");
    assert_eq!(detail.changed_files, diffs.len() as u64);
    assert_eq!(
        detail.additions,
        detail.files.iter().map(|f| f.additions).sum::<u64>()
    );
    assert!(detail.additions > 0 && detail.deletions > 0);
    // The head pipeline failed on a job that is not allowed to fail.
    assert_eq!(detail.checks_summary.state, "failure");
    assert!(detail
        .checks
        .iter()
        .any(|c| c.bucket == "fail" && c.workflow.is_some()));
    assert_eq!(detail.comments.len(), 1, "system notes are not comments");
    assert!(detail.merge_state_status.is_some());
}

#[test]
fn a_fork_merge_request_runs_its_pipeline_in_the_fork() {
    let mr = fixture("mr-view-5042.json");
    assert_ne!(mr["source_project_id"], mr["target_project_id"]);
    assert_eq!(mr["head_pipeline"]["project_id"], mr["source_project_id"]);
    let summary = mr_summary_from_json(&mr);
    assert_eq!(summary.checks.state, "failure");
    assert_eq!(summary.number, 5042);
}

#[test]
fn checkout_of_the_captured_fork_tracks_the_fork() {
    let mr = fixture("mr-view-5042.json");
    let source = fixture("mr-source-project.json");
    let s = checkout_source_from(&mr, Some(&source), "git@gitlab.com:x/y.git", "gitlab.com");
    let path = source["path_with_namespace"].as_str().unwrap();
    assert_eq!(s.head_branch, mr["source_branch"].as_str().unwrap());
    assert_eq!(s.fork_url, Some(format!("git@gitlab.com:{path}.git")));
    assert!(!s.fork_owner.unwrap().contains('/'));
    assert_eq!(s.can_push, mr["allow_collaboration"].as_bool().unwrap());
}

#[test]
fn diffs_rebuild_into_a_unified_diff_the_viewer_splits() {
    let diffs = rows(&fixture("mr-diffs-5042.json"));
    let unified = unified_diff(&diffs);
    assert_eq!(unified.matches("diff --git a/").count(), diffs.len());
    // The capture includes a deleted and an added file.
    assert!(unified.contains("+++ /dev/null"));
    assert!(unified.contains("--- /dev/null"));
    for d in &diffs {
        assert!(unified.contains(&format!("b/{}", d["new_path"].as_str().unwrap())));
    }
}

#[test]
fn approvals_become_reviews_and_rules_reach_the_policy() {
    let approvals = fixture("mr-approvals-5042.json");
    let reviews = reviews_from_approvals(&approvals);
    assert_eq!(
        reviews.len(),
        approvals["approved_by"].as_array().map_or(0, Vec::len)
    );
    let required = approvals["approvals_required"].as_u64().unwrap_or(0);
    let policy = merge_policy_from(&Value::Null, &approvals, false);
    assert_eq!(policy.required_approvals, required);
}

#[test]
fn branch_lookup_capture_is_an_open_merge_request() {
    let list = rows(&fixture("mr-for-branch.json"));
    assert_eq!(list.len(), 1);
    let summary = mr_summary_from_json(&list[0]);
    assert_eq!(summary.state, "OPEN");
}

#[test]
fn pipelines_map_status_and_reference() {
    let list = rows(&fixture("pipeline-list.json"));
    assert!(!list.is_empty());
    for raw in &list {
        let run = pipeline_from_json(raw);
        assert_eq!(run.id, raw["id"].as_u64().unwrap());
        assert!(run.url.contains("/-/pipelines/"));
        assert_eq!(run.branch.as_deref(), raw["ref"].as_str());
        assert!(matches!(
            run.status.as_str(),
            "queued" | "in_progress" | "completed"
        ));
        if run.status == "completed" {
            assert!(run.conclusion.is_some());
        }
        assert!(!run.title.is_empty());
    }
}

#[test]
fn a_failed_pipelines_log_reads_only_jobs_that_may_not_fail() {
    let jobs = fixture("pipeline-jobs-3158620995.json");
    let failed = log_jobs(&jobs, true);
    assert!(!failed.is_empty());
    for (_, header) in &failed {
        assert!(header.ends_with("— failed =="), "{header}");
    }
    // A canceled job that is allowed to fail is a skip, not a failure.
    let checks = checks_from_jobs(&jobs);
    assert_eq!(summarize(&checks).state, "failure");
    assert!(log_jobs(&jobs, false).len() <= 20);
    let log = assemble_log(&[(failed[0].1.clone(), fixture_text("job-trace.json"))]);
    assert!(log.contains("earlier lines omitted"));
    assert!(log.contains("ERROR: Job failed: exit code 1"));
}

#[test]
fn issues_map_from_a_real_tracker() {
    let list = rows(&fixture("issue-list.json"));
    assert!(!list.is_empty());
    for raw in &list {
        let item = issue_list_item_from_json(raw);
        assert_eq!(item.number, raw["iid"].as_u64().unwrap());
        assert!(item.url.contains("/-/issues/") || item.url.contains("/-/work_items/"));
        assert_eq!(item.comments, raw["user_notes_count"].as_u64().unwrap());
        assert_eq!(item.labels.len(), raw["labels"].as_array().unwrap().len());
    }
    let detail = issue_detail_from_json(&fixture("issue-view.json"), &fixture("mr-notes.json"));
    assert!(detail.number > 0 && !detail.title.is_empty());
    assert_eq!(detail.body, "(redacted)");
    assert_eq!(detail.comments.len(), 1);
}

#[test]
fn modeled_notes_and_discussions_map_to_timeline_and_threads() {
    let timeline = timeline_from_notes(&fixture("mr-notes.json"));
    let kinds: Vec<&str> = timeline.iter().map(|e| e.event.as_str()).collect();
    assert_eq!(kinds, ["noted", "commented", "reviewed", "noted"]);
    assert_eq!(timeline[0].subject.as_deref(), Some("added 1 commit"));

    let url = "https://gitlab.com/g/app/-/merge_requests/5042";
    let threads = review_threads_from_discussions(&fixture("mr-discussions.json"), url);
    // Resolved and unanchored discussions are left out.
    assert_eq!(threads.len(), 2);
    assert_eq!(threads[0].line, Some(3));
    assert_eq!(threads[0].comments.len(), 2);
    assert_eq!(
        threads[0].url.as_deref(),
        Some(&*format!("{url}#note_4001"))
    );
    // A comment on a removed line anchors to the old line.
    assert_eq!(threads[1].line, Some(2));
}

#[test]
fn modeled_labels_and_members() {
    let labels = labels_from_json(&fixture("labels.json"));
    assert_eq!(labels[0].color, "d9534f");
    let members = members_from_json(&fixture("members.json"));
    assert_eq!(members.len(), 2, "blocked members are not assignable");
}

#[test]
fn auth_status_real_signed_out_and_modeled_signed_in() {
    let out = parse_auth_status_json(&fixture_text("auth-status-signed-out.json")).unwrap();
    assert!(out.iter().all(|i| !i.signed_in));
    let status = status_from_instances(true, &out);
    assert!(!status.authenticated);
    assert!(inventory_from_instances(&out).is_empty());

    let signed = parse_auth_status_json(&fixture_text("auth-status-signed-in.json")).unwrap();
    let status = status_from_instances(true, &signed);
    assert!(status.authenticated);
    assert_eq!(status.host.as_deref(), Some("gitlab.com"));
    assert_eq!(status.hosts.len(), 2);
    let inventory = inventory_from_instances(&signed);
    assert!(inventory.contains(&(
        "ssh.gitlab.example.com".to_string(),
        "gitlab.example.com".to_string()
    )));
    assert!(!inventory.iter().any(|(h, _)| h == "git.other.example"));
}
