//! CLI-contract tests: the **production `glab` layer** driven end to end through
//! a real child process — a scripted stand-in `glab` installed on `PATH` — with
//! no network and no account.
//!
//! The adapter's unit and fixture tests prove its mappers; this file proves
//! its runner: that `gitlab::mr_merge` & co. spawn `glab api` with the host
//! pinned, the project path encoded, user text sent as untyped fields, the
//! non-interactive environment set (TLS verification forced on, host-selecting
//! variables removed), and that glab's own stdout/stderr/exit come back as the
//! app's result.
//!
//! `PATH` (and `GITLAB_HOST`) are process-global, so every test serializes on
//! [`ENV_LOCK`] and restores the originals on drop. On Unix `PATH` is the shim
//! directory alone, so a real `glab` can never be reached.

// FOR-DEV: an ignored live suite against a signed-in GitLab sandbox (like
// `github_live.rs`) — `FOR-DEV.md` → GitLab, *Live validation*.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use uxnan_desktop_lib::error::AppError;
use uxnan_desktop_lib::source::{gitlab, remote, MergeOptions, RemoteRepository};

static ENV_LOCK: Mutex<()> = Mutex::new(());

/// Restores `PATH` and `GITLAB_HOST` when the test is done (or panics).
struct EnvGuard {
    path: Option<std::ffi::OsString>,
    host: Option<std::ffi::OsString>,
    _lock: MutexGuard<'static, ()>,
}

impl Drop for EnvGuard {
    fn drop(&mut self) {
        match &self.path {
            Some(p) => std::env::set_var("PATH", p),
            None => std::env::remove_var("PATH"),
        }
        match &self.host {
            Some(h) => std::env::set_var("GITLAB_HOST", h),
            None => std::env::remove_var("GITLAB_HOST"),
        }
    }
}

/// `PATH` = the shim dir (plus the Windows system dirs `cmd.exe` needs), and a
/// `GITLAB_HOST` the runner must strip.
fn use_shim(dir: &Path) -> EnvGuard {
    let lock = ENV_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let guard = EnvGuard {
        path: std::env::var_os("PATH"),
        host: std::env::var_os("GITLAB_HOST"),
        _lock: lock,
    };
    #[cfg_attr(not(windows), allow(unused_mut))]
    let mut parts: Vec<PathBuf> = vec![dir.to_path_buf()];
    #[cfg(windows)]
    {
        let root = std::env::var_os("SystemRoot")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
        parts.push(root.join("System32"));
        parts.push(root);
    }
    std::env::set_var("PATH", std::env::join_paths(parts).expect("paths join"));
    std::env::set_var("GITLAB_HOST", "wrong.example.invalid");
    guard
}

/// A `glab` stand-in that records argv and the variables under test, prints
/// the given stdout/stderr and exits with `code`.
fn write_shim(dir: &Path, stdout: &str, stderr: &str, code: i32) {
    std::fs::create_dir_all(dir).expect("shim dir");
    std::fs::write(dir.join("glab-stdout.txt"), stdout).expect("stdout file");
    std::fs::write(dir.join("glab-stderr.txt"), stderr).expect("stderr file");
    #[cfg(windows)]
    {
        let script = format!(
            "@echo off\r\n\
             echo %* > \"%~dp0glab-args.txt\"\r\n\
             echo NO_PROMPT=%GLAB_NO_PROMPT% TLS_SKIP=%GLAB_SKIP_TLS_VERIFY% HOST=[%GITLAB_HOST%] > \"%~dp0glab-env.txt\"\r\n\
             type \"%~dp0glab-stdout.txt\"\r\n\
             type \"%~dp0glab-stderr.txt\" 1>&2\r\n\
             exit /b {code}\r\n"
        );
        std::fs::write(dir.join("glab.cmd"), script).expect("glab.cmd");
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let script = format!(
            "#!/bin/sh\nd=\"{dir}\"\nprintf '%s ' \"$@\" > \"$d/glab-args.txt\"\n\
             printf 'NO_PROMPT=%s TLS_SKIP=%s HOST=[%s]' \"$GLAB_NO_PROMPT\" \"$GLAB_SKIP_TLS_VERIFY\" \"$GITLAB_HOST\" > \"$d/glab-env.txt\"\n\
             /bin/cat \"$d/glab-stdout.txt\"\n/bin/cat \"$d/glab-stderr.txt\" >&2\nexit {code}\n",
            dir = dir.display()
        );
        let path = dir.join("glab");
        std::fs::write(&path, script).expect("glab shim");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).expect("chmod");
    }
}

fn recorded(dir: &Path, file: &str) -> String {
    let text = std::fs::read_to_string(dir.join(file))
        .unwrap_or_default()
        .trim()
        .to_string();
    // On Windows the stand-in is a `.cmd`, and the standard library quotes an
    // argument holding `%` when it spawns one; the values are unchanged.
    if cfg!(windows) {
        text.replace('"', "")
    } else {
        text
    }
}

