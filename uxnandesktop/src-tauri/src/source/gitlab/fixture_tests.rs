//! Contract tests: the GitLab adapter's mappers against fixtures under
//! `tests/fixtures/gitlab/`.
//!
//! Three kinds of fixture, and the tests say which they lean on:
//! - **Public captures** — the real body GitLab returned for the same endpoint
//!   the adapter calls, from a public project with nested groups on gitlab.com
//!   (`scripts/gitlab/capture-fixtures.mjs` records each one's endpoint and
//!   date). They prove field names, nesting and real-world quirks: a merge
//!   request from a fork, a pipeline whose head lives in the fork's project,
//!   a deleted file in a diff, a failed job next to one allowed to fail.
//! - **Sandbox captures** — endpoints GitLab answers only to a signed-in
//!   account (notes, discussions, approvals, labels, members, job traces,
//!   resource events, `glab auth status`), captured from the sandbox project
//!   by `scripts/gitlab/capture-sandbox.mjs` (`capturedFrom` says which).
//! - **Modeled** (`"modeled": true`) — only what a single account on
//!   gitlab.com cannot produce: a `glab auth status` listing a self-hosted
//!   instance with a separate SSH host and a host that failed to sign in.
//!   Written from the CLI's documented shape; a self-hosted capture would
//!   replace it.
//!
//! No network, no `glab`: the fixtures are files.
//!
//! FOR-HUMAN: a self-hosted GitLab signed in to `glab` (and a subgroup + fork
//! on gitlab.com) to capture what one account on gitlab.com cannot — see
//! `uxnandesktop/FOR-HUMAN.md` → *Self-hosted GitLab*. Config: none in the repo
//! (`glab` keeps the sign-in).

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
fn only_the_multi_host_status_is_modeled_and_every_other_fixture_is_a_capture() {
    assert_eq!(
        wrapper("auth-status-multi-host.json")["modeled"],
        true,
        "a self-hosted listing cannot be captured with one gitlab.com account"
    );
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
    for name in [
        "mr-notes.json",
        "mr-discussions.json",
        "mr-approvals-sandbox.json",
        "mr-view-sandbox.json",
        "mr-view-draft.json",
        "mr-merged-notes.json",
        "mr-state-events.json",
        "mr-label-events.json",
        "labels.json",
        "members.json",
        "job-trace.json",
        "job-trace-passed.json",
    ] {
        let w = wrapper(name);
        assert!(w.get("modeled").is_none(), "{name} is a capture");
        assert_eq!(
            w["capturedFrom"], "luisgamas/uxnan-gitlab-sandbox",
            "{name}"
        );
        assert!(
            w["capturedWith"].as_str().unwrap().starts_with(
                "glab api --hostname gitlab.com projects/luisgamas%2Fuxnan-gitlab-sandbox"
            ),
            "{name}"
        );
    }
    let status = wrapper("auth-status-signed-in.json");
    assert!(status.get("modeled").is_none());
    assert_eq!(
        status["capturedWith"],
        "glab auth status --all --output json"
    );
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
    assert_eq!(
        detail.comments.len(),
        5,
        "inline notes are comments, system notes are not"
    );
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
}

