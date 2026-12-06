//! `uxnan-cli` — operate the running Uxnan Desktop from any shell.
//!
//! For a person at a prompt, a script, or an agent that has no MCP (or was not
//! launched by Uxnan). Every command is one catalog entry (`--help` lists them;
//! `skills get control --full` explains them); `rpc` reaches any entry by its
//! method name. The contract of the console: results on stdout, errors on
//! stderr, `--json` for a stable machine-readable result, and an exit status
//! that says what kind of thing went wrong.

use uxnan_control_client as client;
mod guide;
mod mcp;
mod render;
mod skills;

use std::process::ExitCode;
use std::time::Duration;

use clap::{Args, Parser, Subcommand};
use serde_json::{json, Value};
use uxnan_control_protocol::rpc::ErrorCode;

#[derive(Parser)]
#[command(
    name = "uxnan-cli",
    version,
    about = "Operate the running Uxnan Desktop from any shell — for people, scripts and agents.",
    long_about = None,
    disable_help_subcommand = true
)]
struct Cli {
    /// Print the raw result as JSON (stable; prefer it from scripts and agents).
    #[arg(long, global = true)]
    json: bool,
    /// Seconds to wait for the app's answer.
    #[arg(long, global = true, default_value_t = 30)]
    timeout: u64,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Report the running app: version, protocol, enabled groups, counts.
    Status,
    /// Projects registered in Uxnan.
    Project {
        #[command(subcommand)]
        cmd: ProjectCmd,
    },
    /// Worktrees of the projects.
    Worktree {
        #[command(subcommand)]
        cmd: WorktreeCmd,
    },
    /// Where a worktree's code is hosted, and its change request.
    Source {
        #[command(subcommand)]
        cmd: SourceCmd,
    },
    /// Change requests (pull / merge requests): list them, read their CI and
    /// their unresolved review threads. Read only.
    Change {
        #[command(subcommand)]
        cmd: ChangeCmd,
    },
    /// Terminal tabs and the agents in them.
    Terminal {
        #[command(subcommand)]
        cmd: TerminalCmd,
    },
    /// The agents Uxnan is tracking.
    Agent {
        #[command(subcommand)]
        cmd: AgentCmd,
    },
    /// Chats: the conversations the Uxnan bridge drives (desktop and phone).
    Chat {
        #[command(subcommand)]
        cmd: ChatCmd,
    },
    /// Orchestration runs — and, for a coordinator, driving one.
    Run {
        #[command(subcommand)]
        cmd: RunCmd,
    },
    /// The tasks of a run you drive.
    Task {
        #[command(subcommand)]
        cmd: TaskCmd,
    },
    /// Workers: an agent in a terminal, on a task of a run you drive.
    Worker {
        #[command(subcommand)]
        cmd: WorkerCmd,
    },
    /// The inbox of a run you drive.
    Inbox {
        #[command(subcommand)]
        cmd: InboxCmd,
    },
    /// As a worker: ask the run's coordinator a question and wait for the answer.
    Ask {
        /// The question.
        #[arg(long)]
        question: Option<String>,
        /// A choice to offer (repeatable).
        #[arg(long = "option")]
        options: Vec<String>,
        /// Keep waiting on a question already asked.
        #[arg(long)]
        question_id: Option<String>,
        /// Give up after this many seconds (default 600). Heartbeats go to stderr.
        #[arg(long, default_value_t = 600)]
        timeout: u64,
    },
    /// As a coordinator: answer a worker's question.
    Answer {
        /// The run id.
        #[arg(long)]
        run: String,
        /// The question id (the inbox message's stepId).
        #[arg(long)]
        question: String,
        /// The answer.
        #[arg(long)]
        answer: String,
        /// Tell the worker not to proceed.
        #[arg(long)]
        reject: bool,
    },
    /// The remote machines projects live on.
    Host {
        #[command(subcommand)]
        cmd: HostCmd,
    },
    /// Saved automations (unattended, recurring runs).
    Automation {
        #[command(subcommand)]
        cmd: AutomationCmd,
    },
    /// The app window.
    App {
        #[command(subcommand)]
        cmd: AppCmd,
    },
    /// Files in the editor.
    File {
        #[command(subcommand)]
        cmd: FileCmd,
    },
    /// The integrated browser.
    Browser {
        #[command(subcommand)]
        cmd: BrowserCmd,
    },
    /// Agent views: pages agents show in chats.
    View {
        #[command(subcommand)]
        cmd: ViewCmd,
    },
    /// Call any catalog entry by its method name.
    Rpc {
        /// The method, e.g. `worktree/list`.
        method: String,
        /// The params as a JSON object.
        #[arg(long, default_value = "{}")]
        params: String,
    },
    /// Serve the whole catalog as an MCP server on stdio, for an agent Uxnan did
    /// not launch. Configure it once — e.g. `claude mcp add uxnan -- uxnan-cli mcp`
    /// — and it keeps working across app restarts: each call finds the running
    /// app afresh, with the same token and scope as any other command here.
    Mcp,
    /// Guides for agents and people.
    Skills {
        #[command(subcommand)]
        cmd: SkillsCmd,
    },
}

#[derive(Subcommand)]
enum ProjectCmd {
    /// List every project.
    Ls,
    /// Describe one project.
    Show { project: String },
}

#[derive(Subcommand)]
enum SourceCmd {
    /// The provider, repository and branch of a worktree, and the change
    /// request open for that branch with its CI roll-up.
    Show {
        /// The worktree (default `current`).
        #[arg(long)]
        worktree: Option<String>,
    },
}

#[derive(Subcommand)]
enum ChangeCmd {
    /// List the repository's change requests, newest first.
    Ls {
        /// The worktree whose repository to read (default `current`).
        #[arg(long)]
        worktree: Option<String>,
        /// `open` (default), `closed`, `merged` or `all`.
        #[arg(long)]
        state: Option<String>,
        /// How many at most (default 20, at most 50).
        #[arg(long)]
        limit: Option<u64>,
    },
    /// A change request's checks, its branch's latest runs and the failed
    /// jobs' log tail.
    Checks {
        /// The worktree (default `current`).
        #[arg(long)]
        worktree: Option<String>,
        /// The change request's number (default: the one for the branch).
        #[arg(long)]
        change: Option<u64>,
        /// Lines of the failed-job log (default 120, at most 400; 0 for none).
        #[arg(long)]
        log_lines: Option<u64>,
    },
    /// A change request's unresolved review threads.
    Threads {
        /// The worktree (default `current`).
        #[arg(long)]
        worktree: Option<String>,
        /// The change request's number (default: the one for the branch).
        #[arg(long)]
        change: Option<u64>,
    },
}

#[derive(Subcommand)]
enum WorktreeCmd {
    /// List worktrees, of one project or of all.
    Ls {
        #[arg(long)]
        project: Option<String>,
    },
    /// Describe one worktree.
    Show { worktree: String },
    /// Create a worktree on a new branch, and optionally launch an agent in it.
    Create {
        /// The project (`current`, `id:`, `path:` or `name:`).
        #[arg(long)]
        project: String,
        /// The new branch name.
        #[arg(long)]
        branch: String,
        /// The ref to branch from (default: the project's default base).
        #[arg(long)]
        base: Option<String>,
        /// Check out an existing branch instead of creating one.
        #[arg(long)]
        from_existing: bool,
        #[command(flatten)]
        launch: Launch,
    },
}

