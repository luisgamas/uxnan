//! Optional AI commit-message generation (spec `02c` §4.5).
//!
//! Drives one of the offered coding-agent CLIs (Claude Code, Codex, OpenCode,
//! Grok, Antigravity — resolved by [`crate::agentcli`], curated list in
//! `src/lib/aiCommitPresets.ts`) **non-interactively** (a one-shot subprocess,
//! *not* a PTY) with the worktree's staged diff, and returns the drafted message.
//! The user only picks an **agent** and a **model** in Settings → AI commit; no
//! command/flags to configure. No provider API/SDK/keys — it runs the same local
//! CLI the user already uses interactively.
//!
//! The run goes through [`crate::agentrun::run_headless`], the same one-shot
//! runner the orchestration engine and automations use, so each CLI is handed its
//! prompt the way it actually wants it (stdin / prompt file / argv) rather than
//! always as a command-line argument.
//!
//! Guardrails: disabled by default; refuses when the agent isn't installed or
//! nothing is staged; caps the diff fed to the agent; runs under a hard timeout
//! (with `kill_on_drop`) so a hung CLI can never wedge the app.

use std::process::Stdio;
use std::time::Duration;

use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

use crate::agentcli::{self, AgentModel};
use crate::error::AppError;
use crate::model::{AiCommitSettings, SourceControlSettings};
use crate::source::SourceProviderId;

/// Maximum diff size (bytes) fed to the agent — avoids paying for a huge context
/// on a sprawling changeset. It is no longer what keeps the prompt spawnable:
/// the runner picks each CLI's own prompt channel, and only the argv-only agents
/// are additionally capped there (`agentrun::MAX_PROMPT_BYTES`).
const MAX_DIFF_BYTES: usize = 24_000;

/// How long to wait for a generation run before giving up.
const GENERATE_TIMEOUT: Duration = Duration::from_secs(120);

/// How long to wait for a model-list query before giving up.
const LIST_TIMEOUT: Duration = Duration::from_secs(15);

/// Which of the supported agents are installed in a runnable shape right now.
pub fn available_agents() -> Vec<String> {
    agentcli::SUPPORTED
        .iter()
        .filter(|id| agentcli::resolve(id).is_some())
        .map(|id| id.to_string())
        .collect()
}

/// The models offered by `agent_id`, each asked of its own CLI: Claude
/// (a stream-json `initialize`), OpenCode (`opencode models`), Pi
/// (`pi --list-models`), Codex (`codex app-server` `model/list`), Antigravity
/// (`agy models`) and Grok (`grok models`).
///
/// A discovery **failure is surfaced**, not flattened to an empty list: the two
/// mean different things to the user ("this CLI is broken / not signed in" vs
/// "this agent offers no models"), and collapsing them is what made a broken
/// OpenCode look like an agent with nothing to pick. An empty-but-successful
/// list still just means no models — the UI offers the CLI's "Default" anyway.
pub async fn list_models(agent_id: &str) -> Result<Vec<AgentModel>, AppError> {
    let Some(resolved) = agentcli::resolve(agent_id) else {
        return Err(AppError::Agent(format!(
            "agent '{agent_id}' is not installed"
        )));
    };
    let models = match agent_id {
        "claude" => claude_models(&resolved).await?,
        "opencode" => {
            // stderr included so a broken install's own complaint reaches the user.
            let major = agentcli::opencode_major_version().await;
            let args = opencode_models_args(major);
            let args: Vec<&str> = args.iter().map(String::as_str).collect();
            let out = run_list(&resolved, &args, false).await?;
            agentcli::parse_opencode_models(&out)
        }
        "pi" => {
            // pi prints its table to stdout; stderr is captured too so a warning
            // that precedes it isn't lost.
            let out = run_list(&resolved, &["--list-models"], true).await?;
            agentcli::parse_pi_models(&out)
        }
        "codex" => codex_models(&resolved).await,
        "agy" => {
            // `<id>⟨TAB⟩<label>` rows on stdout (`agentcli::parse_agy_models`).
            let out = run_list(&resolved, &["models"], false).await?;
            agentcli::parse_agy_models(&out)
        }
        "grok" => {
            // A bulleted list wrapped in prose; stderr is included so a
            // not-signed-in complaint reaches the user rather than an empty list.
            let out = run_list(&resolved, &["models"], true).await?;
            agentcli::parse_grok_models(&out)
        }
        _ => vec![],
    };
    Ok(models)
}

