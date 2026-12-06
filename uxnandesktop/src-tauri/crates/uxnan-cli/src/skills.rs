//! `uxnan-cli skills install` — a thin `uxnan-control` skill in each installed
//! agent's own skills folder.
//!
//! The skill does not carry the catalog: it tells the agent to ask this binary
//! for it (`uxnan-cli skills get control`), so it is never out of date with the
//! app the person has — the guide comes from the same build as the surface it
//! describes. Writing it is an explicit command a person runs, never something
//! the app does at startup: an agent's global configuration is the person's.
//!
//! What it touches, and nothing else: `<agent skills folder>/uxnan-control/
//! SKILL.md`, for each wired agent whose CLI is on the `PATH` (or each one named
//! with `--agent`). A folder of that name it did not write — a copy of the
//! published skill, say, or a link to one — is left alone and reported, so
//! installing never overwrites somebody else's files.

use std::path::{Path, PathBuf};

use serde_json::{json, Value};

/// The skill's folder name in every agent's skills directory.
pub const SKILL_NAME: &str = "uxnan-control";

/// The line that marks a `SKILL.md` as this command's own — what lets a later
/// run update it, and what keeps it away from a folder someone else wrote.
pub const MARKER: &str =
    "<!-- written by `uxnan-cli skills install`: run it again to update; delete this folder to remove -->";

/// The stub itself.
pub fn stub() -> String {
    format!(
        r#"---
name: {SKILL_NAME}
description: Operate the running Uxnan Desktop from this agent through `uxnan-cli` — its projects, worktrees, terminals and the agents in them, chats, the integrated browser, orchestration runs, and a worktree's change request with its CI and review threads. Use when the person asks you to look at or act in Uxnan, give a subtask its own worktree and agent, talk to another agent, or coordinate a run.
---
{MARKER}

# Uxnan control

This skill is a pointer. The guide comes from the Uxnan installed on this
machine, so it always describes the surface you actually have:

1. Run `uxnan-cli skills get control` — the commands, the selectors, the exit
   codes and every catalog entry. Add `--full` for each entry's arguments and
   result.
2. Then call `uxnan-cli <command> --json`: results on stdout, errors on stderr,
   and an exit status that says what kind of thing went wrong.

Prefer MCP tools to a shell? `uxnan-cli mcp` is an MCP server over stdio with
the same catalog; the guide says how to add it to your configuration.

If `uxnan-cli` is not found, Uxnan Desktop is not installed here or has not been
opened yet — it puts `uxnan-cli` on the person's path when it starts.
"#
    )
}

/// A wired agent: its id (as `--agent` takes it), its CLI, and where its
/// user-level skills live relative to the home directory and the
/// environment's own overrides.
struct Agent {
    id: &'static str,
    command: &'static str,
    folder: fn(&Home) -> PathBuf,
}

/// What locating a skills folder needs: the home directory and the
/// variables a CLI reads to move its own folders.
pub struct Home {
    pub dir: PathBuf,
    pub codex_home: Option<PathBuf>,
    pub xdg_config: Option<PathBuf>,
    pub xdg_data: Option<PathBuf>,
}

impl Home {
    /// From the process environment.
    pub fn from_env() -> Option<Home> {
        let dir = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(PathBuf::from)?;
        let abs = |k: &str| {
            std::env::var_os(k)
                .map(PathBuf::from)
                .filter(|p| p.is_absolute())
        };
        Some(Home {
            dir,
            codex_home: abs("CODEX_HOME"),
            xdg_config: abs("XDG_CONFIG_HOME"),
            xdg_data: abs("XDG_DATA_HOME"),
        })
    }
}

/// Every wired agent and its user-level skills folder — each one where that
/// CLI reads user skills from (see `docs/control-api.md` → *A skill for an
/// agent outside Uxnan*). FOR-DEV: Claude Code, Codex, Pi and Zero were seen
/// listing the stub from these folders; Antigravity, Grok and OpenCode's come
/// from their documentation until a signed-in run lists it (`FOR-DEV.md` →
/// *Control surface* → *`skills install` — live listing*).
const AGENTS: [Agent; 7] = [
    Agent {
        id: "claude",
        command: "claude",
        folder: |h| h.dir.join(".claude").join("skills"),
    },
    Agent {
        id: "codex",
        command: "codex",
        folder: |h| {
            h.codex_home
                .clone()
                .unwrap_or_else(|| h.dir.join(".codex"))
                .join("skills")
        },
    },
    Agent {
        id: "opencode",
        command: "opencode",
        folder: |h| {
            h.xdg_config
                .clone()
                .unwrap_or_else(|| h.dir.join(".config"))
                .join("opencode")
                .join("skills")
        },
    },
    Agent {
        id: "pi",
        command: "pi",
        folder: |h| h.dir.join(".pi").join("agent").join("skills"),
    },
    Agent {
        id: "antigravity",
        command: "agy",
        folder: |h| h.dir.join(".gemini").join("config").join("skills"),
    },
    Agent {
        id: "grok",
        command: "grok",
        folder: |h| h.dir.join(".grok").join("skills"),
    },
    Agent {
        id: "zero",
        command: "zero",
        folder: |h| {
            h.xdg_data
                .clone()
                .unwrap_or_else(|| h.dir.join(".local").join("share"))
                .join("zero")
                .join("skills")
        },
    },
];

