//! The one runner every provider CLI (`gh`, `glab`) goes through.
//!
//! The CLI owns the credentials: Uxnan never reads, passes or stores a token.
//! This choke point gives every invocation the same guarantees — a
//! non-interactive environment, a hard timeout, and one sanitized log line per
//! call (a request id, the redacted argv, the exit code and the duration;
//! never a token, never stdout, never a body).

use std::time::Duration;

use crate::error::AppError;

/// Hard timeout for an API-shaped call: generous for a slow diff or log, but
/// bounded so the UI never hangs on a stalled call.
pub const CLI_TIMEOUT: Duration = Duration::from_secs(60);

/// Monotonic id for correlating one invocation's log lines. Content-free.
static REQUEST_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Flags whose *value* is user-authored text (a body, a title, an API field).
/// Their values are redacted from every log line.
const PRIVATE_VALUE_FLAGS: [&str; 9] = [
    "--body",
    "-b",
    "--title",
    "-t",
    "--field",
    "-f",
    "-F",
    "--raw-field",
    "--input",
];

/// Prefixes of provider tokens (GitHub `ghp_…`/`github_pat_…`, GitLab
/// `glpat-…` and its siblings).
const TOKEN_PREFIXES: [&str; 13] = [
    "ghp_",
    "gho_",
    "ghu_",
    "ghs_",
    "ghr_",
    "github_pat_",
    "glpat-",
    "gloas-",
    "gldt-",
    "glrt-",
    "glcbt-",
    "glptt-",
    "glsoat-",
];

/// Replace token-shaped substrings so a log line can never carry a
/// credential. Uxnan never *passes* one — but a scrubber that relies on that
/// is a scrubber that eventually logs one. Pure.
pub fn scrub_secrets(text: &str) -> String {
    fn find_token(text: &str) -> Option<(usize, usize)> {
        let mut best: Option<(usize, usize)> = None;
        for prefix in TOKEN_PREFIXES {
            let mut from = 0;
            while let Some(rel) = text[from..].find(prefix) {
                let start = from + rel;
                let body = start + prefix.len();
                let tail = &text.as_bytes()[body..];
                let mut n = 0;
                while n < tail.len()
                    && (tail[n].is_ascii_alphanumeric() || tail[n] == b'_' || tail[n] == b'-')
                {
                    n += 1;
                }
                if n >= 16 {
                    let candidate = (start, body + n);
                    match best {
                        Some((s, _)) if s <= candidate.0 => {}
                        _ => best = Some(candidate),
                    }
                    break;
                }
                from = body;
            }
        }
        best
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some((start, end)) = find_token(rest) {
        out.push_str(&rest[..start]);
        out.push_str("<token>");
        rest = &rest[end..];
    }
    out.push_str(rest);
    out
}

/// Render an argv for a log line: values of [`PRIVATE_VALUE_FLAGS`] redacted,
/// anything token-shaped scrubbed. Pure.
pub fn redact_args_for_log(args: &[&str]) -> String {
    let mut out: Vec<String> = Vec::with_capacity(args.len());
    let mut redact_next = false;
    for arg in args {
        if redact_next {
            out.push("<redacted>".to_string());
            redact_next = false;
            continue;
        }
        if PRIVATE_VALUE_FLAGS.contains(arg) {
            out.push((*arg).to_string());
            redact_next = true;
            continue;
        }
        if let Some((flag, _)) = arg.split_once('=') {
            if PRIVATE_VALUE_FLAGS.contains(&flag) {
                out.push(format!("{flag}=<redacted>"));
                continue;
            }
        }
        out.push(scrub_secrets(arg));
    }
    out.join(" ")
}

/// One provider CLI: its executable name and the environment that keeps it
/// non-interactive.
pub struct Cli {
    /// Executable name (`gh`, `glab`).
    pub program: &'static str,
    /// Variables set on every invocation.
    pub env: &'static [(&'static str, &'static str)],
    /// Variables removed from every invocation (ones that would weaken TLS or
    /// make the CLI prompt).
    pub env_remove: &'static [&'static str],
}

impl Cli {
    /// Whether the CLI is installed and resolvable on `PATH`.
    pub fn installed(&self) -> bool {
        crate::which::is_command_available(self.program)
    }

    /// Resolve the executable the way [`Self::installed`] does (PATH walk
    /// honoring `PATHEXT`), so on Windows a `.cmd` shim that passes the probe
    /// also spawns.
    fn resolve(&self) -> std::path::PathBuf {
        crate::which::resolve(self.program)
            .unwrap_or_else(|| std::path::PathBuf::from(self.program))
    }