/// The arguments that list OpenCode's models. OpenCode 2 lists them through its
/// shared background service, which answers a folder it has not seen yet with
/// nothing; `--standalone` (the flag uxnan launches OpenCode 2 with, see
/// `mcpinject::required_args`) lists them at once. OpenCode 1 rejects the flag.
fn opencode_models_args(opencode_major: Option<u32>) -> Vec<String> {
    let mut args = vec!["models".to_string()];
    args.extend(crate::mcpinject::required_args("opencode", opencode_major));
    args
}

/// Generate a commit message for `worktree_path` using `cfg`. Reads the staged
/// diff, builds the prompt, runs the configured agent, and returns the sanitized
/// message (subject on the first line, optional body after a blank line).
pub async fn generate(worktree_path: &str, cfg: &AiCommitSettings) -> Result<String, AppError> {
    if !cfg.enabled {
        return Err(AppError::Invalid(
            "AI commit-message generation is disabled".to_string(),
        ));
    }
    let agent = cfg.agent_id.trim();
    // Checked up front so an unconfigured agent fails before we read the diff,
    // and with wording that points at the setting; the runner resolves it again.
    if agentcli::resolve(agent).is_none() {
        return Err(AppError::Agent(format!(
            "the selected agent ('{agent}') isn't installed"
        )));
    }

    let diff = crate::git::staged_diff(worktree_path).await?;
    if diff.trim().is_empty() {
        return Err(AppError::Invalid(
            "nothing is staged to summarize".to_string(),
        ));
    }

    let prompt = build_prompt(cfg, &diff);
    let raw = run_agent(agent, &cfg.model, &prompt, worktree_path).await?;
    let message = sanitize_message(&raw);
    if message.is_empty() {
        return Err(AppError::Agent(
            "the agent returned an empty message".to_string(),
        ));
    }
    Ok(message)
}

/// Draft a change-request description (Markdown) from a branch `diff`, using
/// the source-control AI agent. Reuses the same one-shot, non-interactive
/// agent runner as commit generation — no provider API/keys. The prompt names
/// the provider's own term (a GitHub *pull request*, a GitLab *merge
/// request*). The caller supplies the diff (branch-vs-base). Returns the
/// sanitized body.
pub async fn draft_change_request(
    worktree_path: &str,
    cfg: &SourceControlSettings,
    provider: SourceProviderId,
    diff: &str,
) -> Result<String, AppError> {
    if !cfg.ai_enabled {
        return Err(AppError::Invalid(
            "AI description drafting is disabled".to_string(),
        ));
    }
    let agent = cfg.ai_agent_id.as_deref().unwrap_or("").trim();
    if agent.is_empty() {
        return Err(AppError::Invalid("no AI agent configured".to_string()));
    }
    // Same as `generate`: fail on the setting before doing any work, in wording
    // that names the setting; the runner resolves the agent again itself.
    if agentcli::resolve(agent).is_none() {
        return Err(AppError::Agent(format!(
            "the selected agent ('{agent}') isn't installed"
        )));
    }
    if diff.trim().is_empty() {
        return Err(AppError::Invalid(
            "no changes to summarize for the description".to_string(),
        ));
    }
    let prompt = build_change_prompt(cfg, provider, diff);
    let model = cfg.ai_model.as_deref().unwrap_or("");
    let raw = run_agent(agent, model, &prompt, worktree_path).await?;
    let body = sanitize_message(&raw);
    if body.is_empty() {
        return Err(AppError::Agent(
            "the agent returned an empty description".to_string(),
        ));
    }
    Ok(body)
}