#[test]
fn a_real_job_trace_reads_as_plain_text() {
    let raw = fixture_text("job-trace.json");
    // What GitLab really sends: a timestamp + stream prefix on every line,
    // colour sequences, and collapsible-section markers.
    assert!(raw.contains('\u{1b}'), "the capture is raw");
    assert!(raw.contains("section_start:"));
    assert!(raw.starts_with("20"), "timestamped: {:?}", &raw[..20]);

    let clean = clean_trace(&raw);
    assert!(!clean.contains('\u{1b}'), "no escape sequences survive");
    assert!(!clean.contains("section_start:") && !clean.contains("section_end:"));
    assert!(
        !clean.contains("00O"),
        "no stream prefix survives:\n{clean}"
    );
    assert!(
        !clean
            .lines()
            .any(|l| l.starts_with("20") && l.contains("Z ")),
        "no timestamp survives:\n{clean}"
    );
    assert!(
        clean.contains("$ echo \"this job fails on purpose\""),
        "{clean}"
    );
    assert!(clean.contains("this job fails on purpose"));
    assert!(clean.contains("ERROR: Job failed: exit code 1"), "{clean}");
    assert!(clean.contains("Preparing environment"), "{clean}");
    assert!(!clean.contains("\n\n\n"), "no runs of blank lines");

    let passed = clean_trace(&fixture_text("job-trace-passed.json"));
    assert!(passed.contains("uxnan sandbox hello"), "{passed}");
    assert!(passed.contains("Job succeeded"), "{passed}");

    // The whole log: header, then the cleaned job log.
    let log = assemble_log(&[("== hello (check) — success ==".to_string(), passed)]);
    assert!(log.starts_with("== hello (check) — success ==\n"));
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
    assert_eq!(
        detail.comments.len(),
        5,
        "every non-system note is a comment"
    );
}

#[test]
fn real_notes_map_to_timeline_and_conversation_comments() {
    let notes = fixture("mr-notes.json");
    let timeline = timeline_from_notes(&notes);
    let kinds: Vec<&str> = timeline.iter().map(|e| e.event.as_str()).collect();
    assert_eq!(
        kinds,
        [
            "commented",
            "commented",
            "commented",
            "commented",
            "commented",
            "ready_for_review",
            "reviewed"
        ]
    );
    assert_eq!(
        timeline[0].body.as_deref(),
        Some("A plain conversation comment on the showcase MR.")
    );
    assert_eq!(timeline[6].state.as_deref(), Some("APPROVED"));
    // Inline (diff) notes are conversation comments too.
    assert_eq!(comments_from_notes(&notes).len(), 5);

    // A merged request's own notes: the title change arrives as HTML.
    let merged = timeline_from_notes(&fixture("mr-merged-notes.json"));
    let renamed = merged.iter().find(|e| e.event == "renamed").unwrap();
    assert!(renamed.subject.as_deref().unwrap().ends_with("(edited)"));
    assert!(!renamed.subject.as_deref().unwrap().contains('<'));
    let noted: Vec<&str> = merged
        .iter()
        .filter(|e| e.event == "noted")
        .filter_map(|e| e.subject.as_deref())
        .collect();
    assert_eq!(noted.len(), 2);
    assert_eq!(noted[0], "changed the description");
    assert!(noted[1].starts_with("mentioned in commit "));
    assert!(merged.iter().all(|e| e
        .subject
        .as_deref()
        .is_none_or(|s| !s.contains('<') && !s.contains("**"))));
}

#[test]
fn real_resource_events_carry_close_reopen_merge_and_label_changes() {
    // GitLab keeps these out of the notes: the notes fixture of the same
    // merge request has no `closed` / `reopened` / `merged` note at all.
    let merged_notes = timeline_from_notes(&fixture("mr-merged-notes.json"));
    assert!(!merged_notes
        .iter()
        .any(|e| matches!(e.event.as_str(), "closed" | "reopened" | "merged")));

    let events = timeline_from_resource_events(
        &fixture("mr-state-events.json"),
        &fixture("mr-label-events.json"),
    );
    let kinds: Vec<&str> = events.iter().map(|e| e.event.as_str()).collect();
    assert_eq!(
        kinds,
        [
            "closed",
            "reopened",
            "merged",
            "labeled",
            "labeled",
            "unlabeled"
        ]
    );
    assert!(events
        .iter()
        .all(|e| e.actor.is_some() && e.created_at.is_some()));
    let labeled = &events[3];
    assert_eq!(labeled.label.as_deref(), Some("bug"));
    assert_eq!(labeled.label_color.as_deref(), Some("d9534f"), "no '#'");
    assert_eq!(events[5].label.as_deref(), Some("bug"));
}