    /// Spawn the CLI (windowless on Windows) and capture its output, whatever
    /// the exit status.
    pub async fn raw(
        &self,
        dir: Option<&str>,
        args: &[&str],
        timeout: Duration,
    ) -> Result<std::process::Output, AppError> {
        let id = REQUEST_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
        let tag = self.program;
        let mut cmd = crate::winproc::command(self.resolve());
        if let Some(dir) = dir {
            cmd.current_dir(dir);
        }
        for (k, v) in self.env {
            cmd.env(k, v);
        }
        for k in self.env_remove {
            cmd.env_remove(k);
        }
        cmd.kill_on_drop(true);
        cmd.args(args);
        let argv = redact_args_for_log(args);
        let started = std::time::Instant::now();
        let output = match tokio::time::timeout(timeout, cmd.output()).await {
            Ok(Ok(output)) => output,
            Ok(Err(e)) => {
                eprintln!("[uxnan-desktop] {tag}#{id} {argv} → spawn failed: {e}");
                return Err(AppError::Source(e.to_string()));
            }
            Err(_) => {
                eprintln!(
                    "[uxnan-desktop] {tag}#{id} {argv} → timed out after {}s",
                    timeout.as_secs()
                );
                return Err(AppError::Source(format!(
                    "{tag} timed out after {}s",
                    timeout.as_secs()
                )));
            }
        };
        let ms = started.elapsed().as_millis();
        let code = output
            .status
            .code()
            .map(|c| c.to_string())
            .unwrap_or_else(|| "?".to_string());
        if output.status.success() {
            eprintln!("[uxnan-desktop] {tag}#{id} {argv} → exit {code} in {ms} ms");
        } else {
            let first = String::from_utf8_lossy(&output.stderr);
            let first = scrub_secrets(first.lines().next().unwrap_or("").trim());
            eprintln!("[uxnan-desktop] {tag}#{id} {argv} → exit {code} in {ms} ms: {first}");
        }
        Ok(output)
    }

    /// Run the CLI, returning trimmed stdout on success; a non-zero exit is
    /// [`AppError::Source`] carrying the CLI's own stderr, verbatim.
    pub async fn run(
        &self,
        dir: Option<&str>,
        args: &[&str],
        timeout: Duration,
    ) -> Result<String, AppError> {
        let output = self.raw(dir, args, timeout).await?;
        output_text(self.program, output)
    }

    /// Run the CLI and parse stdout as JSON.
    pub async fn json(
        &self,
        dir: Option<&str>,
        args: &[&str],
    ) -> Result<serde_json::Value, AppError> {
        let out = self.run(dir, args, CLI_TIMEOUT).await?;
        serde_json::from_str(&out)
            .map_err(|e| AppError::Source(format!("invalid {} JSON: {e}", self.program)))
    }
}

/// A finished invocation's stdout, or its stderr as the error. Pure.
pub fn output_text(program: &str, output: std::process::Output) -> Result<String, AppError> {
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let msg = if stderr.is_empty() {
            format!("{program} exited with status {}", output.status)
        } else {
            stderr
        };
        return Err(AppError::Source(msg));
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

/// Reject a value that isn't a plain non-negative integer, so it can never be
/// an argument-injection vector when interpolated into a CLI invocation.
pub fn validate_number(n: &str) -> Result<String, AppError> {
    let n = n.trim();
    if !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()) {
        Ok(n.to_string())
    } else {
        Err(AppError::Invalid(format!("invalid number: {n:?}")))
    }
}

/// Reject a value the CLI would read as a **flag** rather than a value
/// (logins, label names: a leading `-` silently turns `--add-reviewer -x`
/// into a different command).
pub fn validate_arg_value(kind: &str, value: &str) -> Result<String, AppError> {
    let v = value.trim();
    if v.is_empty() || v.starts_with('-') {
        return Err(AppError::Invalid(format!("invalid {kind}: {value:?}")));
    }
    Ok(v.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scrub_secrets_replaces_token_shapes_only() {
        assert_eq!(
            scrub_secrets("Authorization: Bearer ghp_0123456789abcdefghij done"),
            "Authorization: Bearer <token> done"
        );
        assert_eq!(
            scrub_secrets("x-access-token:ghs_0123456789abcdefghij@github.com"),
            "x-access-token:<token>@github.com"
        );
        assert_eq!(
            scrub_secrets("github_pat_11ABCDEFG0123456789abcdefg rest"),
            "<token> rest"
        );
        assert_eq!(
            scrub_secrets("PRIVATE-TOKEN: glpat-AbCdEfGhIjKlMnOpQrSt-x end"),
            "PRIVATE-TOKEN: <token> end"
        );
        assert_eq!(scrub_secrets("gho_short"), "gho_short");
        assert_eq!(
            scrub_secrets("gho_****************"),
            "gho_****************"
        );
        assert_eq!(scrub_secrets("plain text"), "plain text");
    }

    #[test]
    fn redact_args_hides_user_authored_values() {
        let args = [
            "pr",
            "comment",
            "42",
            "--body",
            "secret draft",
            "--field=x=1",
        ];
        assert_eq!(
            redact_args_for_log(&args),
            "pr comment 42 --body <redacted> --field=<redacted>"
        );
        assert_eq!(
            redact_args_for_log(&["api", "-X", "POST", "-f", "body=private"]),
            "api -X POST -f <redacted>"
        );
        assert_eq!(redact_args_for_log(&["pr", "list"]), "pr list");
    }

    #[test]
    fn validate_number_accepts_digits_only() {
        assert_eq!(validate_number(" 42 ").unwrap(), "42");
        assert!(validate_number("").is_err());
        assert!(validate_number("-1").is_err());
        assert!(validate_number("4 2").is_err());
        assert!(validate_number("42; rm").is_err());
    }

    #[test]
    fn arg_values_reject_anything_a_cli_would_read_as_a_flag() {
        assert_eq!(
            validate_arg_value("reviewer", " octocat ").unwrap(),
            "octocat"
        );
        assert!(validate_arg_value("reviewer", "-x").is_err());
        assert!(validate_arg_value("label", "--admin").is_err());
        assert!(validate_arg_value("label", "  ").is_err());
    }
}