/// The first words of the change-request-body prompt, per provider. They are
/// listed in `shared/src/agents/one-shot.ts` (`ONE_SHOT_PROMPT_OPENERS`) so a
/// session this one-shot leaves behind is recognized as Uxnan's own and never
/// listed as a conversation — change one there too.
fn change_prompt_opener(provider: SourceProviderId) -> &'static str {
    match provider {
        SourceProviderId::Github => "Write a GitHub pull request description in Markdown",
        SourceProviderId::Gitlab => "Write a GitLab merge request description in Markdown",
    }
}

/// Build the change-request-body prompt. Pure, so the knobs are unit-tested
/// without spawning a CLI (mirrors [`build_prompt`] for commit messages).
fn build_change_prompt(
    cfg: &SourceControlSettings,
    provider: SourceProviderId,
    diff: &str,
) -> String {
    let mut p = format!(
        "{} for the following \
         changes. Start with a one-sentence summary, then a short bullet list of \
         what changed and why. Do not include a title line or a code fence around \
         the whole thing.\n",
        change_prompt_opener(provider)
    );
    let lang = cfg.ai_language.trim();
    if !lang.is_empty() && !lang.eq_ignore_ascii_case("auto") {
        p.push_str(&format!("Write the description in {lang}.\n"));
    }
    let extra = cfg.ai_instructions.trim();
    if !extra.is_empty() {
        p.push_str(&format!("Additional instructions: {extra}\n"));
    }
    p.push_str(
        "Output ONLY the description text — no code fences, no preamble, \
         no explanation.\n\nBranch diff:\n",
    );
    p.push_str(&truncate_diff(diff, MAX_DIFF_BYTES));
    p
}

/// Run `agent_id` for one generation turn and return its stdout, treating a
/// non-zero exit as a failure carrying the CLI's own stderr.
///
/// The run itself is [`crate::agentrun::run_headless`] — the same one-shot runner
/// the orchestration engine and automations use — so **how the prompt reaches the
/// CLI is decided per agent** (`agentcli::prompt_delivery`) instead of always
/// being an `argv` argument. That is not a tidiness point: a command line is
/// bounded by the OS (~32 KiB total on Windows) and the prompt carries a diff, so
/// the agents that can take it via stdin (Claude, Codex, OpenCode) or a prompt
/// file (Grok) now do. It also makes Codex's behaviour deliberate rather than
/// lucky — `codex exec` reads stdin *even when the prompt is a positional*, so it
/// only avoided hanging because the old code happened to close stdin.
///
/// `autonomous` is `false`: writing a commit message or a PR body is a
/// summarizing turn, and nothing here should be editing files unattended.
async fn run_agent(
    agent_id: &str,
    model: &str,
    prompt: &str,
    cwd: &str,
) -> Result<String, AppError> {
    let result = crate::agentrun::run_headless(
        agent_id,
        model,
        prompt,
        cwd,
        Some(GENERATE_TIMEOUT.as_millis() as u64),
        false,
        // The user picked this model themselves; its own effort default stands.
        // The errand leaves no session in the CLI's history where it can help it.
        &crate::agentcli::no_session_args(agent_id),
        // Not cancellable by name: the dialog that starts it is modal and the
        // run is seconds long.
        None,
        // No ceiling on a run this short; the peak still comes back.
        0,
    )
    .await?;
    reply_of(result)
}

/// The agent's answer from a finished run — its stdout — or why there is none.
fn reply_of(result: crate::agentrun::HeadlessResult) -> Result<String, AppError> {
    if result.exit_code != Some(0) {
        let detail = result.stderr.trim();
        let detail = if detail.is_empty() {
            "no error output".to_string()
        } else {
            detail.chars().take(500).collect()
        };
        return Err(AppError::Agent(format!("the agent failed: {detail}")));
    }
    Ok(result.stdout)
}