#[test]
fn real_discussions_map_to_unresolved_threads() {
    let url = "https://gitlab.com/g/app/-/merge_requests/1";
    let threads = review_threads_from_discussions(&fixture("mr-discussions.json"), url);
    // Four discussions in the capture: a plain comment and the system notes
    // are not threads, the resolved nit is left out.
    assert_eq!(threads.len(), 2, "{threads:?}");
    assert_eq!(threads[0].path.as_deref(), Some("src/notes.txt"));
    assert_eq!(threads[0].line, Some(2));
    assert_eq!(threads[0].comments.len(), 2);
    assert_eq!(threads[0].comments[1].body, "Reply: yes, expanded it.");
    assert_eq!(
        threads[0].url.as_deref(),
        Some(&*format!("{url}#note_4409225384"))
    );
    // A comment on a removed line anchors to the old line.
    assert_eq!(threads[1].path.as_deref(), Some("README.md"));
    assert_eq!(threads[1].line, Some(5));
    assert!(!threads[1].outdated);
}

#[test]
fn a_merge_request_nobody_approved_is_not_approved_even_when_gitlab_says_so() {
    // The real response of a project with no approval rules: GitLab says
    // `approved: true` with `approvals_required: 0`, whoever approved.
    let approved = fixture("mr-approvals-sandbox.json");
    assert_eq!(approved["approved"], true);
    assert_eq!(approved["approvals_required"], 0);
    assert_eq!(reviews_from_approvals(&approved).len(), 1);

    let mut nobody = approved.clone();
    nobody["approved_by"] = serde_json::json!([]);
    let mr = fixture("mr-view-sandbox.json");
    let detail = |approvals: &Value| {
        mr_detail_from_parts(MrParts {
            mr: &mr,
            diffs: &[],
            jobs: &Value::Null,
            approvals,
            notes: &Value::Null,
            commits: &Value::Null,
        })
    };
    assert_eq!(
        detail(&approved).review_decision.as_deref(),
        Some("APPROVED")
    );
    assert_eq!(detail(&nobody).review_decision, None);
}

#[test]
fn a_real_draft_is_a_draft_and_blocks_the_merge_with_a_reason() {
    let mr = fixture("mr-view-draft.json");
    let summary = mr_summary_from_json(&mr);
    assert!(summary.is_draft);
    assert!(
        summary.title.starts_with("Draft: "),
        "the title is GitLab's"
    );
    let state = merge_state_from(&mr);
    assert_eq!(state.status, "DRAFT");
    assert_eq!(
        merge_block_reason(mr["detailed_merge_status"].as_str().unwrap()),
        Some("it is still a draft — mark it ready first")
    );

    let ready = fixture("mr-view-sandbox.json");
    assert!(!mr_summary_from_json(&ready).is_draft);
    assert_eq!(merge_block_reason("mergeable"), None);
}

#[test]
fn real_labels_and_members() {
    let labels = labels_from_json(&fixture("labels.json"));
    assert_eq!(labels.len(), 2);
    assert_eq!(labels[0].name, "bug");
    assert_eq!(labels[0].color, "d9534f", "the '#' is stripped");
    let members = members_from_json(&fixture("members.json"));
    assert_eq!(members.len(), 1, "the owner is the one active member");
    assert_eq!(members[0].0, "luisgamas");
}

#[test]
fn auth_status_real_signed_out_signed_in_and_modeled_multi_host() {
    let out = parse_auth_status_json(&fixture_text("auth-status-signed-out.json")).unwrap();
    assert!(out.iter().all(|i| !i.signed_in));
    let status = status_from_instances(true, &out);
    assert!(!status.authenticated);
    assert!(inventory_from_instances(&out).is_empty());

    let real = parse_auth_status_json(&fixture_text("auth-status-signed-in.json")).unwrap();
    assert_eq!(real.len(), 1);
    let status = status_from_instances(true, &real);
    assert!(status.authenticated);
    assert_eq!(status.host.as_deref(), Some("gitlab.com"));
    assert_eq!(status.login.as_deref(), Some("luisgamas"));
    assert_eq!(
        inventory_from_instances(&real),
        vec![("gitlab.com".to_string(), "gitlab.com".to_string())]
    );

    let signed = parse_auth_status_json(&fixture_text("auth-status-multi-host.json")).unwrap();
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