/// The ids `--agent` accepts.
pub fn agent_ids() -> Vec<&'static str> {
    AGENTS.iter().map(|a| a.id).collect()
}

/// Whether `command` is an executable file in one of `path` directories.
fn on_path(command: &str, path: &[PathBuf]) -> bool {
    let names: Vec<String> = if cfg!(windows) {
        ["exe", "cmd", "bat", "ps1"]
            .iter()
            .map(|ext| format!("{command}.{ext}"))
            .chain(std::iter::once(command.to_string()))
            .collect()
    } else {
        vec![command.to_string()]
    };
    path.iter()
        .any(|dir| names.iter().any(|n| dir.join(n).is_file()))
}

/// What happened to one agent's skill.
#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    Installed,
    Updated,
    Unchanged,
    /// Left alone: a folder this command did not write is there.
    NotOurs,
    Failed(String),
}

impl Outcome {
    fn word(&self) -> &str {
        match self {
            Outcome::Installed => "installed",
            Outcome::Updated => "updated",
            Outcome::Unchanged => "unchanged",
            Outcome::NotOurs => "left alone",
            Outcome::Failed(_) => "failed",
        }
    }
}

/// Write (or refresh) the stub under `folder`.
fn write_stub(folder: &Path) -> Outcome {
    let dir = folder.join(SKILL_NAME);
    let file = dir.join("SKILL.md");
    let text = stub();
    // A link — to a shared copy of the published skill, typically — is never
    // written through: the file behind it is not this command's.
    if std::fs::symlink_metadata(&dir).is_ok_and(|m| m.file_type().is_symlink()) {
        return Outcome::NotOurs;
    }
    let existing = std::fs::read_to_string(&file).ok();
    match existing {
        Some(current) if current == text => return Outcome::Unchanged,
        Some(current) if !current.contains(MARKER) => return Outcome::NotOurs,
        None if dir.exists() => return Outcome::NotOurs,
        _ => {}
    }
    let fresh = existing.is_none();
    if let Err(e) = std::fs::create_dir_all(&dir) {
        return Outcome::Failed(e.to_string());
    }
    match std::fs::write(&file, text) {
        Ok(()) if fresh => Outcome::Installed,
        Ok(()) => Outcome::Updated,
        Err(e) => Outcome::Failed(e.to_string()),
    }
}

/// Install for the agents named (`only`), or for every wired agent whose CLI
/// is on `path`. Returns one row per agent considered, or the reason nothing
/// could be done (an unknown agent name).
pub fn install(home: &Home, path: &[PathBuf], only: &[String]) -> Result<Value, String> {
    for name in only {
        if !AGENTS.iter().any(|a| a.id == name) {
            return Err(format!(
                "unknown agent `{name}`; one of: {}",
                agent_ids().join(", ")
            ));
        }
    }
    let mut rows = Vec::new();
    for agent in &AGENTS {
        let named = only.iter().any(|n| n == agent.id);
        if !only.is_empty() && !named {
            continue;
        }
        let folder = (agent.folder)(home);
        if only.is_empty() && !on_path(agent.command, path) {
            rows.push(
                json!({ "agent": agent.id, "outcome": "not installed", "path": Value::Null }),
            );
            continue;
        }
        let outcome = write_stub(&folder);
        let mut row = json!({
            "agent": agent.id,
            "outcome": outcome.word(),
            "path": folder.join(SKILL_NAME).join("SKILL.md").to_string_lossy(),
        });
        match &outcome {
            Outcome::Failed(why) => row["detail"] = json!(why),
            Outcome::NotOurs => {
                row["detail"] = json!(format!(
                    "{} is there and was not written by this command; remove it first to install the stub",
                    folder.join(SKILL_NAME).display()
                ))
            }
            _ => {}
        }
        rows.push(row);
    }
    Ok(json!({ "skill": SKILL_NAME, "agents": rows }))
}