/// Run a one-shot model-list command and return its stdout.
///
/// A **non-zero exit is an error**, carrying the CLI's own stderr. That matters:
/// a broken install (e.g. an `opencode.exe` whose postinstall never ran, which
/// prints its complaint to stderr and exits 1 with empty stdout) used to be
/// swallowed here and reach the UI as an empty model list — indistinguishable
/// from "this agent has no models". The message is what tells the two apart.
async fn run_list(
    resolved: &agentcli::Resolved,
    extra: &[&str],
    include_stderr: bool,
) -> Result<String, AppError> {
    let mut cmd = crate::winproc::command(&resolved.program);
    cmd.args(&resolved.prepend)
        .args(extra)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let child = cmd
        .spawn()
        .map_err(|e| AppError::Agent(format!("{} could not be started: {e}", resolved.program)))?;
    let output = tokio::time::timeout(LIST_TIMEOUT, child.wait_with_output())
        .await
        .map_err(|_| {
            AppError::Agent(format!(
                "listing models timed out after {}s",
                LIST_TIMEOUT.as_secs()
            ))
        })?
        .map_err(|e| AppError::Agent(e.to_string()))?;
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !output.status.success() {
        let detail = if stderr.is_empty() {
            format!("exited with status {}", output.status)
        } else {
            stderr
        };
        return Err(AppError::Agent(detail));
    }
    let mut s = String::from_utf8_lossy(&output.stdout).to_string();
    if include_stderr {
        s.push('\n');
        s.push_str(&stderr);
    }
    Ok(s)
}