/// The arguments shared by the entries that may launch an agent.
#[derive(Args)]
struct Launch {
    /// The agent to launch: a profile name, its command (`claude`, `codex`) or id.
    #[arg(long)]
    agent: Option<String>,
    /// A file whose contents become the agent's first message (needs --agent).
    #[arg(long)]
    prompt_file: Option<std::path::PathBuf>,
    /// Launch the agent in its CLI's reviewed automatic mode (no per-tool prompts).
    #[arg(long)]
    unattended: bool,
    /// A caller-chosen key: repeating the call with it returns the first receipt.
    #[arg(long)]
    idempotency_key: Option<String>,
}

#[derive(Subcommand)]
enum TerminalCmd {
    /// List terminal tabs, optionally only those in a worktree.
    Ls {
        #[arg(long)]
        worktree: Option<String>,
    },
    /// Describe one terminal tab (`current` for your own).
    Show { terminal: String },
    /// Show a terminal tab in the window.
    Reveal { terminal: String },
    /// Close a terminal tab the surface opened (once its agent is done) or
    /// whose shell has exited — how a coordinator collects its workers.
    Close { terminal: String },
    /// Read the last lines of a terminal's screen (secrets redacted).
    Read {
        terminal: String,
        /// How many lines from the bottom (default 120, at most 2000).
        #[arg(long, default_value_t = 120)]
        lines: u64,
    },
    /// Open a new terminal tab in a worktree, optionally with an agent.
    Create {
        /// The worktree (`current`, `path:` or `branch:`).
        #[arg(long)]
        worktree: String,
        /// A tab title (default: the worktree folder name).
        #[arg(long)]
        title: Option<String>,
        #[command(flatten)]
        launch: Launch,
    },
}