/// The person-readable report.
pub fn render(result: &Value) -> String {
    let mut out = String::new();
    for row in result["agents"].as_array().into_iter().flatten() {
        let agent = row["agent"].as_str().unwrap_or("?");
        let outcome = row["outcome"].as_str().unwrap_or("?");
        match row["path"].as_str() {
            Some(p) => out.push_str(&format!("{agent:<12} {outcome:<13} {p}\n")),
            None => out.push_str(&format!("{agent:<12} {outcome}\n")),
        }
        if let Some(d) = row["detail"].as_str() {
            out.push_str(&format!("{:<12} {d}\n", ""));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A scratch home (never the person's), with a `bin` folder for a fake PATH.
    fn scratch(name: &str) -> (PathBuf, Home, Vec<PathBuf>) {
        let root =
            std::env::temp_dir().join(format!("uxnan-cli-skills-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let bin = root.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        let home = Home {
            dir: root.join("home"),
            codex_home: None,
            xdg_config: None,
            xdg_data: None,
        };
        (root, home, vec![bin])
    }

    fn fake_cli(bin: &Path, name: &str) {
        std::fs::write(bin.join(name), "#!/bin/sh\n").unwrap();
    }

    #[test]
    fn installs_for_the_agents_on_the_path_and_only_there() {
        let (root, home, path) = scratch("path");
        fake_cli(&path[0], "claude");
        fake_cli(&path[0], "agy");
        let out = install(&home, &path, &[]).unwrap();
        let by = |id: &str| {
            out["agents"]
                .as_array()
                .unwrap()
                .iter()
                .find(|r| r["agent"] == id)
                .unwrap()
                .clone()
        };
        assert_eq!(by("claude")["outcome"], "installed");
        assert_eq!(by("antigravity")["outcome"], "installed");
        assert_eq!(by("codex")["outcome"], "not installed");
        let claude = home.dir.join(".claude/skills/uxnan-control/SKILL.md");
        let text = std::fs::read_to_string(&claude).unwrap();
        assert!(text.starts_with("---\nname: uxnan-control\n"));
        assert!(text.contains("uxnan-cli skills get control"));
        assert!(text.contains(MARKER));
        assert!(home
            .dir
            .join(".gemini/config/skills/uxnan-control/SKILL.md")
            .is_file());
        assert!(!home.dir.join(".codex").exists());
        // Again: nothing to do.
        let again = install(&home, &path, &[]).unwrap();
        assert_eq!(again["agents"][0]["outcome"], "unchanged");
        // An old stub of ours is brought up to date.
        std::fs::write(&claude, format!("old\n{MARKER}\n")).unwrap();
        let updated = install(&home, &path, &["claude".into()]).unwrap();
        assert_eq!(updated["agents"][0]["outcome"], "updated");
        assert_eq!(std::fs::read_to_string(&claude).unwrap(), stub());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_named_agent_is_installed_even_off_the_path_and_an_unknown_one_is_refused() {
        let (root, home, path) = scratch("named");
        let out = install(&home, &path, &["zero".into(), "codex".into()]).unwrap();
        assert_eq!(out["agents"].as_array().unwrap().len(), 2);
        assert!(home
            .dir
            .join(".local/share/zero/skills/uxnan-control/SKILL.md")
            .is_file());
        assert!(home
            .dir
            .join(".codex/skills/uxnan-control/SKILL.md")
            .is_file());
        assert!(install(&home, &path, &["gemini".into()])
            .unwrap_err()
            .contains("unknown agent"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_overrides_each_cli_reads_move_its_folder() {
        let (root, mut home, path) = scratch("env");
        home.codex_home = Some(root.join("codex-home"));
        home.xdg_config = Some(root.join("xdg-config"));
        home.xdg_data = Some(root.join("xdg-data"));
        install(
            &home,
            &path,
            &["codex".into(), "opencode".into(), "zero".into()],
        )
        .unwrap();
        assert!(root
            .join("codex-home/skills/uxnan-control/SKILL.md")
            .is_file());
        assert!(root
            .join("xdg-config/opencode/skills/uxnan-control/SKILL.md")
            .is_file());
        assert!(root
            .join("xdg-data/zero/skills/uxnan-control/SKILL.md")
            .is_file());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_skill_someone_else_wrote_is_left_alone() {
        let (root, home, path) = scratch("theirs");
        let theirs = home.dir.join(".claude/skills/uxnan-control");
        std::fs::create_dir_all(&theirs).unwrap();
        std::fs::write(theirs.join("SKILL.md"), "the published skill\n").unwrap();
        let out = install(&home, &path, &["claude".into()]).unwrap();
        assert_eq!(out["agents"][0]["outcome"], "left alone");
        assert!(out["agents"][0]["detail"]
            .as_str()
            .unwrap()
            .contains("remove it first"));
        assert_eq!(
            std::fs::read_to_string(theirs.join("SKILL.md")).unwrap(),
            "the published skill\n"
        );
        // A folder without a SKILL.md is somebody's too.
        let pi = home.dir.join(".pi/agent/skills/uxnan-control");
        std::fs::create_dir_all(&pi).unwrap();
        let out = install(&home, &path, &["pi".into()]).unwrap();
        assert_eq!(out["agents"][0]["outcome"], "left alone");
        #[cfg(unix)]
        {
            // A link to a shared copy is never written through.
            let shared = root.join("shared/uxnan-control");
            std::fs::create_dir_all(&shared).unwrap();
            let grok = home.dir.join(".grok/skills");
            std::fs::create_dir_all(&grok).unwrap();
            std::os::unix::fs::symlink(&shared, grok.join("uxnan-control")).unwrap();
            let out = install(&home, &path, &["grok".into()]).unwrap();
            assert_eq!(out["agents"][0]["outcome"], "left alone");
            assert!(!shared.join("SKILL.md").exists());
        }
        let rendered = render(&out);
        assert!(rendered.contains("left alone"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