/// Ask Claude Code for its models: the stream-json `initialize` control
/// request, answered without running a turn or spending a token (the same one
/// the bridge asks — verified on claude 2.1.293). See
/// [`agentcli::parse_claude_initialize_models`] for which entries are kept.
///
/// Unlike [`codex_models`], a CLI that never answers is an **error**: Claude
/// has no other list to fall back on, and "it would not say" must not reach
/// the user as "it has no models".
async fn claude_models(resolved: &agentcli::Resolved) -> Result<Vec<AgentModel>, AppError> {
    let mut child = crate::winproc::command(&resolved.program)
        .args(&resolved.prepend)
        .args([
            "-p",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--verbose",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| AppError::Agent(format!("{} could not be started: {e}", resolved.program)))?;
    let (Some(mut stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
        return Err(AppError::Agent(
            "Claude Code's pipes could not be opened".to_string(),
        ));
    };

    let work = async {
        let request = r#"{"type":"control_request","request_id":"uxnan-models","request":{"subtype":"initialize"}}"#;
        stdin.write_all(request.as_bytes()).await.ok()?;
        stdin.write_all(b"\n").await.ok()?;
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if let Some(models) = agentcli::parse_claude_initialize_models(&line) {
                return Some(models);
            }
        }
        None
    };

    let result = tokio::time::timeout(LIST_TIMEOUT, work).await;
    let _ = child.kill().await;
    match result {
        Ok(Some(models)) => Ok(models),
        Ok(None) => Err(AppError::Agent(
            "Claude Code exited without listing its models".to_string(),
        )),
        Err(_) => Err(AppError::Agent(format!(
            "listing models timed out after {}s",
            LIST_TIMEOUT.as_secs()
        ))),
    }
}

/// Query Codex's models via a minimal `codex app-server` JSON-RPC handshake
/// (`initialize` → `model/list`), bounded by [`LIST_TIMEOUT`]. Any error yields
/// an empty list (the frontend still offers "Default").
async fn codex_models(resolved: &agentcli::Resolved) -> Vec<AgentModel> {
    codex_models_inner(resolved).await.unwrap_or_default()
}

/// Most `model/list` pages read for one listing.
const MODEL_LIST_MAX_PAGES: u64 = 10;

/// The `model/list` request with JSON-RPC id [id], asking for the page after
/// [cursor] (the first page without one).
fn codex_model_list_request(id: u64, cursor: Option<&str>) -> String {
    let params = match cursor {
        Some(cursor) => serde_json::json!({ "cursor": cursor }),
        None => serde_json::json!({}),
    };
    serde_json::json!({ "jsonrpc": "2.0", "id": id, "method": "model/list", "params": params })
        .to_string()
}

/// The cursor of the page after a `model/list` result, if there is one.
fn next_cursor(result: &serde_json::Value) -> Option<String> {
    result
        .get("nextCursor")
        .and_then(|c| c.as_str())
        .filter(|c| !c.is_empty())
        .map(str::to_string)
}

async fn codex_models_inner(resolved: &agentcli::Resolved) -> Option<Vec<AgentModel>> {
    let mut child = crate::winproc::command(&resolved.program)
        .args(&resolved.prepend)
        .arg("app-server")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .ok()?;

    let mut stdin = child.stdin.take()?;
    let stdout = child.stdout.take()?;

    let work = async {
        let mut lines = BufReader::new(stdout).lines();

        // 1) initialize, then wait for its response (id:1).
        let init = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"uxnan-desktop","title":null,"version":"1.0.0"}}}"#;
        stdin.write_all(init.as_bytes()).await.ok()?;
        stdin.write_all(b"\n").await.ok()?;
        while let Ok(Some(line)) = lines.next_line().await {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) {
                if v.get("id") == Some(&serde_json::json!(1)) {
                    break;
                }
            }
        }

        // 2) model/list, page by page: each answer may carry a `nextCursor`
        //    for the next one (bounded, so a server that never stops cannot
        //    hold the listing).
        let mut models = Vec::new();
        let mut cursor: Option<String> = None;
        for id in 2..2 + MODEL_LIST_MAX_PAGES {
            let request = codex_model_list_request(id, cursor.as_deref());
            stdin.write_all(request.as_bytes()).await.ok()?;
            stdin.write_all(b"\n").await.ok()?;
            let result = loop {
                let line = lines.next_line().await.ok()??;
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) {
                    if v.get("id") == Some(&serde_json::json!(id)) {
                        break v.get("result")?.clone();
                    }
                }
            };
            models.extend(agentcli::parse_codex_models(result.get("data")?));
            cursor = next_cursor(&result);
            if cursor.is_none() {
                break;
            }
        }
        Some(models)
    };

    let result = tokio::time::timeout(LIST_TIMEOUT, work)
        .await
        .ok()
        .flatten();
    let _ = child.kill().await;
    result
}

/// A commit message for a project that lives on another machine, from the
/// staged `diff` read **there** (`ssh::git::diff`).
///
/// `on_host` runs the agent on that host, in the worktree (`HostEngine::
/// agent_run`), with the arguments this module would use here: the agent then
/// stands in the project with the host's own sign-in, as it would locally. It
/// answers `None` when the agent is not installed there; the draft is then
/// made **here** instead, standing in `here_cwd` — any ordinary folder, since
/// the whole input is in the prompt — so the feature never waits on an install
/// on every host.
pub async fn for_host<F, Fut>(
    diff: &str,
    cfg: &AiCommitSettings,
    here_cwd: &str,
    on_host: F,
) -> Result<String, AppError>
where
    F: FnOnce(HostRun) -> Fut,
    Fut: std::future::Future<Output = Result<Option<crate::agentrun::HeadlessResult>, AppError>>,
{
    if !cfg.enabled {
        return Err(AppError::Invalid(
            "AI commit-message generation is disabled".to_string(),
        ));
    }
    if diff.trim().is_empty() {
        return Err(AppError::Invalid(
            "nothing is staged to summarize".to_string(),
        ));
    }
    let agent = cfg.agent_id.trim();
    let prompt = build_prompt(cfg, diff);
    let run = HostRun {
        agent: agent.to_string(),
        model: cfg.model.clone(),
        prompt: prompt.clone(),
        timeout_ms: GENERATE_TIMEOUT.as_millis() as u64,
        extra: crate::agentcli::no_session_args(agent),
    };
    let raw = match on_host(run).await? {
        Some(result) => reply_of(result)?,
        None => {
            if agentcli::resolve(agent).is_none() {
                return Err(AppError::Agent(format!(
                    "the selected agent ('{agent}') isn't installed on the host or here"
                )));
            }
            run_agent(agent, &cfg.model, &prompt, here_cwd).await?
        }
    };
    let message = sanitize_message(&raw);
    if message.is_empty() {
        return Err(AppError::Agent(
            "the agent returned an empty message".to_string(),
        ));
    }
    Ok(message)
}