#[derive(Subcommand)]
enum AgentCmd {
    /// List the agents Uxnan is tracking.
    Ls,
    /// Send a whole message to a running agent (queued until it is free).
    Send {
        /// The agent's terminal (`current` or `id:<terminalId>`).
        #[arg(long)]
        to: String,
        /// A file whose contents are the message.
        #[arg(long)]
        message_file: std::path::PathBuf,
        /// Type it now even if the agent is working (interrupts it).
        #[arg(long)]
        force: bool,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// Wait until an agent reaches a state reported by its hooks.
    Wait {
        /// The agent's terminal (`current` or `id:<terminalId>`).
        #[arg(long)]
        to: String,
        /// `idle` (turn finished), `waiting` (asked the person) or `exit`.
        #[arg(long = "for")]
        state: String,
        /// Give up after this many seconds (default 600). Heartbeats go to stderr.
        #[arg(long, default_value_t = 600)]
        timeout: u64,
    },
}

#[derive(Subcommand)]
enum ChatCmd {
    /// List the chats in your scope, newest first.
    Ls {
        /// Only this worktree's chats (`current`, `path:`, `branch:`, …).
        #[arg(long)]
        worktree: Option<String>,
        /// Include archived chats.
        #[arg(long)]
        archived: bool,
    },
    /// Show a chat in its tab.
    Open {
        /// The chat (`id:<id>` from `chat ls`).
        chat: String,
    },
    /// Close a chat you are done with: it leaves the open chats on every
    /// device; nothing is deleted or stopped.
    Close {
        /// The chat (`id:<id>` from `chat ls`).
        chat: String,
    },
    /// Start a chat with an agent in a worktree (shown in a tab and on the phone).
    Start {
        /// The worktree (`current`, `path:<folder>`, `branch:<name>`).
        #[arg(long, default_value = "current")]
        worktree: String,
        /// The agent: `claude`, `codex`, `opencode`, `pi`, `agy`, `zero` or `grok`.
        #[arg(long)]
        agent: String,
        /// A model for it, as the agent names it.
        #[arg(long)]
        model: Option<String>,
        /// A title (default: named from the first message).
        #[arg(long)]
        title: Option<String>,
        /// A file whose contents are the first message.
        #[arg(long)]
        message_file: Option<std::path::PathBuf>,
        /// Do not show it in a chat tab.
        #[arg(long)]
        no_open: bool,
        /// Start it as the continuation of this chat (`id:<id>`): its first
        /// message carries that chat's context.
        #[arg(long)]
        continue_from: Option<String>,
        /// With --continue-from: `selection` (default), `reference` or `fork`.
        #[arg(long, requires = "continue_from")]
        strategy: Option<String>,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// Fork a chat: the same agent, the history copied, its first message
    /// carrying a selection of it.
    Fork {
        /// The chat (`id:<id>` from `chat ls`).
        chat: String,
        /// Do not show the fork in a chat tab.
        #[arg(long)]
        no_open: bool,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// Hand a chat to another agent: a new chat in the same folder whose first
    /// message carries the source's context.
    Forward {
        /// The chat (`id:<id>` from `chat ls` or `chat search`).
        chat: String,
        /// The agent: `claude`, `codex`, `opencode`, `pi`, `agy`, `zero` or `grok`.
        #[arg(long)]
        agent: String,
        /// A model for it, as the agent names it.
        #[arg(long)]
        model: Option<String>,
        /// A title (default: the source's, until the first exchange names it).
        #[arg(long)]
        title: Option<String>,
        /// `selection` (default), `reference` or `fork`.
        #[arg(long)]
        strategy: Option<String>,
        /// A file whose contents are the first message (your brief), sent at once.
        #[arg(long, conflicts_with = "message")]
        message_file: Option<std::path::PathBuf>,
        /// The first message, inline.
        #[arg(long)]
        message: Option<String>,
        /// Do not show the new chat in a chat tab.
        #[arg(long)]
        no_open: bool,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// Search the chats by title and by what was said in them.
    Search {
        /// What to look for (every word in the same message).
        query: String,
        /// Only this worktree's chats (`current`, `path:`, `branch:`, …);
        /// default: every chat in your scope.
        #[arg(long, conflicts_with = "all")]
        worktree: Option<String>,
        /// Every chat in your scope (the default; says so explicitly).
        #[arg(long)]
        all: bool,
        /// Include archived chats.
        #[arg(long)]
        archived: bool,
        /// Most matching chats in one answer (at most 50).
        #[arg(long)]
        limit: Option<u64>,
        /// The `nextCursor` of the previous answer.
        #[arg(long)]
        cursor: Option<String>,
    },
    /// Read a chat's newest turns: the message, the answer, the steps taken.
    Read {
        /// The chat (`id:<id>` from `chat ls` or `chat start`).
        chat: String,
        /// How many of its newest turns (default 1, at most 20).
        #[arg(long, default_value_t = 1)]
        turns: u64,
        /// Read each answer from this byte on instead of its last 16 KiB
        /// (page with 0, 16384, … up to the `answerLength` it reports).
        #[arg(long)]
        answer_from: Option<u64>,
    },
    /// Wait until a chat's turn ends (`idle`) or it asks something (`waiting`).
    Wait {
        /// The chat (`id:<id>`).
        chat: String,
        /// `idle` (default) or `waiting`.
        #[arg(long = "for", default_value = "idle")]
        state: String,
        /// Give up after this many seconds (default 600). Heartbeats go to stderr.
        #[arg(long, default_value_t = 600)]
        timeout: u64,
    },
    /// Send a whole message to a chat (queued behind a running turn).
    Send {
        /// The chat (`id:<id>` from `chat ls`).
        #[arg(long)]
        to: String,
        /// A file whose contents are the message.
        #[arg(long)]
        message_file: std::path::PathBuf,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
}

#[derive(Subcommand)]
enum RunCmd {
    /// List the orchestration runs.
    Ls,
    /// Describe one run with its steps.
    Show { run: String },
    /// Start (or re-run) a saved run.
    Start {
        run: String,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// Create a run you will drive as its coordinator.
    Create {
        /// The run's title.
        #[arg(long)]
        title: String,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// Finish a run you drive with its outcome.
    Finish {
        run: String,
        /// `success`, `failure` or `blocked`.
        #[arg(long)]
        outcome: String,
        /// A short closing summary.
        #[arg(long)]
        summary: Option<String>,
    },
}

#[derive(Subcommand)]
enum TaskCmd {
    /// Add a task to a run you drive.
    Create {
        /// The run id.
        #[arg(long)]
        run: String,
        /// A short title.
        #[arg(long)]
        title: String,
        /// A file whose contents are the task's prompt.
        #[arg(long)]
        prompt_file: std::path::PathBuf,
        /// Task ids that must complete first (repeatable).
        #[arg(long = "depends-on")]
        depends_on: Vec<String>,
        /// Run it headless with this agent instead of waiting for a worker.
        #[arg(long)]
        headless: Option<String>,
        /// The worktree a headless task runs in (`current` by default).
        #[arg(long)]
        worktree: Option<String>,
        /// Retry once on failure.
        #[arg(long)]
        retry: bool,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// List the tasks of a run with their state, dispatch and output.
    Ls {
        /// The run id.
        #[arg(long)]
        run: String,
    },
    /// Change a task, or close it by hand.
    Update {
        /// The run id.
        #[arg(long)]
        run: String,
        /// The task id.
        task: String,
        #[arg(long)]
        title: Option<String>,
        /// A file whose contents replace the prompt (before it starts).
        #[arg(long)]
        prompt_file: Option<std::path::PathBuf>,
        /// Replace the dependencies (repeatable; before it starts).
        #[arg(long = "depends-on")]
        depends_on: Vec<String>,
        /// Close it: `completed`, `failed` or `skipped`.
        #[arg(long)]
        status: Option<String>,
        /// The result to record when closing it.
        #[arg(long)]
        output: Option<String>,
    },
}

#[derive(Subcommand)]
enum WorkerCmd {
    /// Start a worker for a ready task: a terminal, the agent, the task.
    Start {
        /// The run id.
        #[arg(long)]
        run: String,
        /// The task id.
        #[arg(long)]
        task: String,
        /// The agent to launch: a profile name, its command (`claude`, `codex`) or id.
        #[arg(long)]
        agent: String,
        /// `current` (default), `new` (a new worktree on a new branch), `path:` or `branch:`.
        #[arg(long)]
        worktree: Option<String>,
        /// For `new`: the branch name (default `run/<run>/<task>`).
        #[arg(long)]
        branch: Option<String>,
        /// For `new`: the project (`current` by default).
        #[arg(long)]
        project: Option<String>,
        /// Launch the worker in its CLI's reviewed automatic mode, whatever the
        /// agent's setting says (the default already follows that setting).
        #[arg(long, conflicts_with = "attended")]
        unattended: bool,
        /// Launch the worker as configured, with its usual prompts, even when the
        /// agent's setting makes workers unattended.
        #[arg(long)]
        attended: bool,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
}

#[derive(Subcommand)]
enum InboxCmd {
    /// Read the inbox; with --wait, block until a message arrives.
    Check {
        /// The run id.
        #[arg(long)]
        run: String,
        /// Delivery ids to acknowledge first (repeatable).
        #[arg(long = "ack")]
        ack: Vec<String>,
        /// Block until a message is there.
        #[arg(long)]
        wait: bool,
        /// With --wait: give up after this many seconds (default 600).
        #[arg(long, default_value_t = 600)]
        timeout: u64,
    },
}

#[derive(Subcommand)]
enum HostCmd {
    /// List the registered hosts and the state of their session.
    Ls,
    /// Describe one host, with the projects and terminals on it.
    Show { host: String },
    /// Connect a registered host that has no session. Never asks for, or
    /// accepts, a credential: a host that needs one says so and stops.
    Connect {
        host: String,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
}

#[derive(Subcommand)]
enum AutomationCmd {
    /// List the saved automations.
    Ls,
    /// Describe one automation in full: prompts, policy and precondition.
    Show { automation: String },
    /// Put a draft in front of the person: Uxnan opens its automations editor
    /// filled in with the JSON file's contents and creates nothing. The file is
    /// the entry's arguments (`name`, `workingDir`, `steps`, …) — see
    /// `uxnan-cli skills get control --full`.
    Propose {
        /// A JSON file holding the draft.
        #[arg(long)]
        spec_file: std::path::PathBuf,
    },
    /// Run a saved automation now.
    Run {
        automation: String,
        /// A caller-chosen key: repeating the call with it returns the first receipt.
        #[arg(long)]
        idempotency_key: Option<String>,
    },
}

#[derive(Subcommand)]
enum AppCmd {
    /// Bring the Uxnan window to the front.
    Focus,
}

#[derive(Args)]
struct FileTarget {
    /// The file: absolute, or relative to the worktree.
    path: String,
    /// The worktree the path belongs to (`current` by default).
    #[arg(long)]
    worktree: Option<String>,
}

#[derive(Subcommand)]
enum FileCmd {
    /// Open a file in the editor.
    Open {
        #[command(flatten)]
        target: FileTarget,
        /// Open it in one of this machine's external editors instead (by name
        /// or command: `code`, `Zed`, one added in Settings → Open with).
        #[arg(long = "with")]
        with: Option<String>,
    },
    /// Open a file's working-tree diff.
    Diff {
        #[command(flatten)]
        target: FileTarget,
        /// The staged (index vs HEAD) diff instead of the unstaged one.
        #[arg(long)]
        staged: bool,
    },
}

#[derive(Subcommand)]
enum ViewCmd {
    /// Render a prepared view page off screen and save a PNG of it.
    Render {
        /// The page: an HTML file, as the bridge prepares it.
        file: std::path::PathBuf,
        /// Width to render at, CSS pixels (240–1600, default 720).
        #[arg(long)]
        width: Option<u32>,
        /// Where to write the PNG.
        #[arg(long)]
        out: std::path::PathBuf,
    },
}

#[derive(Subcommand)]
enum BrowserCmd {
    /// Open a URL in the integrated browser.
    Open { url: String },
    /// Navigate the integrated browser to a URL.
    Navigate { url: String },
    /// Reload the current page.
    Reload,
    /// Go back.
    Back,
    /// Go forward.
    Forward,
    /// Report the browser's state.
    Status,
    /// Print the page as an outline, with a `ref` on every interactive element.
    Snapshot,
    /// Save a PNG of what the page looks like.
    Screenshot {
        /// Where to write the PNG.
        #[arg(long)]
        out: std::path::PathBuf,
    },
    /// Print what the page logged to its console.
    Console {
        /// Only entries after this sequence number (a previous `last`).
        #[arg(long)]
        since: Option<u64>,
        /// `all` (default), `warn` or `error`.
        #[arg(long)]
        level: Option<String>,
    },
    /// Wait until the page shows some text.
    Wait {
        text: String,
        /// Seconds to wait, at most 30 (default 10).
        #[arg(long = "for", value_name = "SECONDS")]
        seconds: Option<f64>,
    },
    /// Click an element by its `ref` from `browser snapshot`.
    Click {
        #[arg(value_name = "REF")]
        reference: String,
        /// Also print the page's new snapshot.
        #[arg(long)]
        snapshot: bool,
    },
    /// Type text into a field by its `ref` (replacing its value).
    Type {
        #[arg(value_name = "REF")]
        reference: String,
        text: String,
        /// Append instead of replacing.
        #[arg(long)]
        append: bool,
        /// Also print the page's new snapshot.
        #[arg(long)]
        snapshot: bool,
    },
    /// Press a key (Enter, Tab, Escape, arrows, PageUp/PageDown, Home/End, …).
    Press {
        key: String,
        /// Hold Shift.
        #[arg(long)]
        shift: bool,
    },
    /// Scroll the page (or one element) by a fraction of its visible size.
    Scroll {
        /// `down` (default), `up`, `left` or `right`.
        #[arg(long)]
        direction: Option<String>,
        /// Visible heights (or widths) to scroll (default 0.8).
        #[arg(long)]
        amount: Option<f64>,
        /// Scroll this element instead of the page.
        #[arg(long = "ref", value_name = "REF")]
        reference: Option<String>,
    },
}

#[derive(Subcommand)]
enum SkillsCmd {
    /// Print a guide.
    Get {
        /// Which guide; only `control` exists.
        name: String,
        /// The long form, with every entry and argument.
        #[arg(long)]
        full: bool,
    },
    /// Write a thin `uxnan-control` skill — a pointer to `skills get control`,
    /// so it never goes stale — into the skills folder of each agent whose CLI
    /// is on your PATH (Claude Code, Codex, OpenCode, Pi, Antigravity, Grok,
    /// Zero), or only of the ones named. A folder of that name it did not write
    /// is left alone.
    Install {
        /// Only this agent (repeatable): claude, codex, opencode, pi,
        /// antigravity, grok, zero.
        #[arg(long = "agent")]
        agents: Vec<String>,
    },
}

/// What a command resolves to: a catalog call, a wait (many bounded calls
/// until the answer or the deadline), or text printed locally.
enum Plan {
    Call {
        method: &'static str,
        params: Value,
    },
    /// A call whose result carries an `image` to write to `out`
    /// (`browser screenshot`).
    Save {
        method: &'static str,
        params: Value,
        out: std::path::PathBuf,
    },
    Wait(Repeat),
    Text(String),
    /// `mcp`: serve MCP on stdio until the client closes it.
    Serve,
    /// `skills install`: write the skill stub for these agents (all found).
    InstallSkill(Vec<String>),
}

/// A wait: the same entry called again and again, each call bounded on the
/// app's side, until it answers with what was waited for. `settled` says
/// whether an `Ok` is the answer (an empty inbox is not); `carry` names the
/// fields of a *timeout* error's `data` to feed into the next call (a
/// question's id); `state` reads the heartbeat's detail from that `data`.
struct Repeat {
    method: &'static str,
    params: Value,
    timeout: Duration,
    what: String,
    settled: fn(&Value) -> bool,
    carry: &'static [&'static str],
    state: &'static str,
}

fn plan(command: Command) -> Result<Plan, String> {
    let sel = |v: Option<String>| v.filter(|s| !s.trim().is_empty());
    let with = |method: &'static str, params: Value| Ok(Plan::Call { method, params });
    match command {
        Command::Status => with("status", json!({})),
        Command::Project { cmd } => match cmd {
            ProjectCmd::Ls => with("project/list", json!({})),
            ProjectCmd::Show { project } => with("project/show", json!({ "project": project })),
        },
        Command::Source { cmd } => match cmd {
            SourceCmd::Show { worktree } => {
                let mut p = json!({});
                if let Some(w) = sel(worktree) {
                    p["worktree"] = json!(w);
                }
                with("source/show", p)
            }
        },
        Command::Change { cmd } => {
            let (method, worktree, extra) = match cmd {
                ChangeCmd::Ls {
                    worktree,
                    state,
                    limit,
                } => (
                    "change/list",
                    worktree,
                    json!({ "state": sel(state), "limit": limit }),
                ),
                ChangeCmd::Checks {
                    worktree,
                    change,
                    log_lines,
                } => (
                    "change/checks",
                    worktree,
                    json!({ "change": change, "logLines": log_lines }),
                ),
                ChangeCmd::Threads { worktree, change } => {
                    ("change/threads", worktree, json!({ "change": change }))
                }
            };
            let mut p = json!({});
            if let Some(w) = sel(worktree) {
                p["worktree"] = json!(w);
            }
            for (k, v) in extra.as_object().into_iter().flatten() {
                if !v.is_null() {
                    p[k] = v.clone();
                }
            }
            with(method, p)
        }
        Command::Worktree { cmd } => match cmd {
            WorktreeCmd::Ls { project } => match sel(project) {
                Some(p) => with("worktree/list", json!({ "project": p })),
                None => with("worktree/list", json!({})),
            },
            WorktreeCmd::Show { worktree } => {
                with("worktree/show", json!({ "worktree": worktree }))
            }
            WorktreeCmd::Create {
                project,
                branch,
                base,
                from_existing,
                launch,
            } => {
                let mut p = json!({ "project": project, "branch": branch });
                if let Some(b) = sel(base) {
                    p["base"] = json!(b);
                }
                if from_existing {
                    p["fromExisting"] = json!(true);
                }
                launch.apply(&mut p)?;
                with("worktree/create", p)
            }
        },
        Command::Terminal { cmd } => match cmd {
            TerminalCmd::Ls { worktree } => match sel(worktree) {
                Some(w) => with("terminal/list", json!({ "worktree": w })),
                None => with("terminal/list", json!({})),
            },
            TerminalCmd::Show { terminal } => {
                with("terminal/show", json!({ "terminal": terminal }))
            }
            TerminalCmd::Reveal { terminal } => {
                with("terminal/reveal", json!({ "terminal": terminal }))
            }
            TerminalCmd::Close { terminal } => {
                with("terminal/close", json!({ "terminal": terminal }))
            }
            TerminalCmd::Read { terminal, lines } => with(
                "terminal/read",
                json!({ "terminal": terminal, "lines": lines }),
            ),
            TerminalCmd::Create {
                worktree,
                title,
                launch,
            } => {
                let mut p = json!({ "worktree": worktree });
                if let Some(t) = sel(title) {
                    p["title"] = json!(t);
                }
                launch.apply(&mut p)?;
                with("terminal/create", p)
            }
        },
        Command::Chat { cmd } => match cmd {
            ChatCmd::Ls { worktree, archived } => {
                let mut p = json!({});
                if let Some(w) = sel(worktree) {
                    p["worktree"] = json!(w);
                }
                if archived {
                    p["archived"] = json!(true);
                }
                with("chat/list", p)
            }
            ChatCmd::Open { chat } => with("chat/open", json!({ "chat": chat })),
            ChatCmd::Close { chat } => with("chat/close", json!({ "chat": chat })),
            ChatCmd::Start {
                worktree,
                agent,
                model,
                title,
                message_file,
                no_open,
                continue_from,
                strategy,
                idempotency_key,
            } => {
                let mut p = json!({ "worktree": worktree, "agent": agent });
                if let Some(m) = sel(model) {
                    p["model"] = json!(m);
                }
                if let Some(t) = sel(title) {
                    p["title"] = json!(t);
                }
                if let Some(file) = message_file {
                    p["message"] = json!(read_prompt_file(&file)?);
                }
                if no_open {
                    p["open"] = json!(false);
                }
                if let Some(c) = sel(continue_from) {
                    p["continueFrom"] = json!(c);
                }
                if let Some(s) = sel(strategy) {
                    p["strategy"] = json!(s);
                }
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("chat/start", p)
            }
            ChatCmd::Fork {
                chat,
                no_open,
                idempotency_key,
            } => {
                let mut p = json!({ "chat": chat });
                if no_open {
                    p["open"] = json!(false);
                }
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("chat/fork", p)
            }
            ChatCmd::Forward {
                chat,
                agent,
                model,
                title,
                strategy,
                message_file,
                message,
                no_open,
                idempotency_key,
            } => with(
                "chat/forward",
                forward_params(ForwardArgs {
                    chat,
                    agent,
                    model,
                    title,
                    strategy,
                    message_file,
                    message,
                    no_open,
                    idempotency_key,
                })?,
            ),
            ChatCmd::Search {
                query,
                worktree,
                all: _,
                archived,
                limit,
                cursor,
            } => {
                let mut p = json!({ "query": query });
                if let Some(w) = sel(worktree) {
                    p["worktree"] = json!(w);
                }
                if archived {
                    p["archived"] = json!(true);
                }
                if let Some(n) = limit {
                    p["limit"] = json!(n);
                }
                if let Some(c) = sel(cursor) {
                    p["cursor"] = json!(c);
                }
                with("chat/search", p)
            }
            ChatCmd::Read {
                chat,
                turns,
                answer_from,
            } => {
                let mut params = json!({ "chat": chat, "turns": turns });
                if let Some(from) = answer_from {
                    params["answerFrom"] = json!(from);
                }
                with("chat/read", params)
            }
            ChatCmd::Wait {
                chat,
                state,
                timeout,
            } => Ok(Plan::Wait(Repeat {
                method: "chat/wait",
                params: json!({ "chat": chat, "for": state.clone() }),
                timeout: Duration::from_secs(timeout.max(1)),
                what: format!("`{state}`"),
                settled: |_| true,
                carry: &[],
                state: "current",
            })),
            ChatCmd::Send {
                to,
                message_file,
                idempotency_key,
            } => {
                let mut p = json!({ "chat": to, "message": read_prompt_file(&message_file)? });
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("chat/send", p)
            }
        },
        Command::Agent { cmd } => match cmd {
            AgentCmd::Ls => with("agent/list", json!({})),
            AgentCmd::Send {
                to,
                message_file,
                force,
                idempotency_key,
            } => {
                let mut p = json!({ "terminal": to, "message": read_prompt_file(&message_file)? });
                if force {
                    p["force"] = json!(true);
                }
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("agent/send", p)
            }
            AgentCmd::Wait { to, state, timeout } => Ok(Plan::Wait(Repeat {
                method: "agent/wait",
                params: json!({ "terminal": to, "for": state.clone() }),
                timeout: Duration::from_secs(timeout.max(1)),
                what: format!("`{state}`"),
                settled: |_| true,
                carry: &[],
                state: "current",
            })),
        },
        Command::Run { cmd } => match cmd {
            RunCmd::Ls => with("run/list", json!({})),
            RunCmd::Show { run } => with("run/show", json!({ "run": run })),
            RunCmd::Start {
                run,
                idempotency_key,
            } => {
                let mut p = json!({ "run": run });
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("run/start", p)
            }
            RunCmd::Create {
                title,
                idempotency_key,
            } => {
                let mut p = json!({ "title": title });
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("run/create", p)
            }
            RunCmd::Finish {
                run,
                outcome,
                summary,
            } => {
                let mut p = json!({ "run": run, "outcome": outcome });
                if let Some(t) = sel(summary) {
                    p["summary"] = json!(t);
                }
                with("run/finish", p)
            }
        },
        Command::Task { cmd } => match cmd {
            TaskCmd::Create {
                run,
                title,
                prompt_file,
                depends_on,
                headless,
                worktree,
                retry,
                idempotency_key,
            } => {
                let mut p = json!({
                    "run": run,
                    "title": title,
                    "prompt": read_prompt_file(&prompt_file)?,
                    "dependsOn": depends_on,
                });
                if let Some(agent) = sel(headless) {
                    p["kind"] = json!("headless");
                    p["agent"] = json!(agent);
                }
                if let Some(w) = sel(worktree) {
                    p["worktree"] = json!(w);
                }
                if retry {
                    p["retry"] = json!(true);
                }
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("task/create", p)
            }
            TaskCmd::Ls { run } => with("task/list", json!({ "run": run })),
            TaskCmd::Update {
                run,
                task,
                title,
                prompt_file,
                depends_on,
                status,
                output,
            } => {
                let mut p = json!({ "run": run, "task": task });
                if let Some(t) = sel(title) {
                    p["title"] = json!(t);
                }
                if let Some(path) = prompt_file {
                    p["prompt"] = json!(read_prompt_file(&path)?);
                }
                if !depends_on.is_empty() {
                    p["dependsOn"] = json!(depends_on);
                }
                if let Some(st) = sel(status) {
                    p["status"] = json!(st);
                }
                if let Some(o) = output {
                    p["output"] = json!(o);
                }
                with("task/update", p)
            }
        },
        Command::Worker { cmd } => match cmd {
            WorkerCmd::Start {
                run,
                task,
                agent,
                worktree,
                branch,
                project,
                unattended,
                attended,
                idempotency_key,
            } => {
                let mut p = json!({ "run": run, "task": task, "agent": agent });
                if let Some(mode) = worker_mode(unattended, attended) {
                    p["unattended"] = json!(mode);
                }
                if let Some(w) = sel(worktree) {
                    p["worktree"] = json!(w);
                }
                if let Some(b) = sel(branch) {
                    p["branch"] = json!(b);
                }
                if let Some(pr) = sel(project) {
                    p["project"] = json!(pr);
                }
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("worker/start", p)
            }
        },
        Command::Inbox { cmd } => match cmd {
            InboxCmd::Check {
                run,
                ack,
                wait,
                timeout,
            } => {
                let mut p = json!({ "run": run });
                if !ack.is_empty() {
                    p["ack"] = json!(ack);
                }
                if !wait {
                    return with("inbox/check", p);
                }
                p["wait"] = json!(true);
                Ok(Plan::Wait(Repeat {
                    method: "inbox/check",
                    params: p,
                    timeout: Duration::from_secs(timeout.max(1)),
                    what: "a message".into(),
                    settled: |v| {
                        v.get("messages")
                            .and_then(|m| m.as_array())
                            .is_some_and(|m| !m.is_empty())
                    },
                    carry: &[],
                    state: "",
                }))
            }
        },
        Command::Ask {
            question,
            options,
            question_id,
            timeout,
        } => {
            let mut p = json!({});
            match (sel(question), sel(question_id)) {
                (_, Some(id)) => p["questionId"] = json!(id),
                (Some(q), None) => {
                    p["question"] = json!(q);
                    if !options.is_empty() {
                        p["options"] = json!(options);
                    }
                }
                (None, None) => return Err("`ask` needs --question (or --question-id)".into()),
            }
            Ok(Plan::Wait(Repeat {
                method: "question/ask",
                params: p,
                timeout: Duration::from_secs(timeout.max(1)),
                what: "the answer".into(),
                settled: |_| true,
                carry: &["questionId"],
                state: "questionId",
            }))
        }
        Command::Answer {
            run,
            question,
            answer,
            reject,
        } => {
            let mut p = json!({ "run": run, "question": question, "answer": answer });
            if reject {
                p["decision"] = json!("reject");
            }
            with("question/answer", p)
        }
        Command::Host { cmd } => match cmd {
            HostCmd::Ls => with("host/list", json!({})),
            HostCmd::Show { host } => with("host/show", json!({ "host": host })),
            HostCmd::Connect {
                host,
                idempotency_key,
            } => {
                let mut p = json!({ "host": host });
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("host/connect", p)
            }
        },
        Command::Automation { cmd } => match cmd {
            AutomationCmd::Ls => with("automation/list", json!({})),
            AutomationCmd::Show { automation } => {
                with("automation/show", json!({ "automation": automation }))
            }
            AutomationCmd::Propose { spec_file } => {
                with("automation/propose", read_spec(&spec_file)?)
            }
            AutomationCmd::Run {
                automation,
                idempotency_key,
            } => {
                let mut p = json!({ "automation": automation });
                if let Some(k) = sel(idempotency_key) {
                    p["idempotencyKey"] = json!(k);
                }
                with("automation/run", p)
            }
        },
        Command::App { cmd } => match cmd {
            AppCmd::Focus => with("app/focus", json!({})),
        },
        Command::File { cmd } => match cmd {
            FileCmd::Open {
                target,
                with: editor,
            } => {
                let mut p = json!({ "path": target.path });
                if let Some(w) = sel(target.worktree) {
                    p["worktree"] = json!(w);
                }
                if let Some(e) = sel(editor) {
                    p["with"] = json!(e);
                }
                with("file/open", p)
            }
            FileCmd::Diff { target, staged } => {
                let mut p = json!({ "path": target.path, "staged": staged });
                if let Some(w) = sel(target.worktree) {
                    p["worktree"] = json!(w);
                }
                with("file/diff", p)
            }
        },
        Command::View { cmd } => match cmd {
            ViewCmd::Render { file, width, out } => {
                let html = std::fs::read_to_string(&file)
                    .map_err(|e| format!("cannot read page {}: {e}", file.display()))?;
                let mut params = json!({ "html": html });
                if let Some(w) = width {
                    params["width"] = json!(w);
                }
                Ok(Plan::Save {
                    method: "view/render",
                    params,
                    out,
                })
            }
        },
        Command::Browser { cmd } => match cmd {
            BrowserCmd::Open { url } => with("browser/open", json!({ "url": url })),
            BrowserCmd::Navigate { url } => with("browser/navigate", json!({ "url": url })),
            BrowserCmd::Reload => with("browser/reload", json!({})),
            BrowserCmd::Back => with("browser/back", json!({})),
            BrowserCmd::Forward => with("browser/forward", json!({})),
            BrowserCmd::Status => with("browser/status", json!({})),
            BrowserCmd::Snapshot => with("browser/snapshot", json!({})),
            BrowserCmd::Screenshot { out } => Ok(Plan::Save {
                method: "browser/screenshot",
                params: json!({}),
                out,
            }),
            BrowserCmd::Console { since, level } => {
                let mut p = json!({});
                if let Some(n) = since {
                    p["since"] = json!(n);
                }
                if let Some(l) = sel(level) {
                    p["level"] = json!(l);
                }
                with("browser/console", p)
            }
            BrowserCmd::Wait { text, seconds } => {
                let mut p = json!({ "text": text });
                if let Some(s) = seconds {
                    p["timeout"] = json!(s);
                }
                with("browser/wait", p)
            }
            BrowserCmd::Click {
                reference,
                snapshot,
            } => with(
                "browser/click",
                json!({ "ref": reference, "snapshot": snapshot }),
            ),
            BrowserCmd::Type {
                reference,
                text,
                append,
                snapshot,
            } => with(
                "browser/type",
                json!({ "ref": reference, "text": text, "clear": !append, "snapshot": snapshot }),
            ),
            BrowserCmd::Press { key, shift } => {
                with("browser/press", json!({ "key": key, "shift": shift }))
            }
            BrowserCmd::Scroll {
                direction,
                amount,
                reference,
            } => {
                let mut p = json!({});
                if let Some(d) = sel(direction) {
                    p["direction"] = json!(d);
                }
                if let Some(a) = amount {
                    p["amount"] = json!(a);
                }
                if let Some(r) = sel(reference) {
                    p["ref"] = json!(r);
                }
                with("browser/scroll", p)
            }
        },
        Command::Rpc { method, params } => {
            let params: Value = serde_json::from_str(&params)
                .map_err(|e| format!("--params is not valid JSON: {e}"))?;
            if !params.is_object() {
                return Err("--params must be a JSON object".into());
            }
            // The method name is only known at run time; the catalog check
            // happens on the app's side. Leak it so the plan can carry a
            // `&'static str` like the fixed commands — a one-off per process.
            let method: &'static str = Box::leak(method.into_boxed_str());
            with(method, params)
        }
        Command::Mcp => Ok(Plan::Serve),
        Command::Skills { cmd } => match cmd {
            SkillsCmd::Install { agents } => Ok(Plan::InstallSkill(agents)),
            SkillsCmd::Get { name, full } => {
                if name != "control" {
                    return Err(format!("unknown guide `{name}`; only `control` exists"));
                }
                Ok(Plan::Text(if full {
                    guide::full()
                } else {
                    guide::short()
                }))
            }
        },
    }
}

/// The most a prompt file may weigh — the same cap the app enforces, checked
/// here first so a too-large file is refused before anything is sent.
const PROMPT_MAX_BYTES: u64 = 64 * 1024;

/// What `worker start` says about `unattended`: nothing when neither flag was
/// given (the agent's own setting decides), `true` for `--unattended`, `false`
/// for `--attended`. Clap already refuses both at once.
fn worker_mode(unattended: bool, attended: bool) -> Option<bool> {
    match (unattended, attended) {
        (true, _) => Some(true),
        (false, true) => Some(false),
        (false, false) => None,
    }
}

impl Launch {
    /// Put the launch arguments into `params`, reading the prompt file.
    fn apply(self, params: &mut Value) -> Result<(), String> {
        if let Some(agent) = self.agent.filter(|a| !a.trim().is_empty()) {
            params["agent"] = json!(agent.trim());
        }
        if let Some(path) = self.prompt_file {
            if params.get("agent").is_none() {
                return Err(
                    "--prompt-file needs --agent: a plain terminal has nobody to read it".into(),
                );
            }
            params["prompt"] = json!(read_prompt_file(&path)?);
        }
        if self.unattended {
            if params.get("agent").is_none() {
                return Err("--unattended needs --agent: it is the agent's launch mode".into());
            }
            params["unattended"] = json!(true);
        }
        if let Some(key) = self.idempotency_key.filter(|k| !k.trim().is_empty()) {
            params["idempotencyKey"] = json!(key.trim());
        }
        Ok(())
    }
}

/// Read a prompt file: UTF-8, non-empty, under the cap.
/// What `chat forward` was given.
struct ForwardArgs {
    chat: String,
    agent: String,
    model: Option<String>,
    title: Option<String>,
    strategy: Option<String>,
    message_file: Option<std::path::PathBuf>,
    message: Option<String>,
    no_open: bool,
    idempotency_key: Option<String>,
}

/// `chat/forward`'s params: the brief from `--message-file` (checked like any
/// first message) or `--message`.
fn forward_params(a: ForwardArgs) -> Result<Value, String> {
    let sel = |v: Option<String>| v.filter(|s| !s.trim().is_empty());
    let mut p = json!({ "chat": a.chat, "agent": a.agent });
    if let Some(m) = sel(a.model) {
        p["model"] = json!(m);
    }
    if let Some(t) = sel(a.title) {
        p["title"] = json!(t);
    }
    if let Some(s) = sel(a.strategy) {
        p["strategy"] = json!(s);
    }
    if let Some(file) = a.message_file {
        p["message"] = json!(read_prompt_file(&file)?);
    } else if let Some(m) = sel(a.message) {
        p["message"] = json!(m);
    }
    if a.no_open {
        p["open"] = json!(false);
    }
    if let Some(k) = sel(a.idempotency_key) {
        p["idempotencyKey"] = json!(k);
    }
    Ok(p)
}

fn read_prompt_file(path: &std::path::Path) -> Result<String, String> {
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("cannot read prompt file {}: {e}", path.display()))?;
    if meta.len() > PROMPT_MAX_BYTES {
        return Err(format!(
            "prompt file {} is {} bytes; the most a first message may be is {} — tell the agent to read the file instead",
            path.display(),
            meta.len(),
            PROMPT_MAX_BYTES
        ));
    }
    let text = std::fs::read_to_string(path)
        .map_err(|e| format!("cannot read prompt file {}: {e}", path.display()))?;
    if text.trim().is_empty() {
        return Err(format!("prompt file {} is empty", path.display()));
    }
    Ok(text)
}

/// A draft read from a JSON file: the arguments of `automation/propose`, as a
/// person would rather write them than type them on one line.
fn read_spec(path: &std::path::Path) -> Result<Value, String> {
    let text = std::fs::read_to_string(path)
        .map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    let value: Value = serde_json::from_str(&text)
        .map_err(|e| format!("{} is not valid JSON: {e}", path.display()))?;
    if !value.is_object() {
        return Err(format!("{} must hold a JSON object", path.display()));
    }
    Ok(value)
}

/// Write the `image` a result carries to `out`; answer with the result minus
/// the image data, plus where it went.
fn save_image(result: &Value, out: &std::path::Path) -> Result<Value, String> {
    use base64::Engine;
    let data = result["image"]["data"]
        .as_str()
        .ok_or("the answer carried no image")?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|e| format!("the image is not valid base64: {e}"))?;
    std::fs::write(out, &bytes).map_err(|e| format!("cannot write {}: {e}", out.display()))?;
    Ok(json!({
        "saved": out.display().to_string(),
        "bytes": bytes.len(),
        "width": result["image"]["width"],
        "height": result["image"]["height"],
        "url": result["url"],
    }))
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    let json = cli.json;
    let timeout = Duration::from_secs(cli.timeout.max(1));
    let plan = match plan(cli.command) {
        Ok(p) => p,
        Err(message) => return fail(json, ErrorCode::InvalidParams, &message),
    };
    match plan {
        Plan::InstallSkill(agents) => {
            let Some(home) = skills::Home::from_env() else {
                return fail(
                    json,
                    ErrorCode::Internal,
                    "no home directory in the environment",
                );
            };
            let path: Vec<std::path::PathBuf> = std::env::var_os("PATH")
                .map(|p| std::env::split_paths(&p).collect())
                .unwrap_or_default();
            match skills::install(&home, &path, &agents) {
                Ok(result) => {
                    if json {
                        println!(
                            "{}",
                            serde_json::to_string_pretty(&result).unwrap_or_else(|_| "{}".into())
                        );
                    } else {
                        print!("{}", skills::render(&result));
                    }
                    let failed = result["agents"]
                        .as_array()
                        .is_some_and(|rows| rows.iter().any(|r| r["outcome"] == "failed"));
                    if failed {
                        ExitCode::from(ErrorCode::Internal.exit_status() as u8)
                    } else {
                        ExitCode::SUCCESS
                    }
                }
                Err(message) => fail(json, ErrorCode::InvalidParams, &message),
            }
        }
        Plan::Serve => {
            let stdin = std::io::stdin();
            mcp::serve(
                stdin.lock(),
                std::io::stdout(),
                mcp::audience(),
                std::sync::Arc::new(mcp::call_app),
            );
            ExitCode::SUCCESS
        }
        Plan::Text(text) => {
            print!("{text}");
            ExitCode::SUCCESS
        }
        Plan::Wait(repeat) => {
            let endpoint = match client::discover() {
                Ok(e) => e,
                Err(e) => return fail(json, e.code, &e.message),
            };
            wait(&endpoint, repeat, json)
        }
        Plan::Save {
            method,
            params,
            out,
        } => {
            let endpoint = match client::discover() {
                Ok(e) => e,
                Err(e) => return fail(json, e.code, &e.message),
            };
            match client::call(&endpoint, method, params, timeout) {
                Ok(result) => match save_image(&result, &out) {
                    Ok(summary) => {
                        if json {
                            println!(
                                "{}",
                                serde_json::to_string_pretty(&summary)
                                    .unwrap_or_else(|_| "{}".into())
                            );
                        } else {
                            println!(
                                "saved {} ({}×{})",
                                out.display(),
                                summary["width"],
                                summary["height"]
                            );
                        }
                        ExitCode::SUCCESS
                    }
                    Err(message) => fail(json, ErrorCode::Internal, &message),
                },
                Err(e) => fail(json, e.code, &e.message),
            }
        }
        Plan::Call { method, params } => {
            let endpoint = match client::discover() {
                Ok(e) => e,
                Err(e) => return fail(json, e.code, &e.message),
            };
            match client::call(&endpoint, method, params, timeout) {
                Ok(result) => {
                    if json {
                        println!(
                            "{}",
                            serde_json::to_string_pretty(&result).unwrap_or_else(|_| "{}".into())
                        );
                    } else {
                        print!("{}", render::render(method, &result));
                        if method == "status" {
                            println!("found via: {}", endpoint.via);
                        }
                    }
                    ExitCode::SUCCESS
                }
                Err(e) => fail(json, e.code, &e.message),
            }
        }
    }
}

/// The most one wait call may block on the app's side; the CLI keeps calling
/// until the deadline, printing a heartbeat to stderr in between so a person
/// (or a log) sees it is still alive.
const WAIT_CHUNK_MS: u64 = 15_000;

/// A wait: repeated bounded calls until the answer or the deadline. The final
/// result goes to stdout; the heartbeats never do. A timeout on the app's side
/// is one more turn (carrying what it said to carry); an `Ok` that is not yet
/// the answer (an empty inbox) is one more turn too.
fn wait(endpoint: &client::Endpoint, mut repeat: Repeat, json: bool) -> ExitCode {
    let started = std::time::Instant::now();
    loop {
        let left = repeat.timeout.saturating_sub(started.elapsed());
        if left.is_zero() {
            return fail(
                json,
                ErrorCode::Timeout,
                &format!(
                    "gave up after {} s: {} not reached",
                    repeat.timeout.as_secs(),
                    repeat.what
                ),
            );
        }
        let chunk = left.as_millis().min(WAIT_CHUNK_MS as u128) as u64;
        let mut params = repeat.params.clone();
        params["timeoutMs"] = json!(chunk);
        match client::call(
            endpoint,
            repeat.method,
            params,
            Duration::from_millis(chunk + 5_000),
        ) {
            Ok(result) if (repeat.settled)(&result) => {
                if json {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&result).unwrap_or_else(|_| "{}".into())
                    );
                } else {
                    print!("{}", render::render(repeat.method, &result));
                }
                return ExitCode::SUCCESS;
            }
            Ok(_) => {
                eprintln!(
                    "waiting for {}… {} s elapsed",
                    repeat.what,
                    started.elapsed().as_secs()
                );
            }
            Err(e) if e.code == ErrorCode::Timeout => {
                if let Some(data) = &e.data {
                    for key in repeat.carry {
                        if let Some(v) = data.get(*key) {
                            repeat.params[*key] = v.clone();
                        }
                    }
                    // A question once asked is only waited on: never re-asked.
                    if repeat.method == "question/ask" {
                        repeat.params.as_object_mut().map(|o| {
                            o.remove("question");
                            o.remove("options")
                        });
                    }
                }
                let detail = e
                    .data
                    .as_ref()
                    .and_then(|d| d.get(repeat.state))
                    .and_then(|c| c.as_str())
                    .map(|c| format!(", {} is `{c}`", repeat.state))
                    .unwrap_or_default();
                eprintln!(
                    "waiting for {}… {} s elapsed{detail}",
                    repeat.what,
                    started.elapsed().as_secs()
                );
            }
            Err(e) => return fail(json, e.code, &e.message),
        }
    }
}

/// Report a failure the way the contract says: on stderr, as text or as the
/// error object, and with the code's exit status.
fn fail(json: bool, code: ErrorCode, message: &str) -> ExitCode {
    if json {
        eprintln!(
            "{}",
            serde_json::to_string(&json!({ "error": { "code": code.code(), "message": message } }))
                .unwrap_or_default()
        );
    } else {
        eprintln!("uxnan-cli: {message}");
    }
    ExitCode::from(code.exit_status() as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_prompt_file_must_exist_be_non_empty_and_fit_the_cap() {
        let dir = std::env::temp_dir().join(format!("uxnan-cli-prompt-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let ok = dir.join("ok.md");
        std::fs::write(&ok, "do the thing\n").unwrap();
        assert_eq!(read_prompt_file(&ok).unwrap(), "do the thing\n");
        let empty = dir.join("empty.md");
        std::fs::write(&empty, "  \n").unwrap();
        assert!(read_prompt_file(&empty).unwrap_err().contains("is empty"));
        let big = dir.join("big.md");
        std::fs::write(&big, "x".repeat(PROMPT_MAX_BYTES as usize + 1)).unwrap();
        assert!(read_prompt_file(&big)
            .unwrap_err()
            .contains("the most a first message may be"));
        assert!(read_prompt_file(&dir.join("missing.md"))
            .unwrap_err()
            .contains("cannot read"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_prompt_needs_an_agent_and_launch_args_land_in_params() {
        let dir = std::env::temp_dir().join(format!("uxnan-cli-launch-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("p.md");
        std::fs::write(&file, "hello").unwrap();
        let mut p = json!({ "worktree": "current" });
        let no_agent = Launch {
            agent: None,
            prompt_file: Some(file.clone()),
            unattended: false,
            idempotency_key: None,
        };
        assert!(no_agent
            .apply(&mut p)
            .unwrap_err()
            .contains("needs --agent"));
        let unattended_shell = Launch {
            agent: None,
            prompt_file: None,
            unattended: true,
            idempotency_key: None,
        };
        assert!(unattended_shell
            .apply(&mut json!({}))
            .unwrap_err()
            .contains("--unattended needs --agent"));
        let full = Launch {
            agent: Some(" claude ".into()),
            prompt_file: Some(file),
            unattended: true,
            idempotency_key: Some("k1".into()),
        };
        full.apply(&mut p).unwrap();
        assert_eq!(p["agent"], "claude");
        assert_eq!(p["prompt"], "hello");
        assert_eq!(p["unattended"], true);
        assert_eq!(p["idempotencyKey"], "k1");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// `chat forward` carries every flag it was given, the brief from a file
    /// checked like any first message, and refuses a file and inline text at once.
    #[test]
    fn chat_forward_and_search_build_the_catalog_params() {
        let dir = std::env::temp_dir().join(format!("uxnan-cli-forward-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let brief = dir.join("brief.md");
        std::fs::write(&brief, "finish the tests").unwrap();
        let p = forward_params(ForwardArgs {
            chat: "id:th-1".into(),
            agent: "claude".into(),
            model: Some("haiku".into()),
            title: Some(" ".into()),
            strategy: Some("reference".into()),
            message_file: Some(brief),
            message: None,
            no_open: true,
            idempotency_key: Some("k".into()),
        })
        .unwrap();
        assert_eq!(
            p,
            json!({ "chat": "id:th-1", "agent": "claude", "model": "haiku", "strategy": "reference",
                    "message": "finish the tests", "open": false, "idempotencyKey": "k" })
        );
        let _ = std::fs::remove_dir_all(&dir);
        assert!(Cli::try_parse_from([
            "uxnan-cli",
            "chat",
            "forward",
            "id:a",
            "--agent",
            "codex",
            "--message",
            "x",
            "--message-file",
            "f.md"
        ])
        .is_err());
        assert!(Cli::try_parse_from(["uxnan-cli", "chat", "forward", "id:a"]).is_err());
        assert!(Cli::try_parse_from(["uxnan-cli", "chat", "fork", "id:a", "--no-open"]).is_ok());
        assert!(Cli::try_parse_from([
            "uxnan-cli",
            "chat",
            "search",
            "retry",
            "--all",
            "--archived"
        ])
        .is_ok());
        assert!(Cli::try_parse_from([
            "uxnan-cli",
            "chat",
            "search",
            "retry",
            "--all",
            "--worktree",
            "current"
        ])
        .is_err());
        // `--strategy` only means something with `--continue-from`.
        assert!(Cli::try_parse_from([
            "uxnan-cli",
            "chat",
            "start",
            "--agent",
            "codex",
            "--strategy",
            "fork"
        ])
        .is_err());
        assert!(Cli::try_parse_from([
            "uxnan-cli",
            "chat",
            "start",
            "--agent",
            "codex",
            "--continue-from",
            "id:a",
            "--strategy",
            "fork"
        ])
        .is_ok());
    }

    /// `worker start` leaves `unattended` out unless a flag says, so the agent's
    /// own setting decides; `--attended` is an explicit `false`, and the two
    /// flags refuse each other.
    #[test]
    fn worker_start_says_unattended_only_when_a_flag_does() {
        assert_eq!(worker_mode(false, false), None);
        assert_eq!(worker_mode(true, false), Some(true));
        assert_eq!(worker_mode(false, true), Some(false));
        let base = [
            "uxnan-cli",
            "worker",
            "start",
            "--run",
            "r",
            "--task",
            "s1",
            "--agent",
            "codex",
        ];
        assert!(Cli::try_parse_from(base).is_ok());
        assert!(Cli::try_parse_from(base.iter().chain(["--attended"].iter())).is_ok());
        assert!(Cli::try_parse_from(base.iter().chain(["--unattended"].iter())).is_ok());
        assert!(
            Cli::try_parse_from(base.iter().chain(["--unattended", "--attended"].iter())).is_err()
        );
    }
}