fn repo() -> RemoteRepository {
    remote::identity("gitlab.example.com", "group/sub/app")
}

fn fixture_payload(name: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../tests/fixtures/gitlab")
        .join(name);
    let wrapper: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&path).expect("fixture")).expect("json");
    wrapper["payload"].to_string()
}

#[tokio::test]
async fn a_merge_is_a_host_pinned_head_guarded_api_call() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let shim = tmp.path().join("bin");
    write_shim(&shim, r#"{"state":"merged"}"#, "", 0);
    let _guard = use_shim(&shim);

    let opts = MergeOptions {
        method: "merge".into(),
        delete_branch: true,
        auto: false,
        admin: false,
        match_head_commit: Some("abc123".into()),
    };
    gitlab::mr_merge(&repo(), "7", opts).await.expect("merged");

    assert_eq!(
        recorded(&shim, "glab-args.txt"),
        "api --hostname gitlab.example.com --method PUT \
         projects/group%2Fsub%2Fapp/merge_requests/7/merge \
         -f sha=abc123 -F squash=false -F should_remove_source_branch=true"
    );
    // Non-interactive, TLS forced on, and the host variable stripped.
    assert_eq!(
        recorded(&shim, "glab-env.txt"),
        "NO_PROMPT=true TLS_SKIP=false HOST=[]"
    );
}

#[tokio::test]
async fn a_merge_without_its_head_commit_never_spawns() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let shim = tmp.path().join("bin");
    write_shim(&shim, "", "", 0);
    let _guard = use_shim(&shim);

    let opts = MergeOptions {
        method: "merge".into(),
        delete_branch: false,
        auto: false,
        admin: false,
        match_head_commit: None,
    };
    let result = gitlab::mr_merge(&repo(), "7", opts).await;
    assert!(matches!(result, Err(AppError::Invalid(_))), "{result:?}");
    assert!(!shim.join("glab-args.txt").exists(), "nothing ran");
}

#[tokio::test]
async fn glabs_own_error_is_surfaced_verbatim() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let shim = tmp.path().join("bin");
    write_shim(
        &shim,
        r#"{"message":"404 Not found"}"#,
        "glab: 404 Not Found (HTTP 404)",
        1,
    );
    let _guard = use_shim(&shim);

    match gitlab::mr_view(&repo(), "999").await {
        Err(AppError::Source(msg)) => assert!(msg.contains("HTTP 404"), "{msg}"),
        other => panic!("expected AppError::Source, got {other:?}"),
    }
}

#[tokio::test]
async fn a_captured_list_flows_through_the_runner() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let shim = tmp.path().join("bin");
    write_shim(&shim, &fixture_payload("mr-list.json"), "", 0);
    let _guard = use_shim(&shim);

    let items = gitlab::mr_list(&repo(), "all", Some("fix it"), 5)
        .await
        .expect("listed");
    assert!(!items.is_empty());
    let args = recorded(&shim, "glab-args.txt");
    assert!(
        args.ends_with(
            "--method GET projects/group%2Fsub%2Fapp/merge_requests?state=all&per_page=5\
             &order_by=updated_at&search=fix%20it"
        ),
        "{args}"
    );
}

#[tokio::test]
async fn status_reads_the_json_even_when_glab_exits_non_zero() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let shim = tmp.path().join("bin");
    // glab exits 1 when any configured instance fails, with the JSON intact.
    let out = r#"{"hosts":[
        {"host":"gitlab.com","state":"error","error":"401","api_endpoint":"","graphql_endpoint":""},
        {"host":"gitlab.example.com","state":"success","user":"ana","ssh_host":"ssh.example.com","api_endpoint":"","graphql_endpoint":""}
    ]}"#;
    write_shim(&shim, out, "", 1);
    let _guard = use_shim(&shim);

    let status = gitlab::status().await;
    assert!(status.cli_installed && status.authenticated);
    assert_eq!(status.login.as_deref(), Some("ana"));
    assert_eq!(status.hosts, vec!["gitlab.example.com".to_string()]);
    assert_eq!(
        recorded(&shim, "glab-args.txt"),
        "auth status --all --output json"
    );
    let inventory = gitlab::host_inventory().await;
    assert!(inventory.contains(&("ssh.example.com".into(), "gitlab.example.com".into())));
}

#[tokio::test]
async fn a_missing_glab_reads_as_not_installed() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let empty = tmp.path().join("empty");
    std::fs::create_dir_all(&empty).expect("dir");
    let _guard = use_shim(&empty);

    let status = gitlab::status().await;
    assert!(!status.cli_installed && !status.authenticated);
    assert!(status.message.unwrap_or_default().contains("glab"));
    assert!(gitlab::host_inventory().await.is_empty());
}