/// The one-shot run [`for_host`] asks a host for: what [`run_agent`] would
/// start here — a summarizing turn, never autonomous, leaving no session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostRun {
    pub agent: String,
    pub model: String,
    pub prompt: String,
    pub timeout_ms: u64,
    pub extra: Vec<String>,
}

/// Build the agent prompt from the config and the (capped) staged diff.
fn build_prompt(cfg: &AiCommitSettings, diff: &str) -> String {
    let mut p = String::new();
    p.push_str("Write a git commit message for the following staged changes.\n");
    if cfg.conventional {
        p.push_str(
            "Use the Conventional Commits format for the subject line \
             (e.g. `feat(scope): summary` / `fix: …` / `docs: …`).\n",
        );
    }
    p.push_str("Keep the subject line in the imperative mood and under 72 characters.\n");
    if cfg.include_body {
        p.push_str(
            "After the subject, add a blank line and a concise body explaining \
             what changed and why.\n",
        );
    } else {
        p.push_str("Output only the subject line — no body.\n");
    }
    let lang = cfg.language.trim();
    if !lang.is_empty() && !lang.eq_ignore_ascii_case("auto") {
        p.push_str(&format!("Write the message in {lang}.\n"));
    }
    let extra = cfg.instructions.trim();
    if !extra.is_empty() {
        p.push_str(&format!("Additional instructions: {extra}\n"));
    }
    p.push_str(
        "Output ONLY the commit message text — no code fences, no preamble, \
         no quotes, no explanation.\n\nStaged diff:\n",
    );
    p.push_str(&truncate_diff(diff, MAX_DIFF_BYTES));
    p
}

/// Truncate `diff` to at most `max` bytes on a char boundary, noting the cut so
/// the agent knows the input was clipped.
fn truncate_diff(diff: &str, max: usize) -> String {
    if diff.len() <= max {
        return diff.to_string();
    }
    let mut end = max;
    while end > 0 && !diff.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}\n…[diff truncated]…\n", &diff[..end])
}

/// Clean the agent's raw stdout into a bare commit message: trim whitespace and
/// strip a wrapping Markdown code fence if the agent added one despite the
/// instruction.
fn sanitize_message(raw: &str) -> String {
    let trimmed = raw.trim();
    let unfenced = if trimmed.starts_with("```") {
        // Drop the opening fence line (``` or ```lang) and any closing fence.
        let after_open = trimmed.split_once('\n').map(|x| x.1).unwrap_or("");
        after_open
            .trim_end()
            .strip_suffix("```")
            .unwrap_or(after_open)
            .trim()
    } else {
        trimmed
    };
    unfenced.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opencode_models_are_listed_standalone_only_by_opencode_2() {
        assert_eq!(
            opencode_models_args(Some(2)),
            vec!["models", "--standalone"]
        );
        assert_eq!(
            opencode_models_args(Some(3)),
            vec!["models", "--standalone"]
        );
        assert_eq!(opencode_models_args(Some(1)), vec!["models"]);
        assert_eq!(opencode_models_args(None), vec!["models"]);
    }

    #[test]
    fn codex_model_list_pages_follow_the_cursor() {
        let first: serde_json::Value =
            serde_json::from_str(&codex_model_list_request(2, None)).unwrap();
        assert_eq!(first["method"], "model/list");
        assert_eq!(first["id"], 2);
        assert_eq!(first["params"], serde_json::json!({}));
        let next: serde_json::Value =
            serde_json::from_str(&codex_model_list_request(3, Some("abc"))).unwrap();
        assert_eq!(next["params"], serde_json::json!({ "cursor": "abc" }));

        assert_eq!(
            next_cursor(&serde_json::json!({ "data": [], "nextCursor": "abc" })).as_deref(),
            Some("abc")
        );
        assert_eq!(
            next_cursor(&serde_json::json!({ "data": [], "nextCursor": null })),
            None
        );
        assert_eq!(
            next_cursor(&serde_json::json!({ "data": [], "nextCursor": "" })),
            None
        );
        assert_eq!(next_cursor(&serde_json::json!({ "data": [] })), None);
    }

    #[test]
    fn commit_and_pr_prompts_open_like_a_one_shot() {
        let openers = crate::agentcli::one_shot_openers();
        let opens = |p: &str| openers.iter().any(|o| p.starts_with(o.as_str()));
        assert!(opens(&build_prompt(&cfg(), "diff")), "commit prompt");
        for provider in [SourceProviderId::Github, SourceProviderId::Gitlab] {
            assert!(
                opens(&build_change_prompt(&source_cfg(), provider, "diff")),
                "change-request prompt for {provider:?}"
            );
        }
    }

    fn cfg() -> AiCommitSettings {
        AiCommitSettings {
            enabled: true,
            agent_id: "claude".into(),
            model: String::new(),
            language: "auto".into(),
            conventional: true,
            include_body: true,
            instructions: String::new(),
        }
    }

    fn source_cfg() -> SourceControlSettings {
        SourceControlSettings {
            ai_enabled: true,
            ai_agent_id: Some("claude".into()),
            ..SourceControlSettings::default()
        }
    }

    #[test]
    fn pr_prompt_includes_diff_and_no_language_line_on_auto() {
        let p = build_change_prompt(
            &source_cfg(),
            SourceProviderId::Github,
            "diff --git a b\n+x",
        );
        assert!(p.contains("pull request description in Markdown"));
        assert!(p.contains("diff --git a b"));
        let gl = build_change_prompt(&source_cfg(), SourceProviderId::Gitlab, "diff");
        assert!(gl.starts_with("Write a GitLab merge request description"));
        // The default language is "auto" — it must not leak in as a literal.
        assert!(!p.to_lowercase().contains("write the description in auto"));
    }

    #[test]
    fn pr_prompt_honors_language_and_instructions() {
        let c = SourceControlSettings {
            ai_language: "Spanish".into(),
            ai_instructions: "link the issue".into(),
            ..source_cfg()
        };
        let p = build_change_prompt(&c, SourceProviderId::Github, "diff");
        assert!(p.contains("Write the description in Spanish."));
        assert!(p.contains("Additional instructions: link the issue"));
    }

    #[tokio::test]
    async fn draft_pr_refuses_when_disabled() {
        // The master switch gates the backend too, not just the button's visibility.
        let c = SourceControlSettings {
            ai_enabled: false,
            ..source_cfg()
        };
        assert!(
            draft_change_request(".", &c, SourceProviderId::Github, "diff")
                .await
                .is_err()
        );
    }

    #[test]
    fn prompt_includes_conventional_body_and_diff() {
        let p = build_prompt(&cfg(), "diff --git a b\n+x");
        assert!(p.contains("Conventional Commits"));
        assert!(p.contains("concise body"));
        assert!(p.contains("diff --git a b"));
        // "auto" language adds no explicit language line.
        assert!(!p.to_lowercase().contains("write the message in auto"));
    }

    #[test]
    fn prompt_honors_language_no_body_and_instructions() {
        let c = AiCommitSettings {
            language: "Spanish".into(),
            include_body: false,
            conventional: false,
            instructions: "mention the ticket id".into(),
            ..cfg()
        };
        let p = build_prompt(&c, "diff");
        assert!(p.contains("Write the message in Spanish."));
        assert!(p.contains("Output only the subject line"));
        assert!(!p.contains("Conventional Commits"));
        assert!(p.contains("Additional instructions: mention the ticket id"));
    }

    #[test]
    fn truncate_diff_caps_on_char_boundary() {
        let big = "é".repeat(20_000); // 2 bytes each → 40k bytes
        let out = truncate_diff(&big, 100);
        assert!(out.len() <= 100 + "\n…[diff truncated]…\n".len());
        assert!(out.ends_with("…[diff truncated]…\n"));
        // A short diff is returned unchanged.
        assert_eq!(truncate_diff("small", 100), "small");
    }

    #[test]
    fn sanitize_strips_code_fence_and_whitespace() {
        assert_eq!(sanitize_message("  feat: x\n\nbody  "), "feat: x\n\nbody");
        assert_eq!(
            sanitize_message("```\nfeat: x\n\nbody\n```"),
            "feat: x\n\nbody"
        );
        assert_eq!(sanitize_message("```text\nfix: y\n```"), "fix: y");
    }

    fn finished(stdout: &str, exit_code: Option<i32>) -> crate::agentrun::HeadlessResult {
        crate::agentrun::HeadlessResult {
            stdout: stdout.to_string(),
            stderr: "boom".to_string(),
            exit_code,
            stdout_bytes: stdout.len(),
            stderr_bytes: 4,
            truncated: false,
            peak_memory_mb: 0,
        }
    }

    #[tokio::test]
    async fn a_host_draft_runs_on_the_host_with_the_local_run_s_arguments() {
        let mut asked = None;
        let message = for_host("diff --git a b", &cfg(), "/nowhere", |run| {
            asked = Some(run);
            async { Ok(Some(finished("```\nfeat: draft on the host\n```", Some(0)))) }
        })
        .await
        .unwrap();
        assert_eq!(message, "feat: draft on the host");
        let run = asked.unwrap();
        assert_eq!(run.agent, "claude");
        assert_eq!(run.timeout_ms, GENERATE_TIMEOUT.as_millis() as u64);
        assert_eq!(run.extra, crate::agentcli::no_session_args("claude"));
        assert!(run.prompt.contains("diff --git a b"));
    }

    #[tokio::test]
    async fn a_host_draft_reports_the_host_run_failing() {
        let err = for_host("diff", &cfg(), "/nowhere", |_| async {
            Ok(Some(finished("", Some(1))))
        })
        .await
        .unwrap_err();
        assert!(err.to_string().contains("boom"), "{err}");
    }

    #[tokio::test]
    async fn a_host_draft_never_asks_the_host_for_nothing() {
        let host_never = |_| async { panic!("the host must not be asked") };
        let empty = for_host("  \n", &cfg(), "/nowhere", host_never).await;
        assert!(matches!(empty, Err(AppError::Invalid(_))));
        let off = AiCommitSettings {
            enabled: false,
            ..cfg()
        };
        let disabled = for_host("diff", &off, "/nowhere", host_never).await;
        assert!(matches!(disabled, Err(AppError::Invalid(_))));
    }

    #[tokio::test]
    async fn a_host_without_the_agent_falls_back_here_and_says_when_neither_has_it() {
        let missing = AiCommitSettings {
            agent_id: "definitely-not-an-agent".into(),
            ..cfg()
        };
        let err = for_host("diff", &missing, "/nowhere", |_| async { Ok(None) })
            .await
            .unwrap_err();
        assert!(err.to_string().contains("on the host or here"), "{err}");
    }
}
