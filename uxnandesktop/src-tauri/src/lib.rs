//! Uxnan Desktop (ADE) — Tauri backend entry point.
//!
//! Wires the shared [`AppState`] (loaded from disk at startup) and registers the
//! Phase 0 command surface. The three-actor architecture (Rust core ⇄ Svelte
//! webview ⇄ PTY processes) is documented in
//! `architecture/02a-system-architecture.md`.

mod agent_hooks;
mod agentcli;
pub mod agentrun;
mod agentstop;
mod aicommit;
// Public so the binary's headless runner mode (`main.rs`) can reach it without
// starting Tauri — an automation must run with the app closed.
pub mod automations;
mod bridgeclient;
mod browse;
mod browser;
pub mod budget;
use uxnan_workspace_engine::codex_trust;
mod commands;
mod convtitle;
// Public so the headless runner (`main.rs` → `automations::store`) resolves the
// data directory through exactly the same override the app does.
pub mod datadir;
// Public so the headless runner can record its own lifecycle into the same log.
pub mod diagnostics;
mod editors;
// Public so the source-provider integration tests (`tests/github_cli.rs`,
// offline, and `tests/github_live.rs`, the ignored supervised sandbox suite) can
// match on the crate's own error type.
pub mod error;
mod fonts;
mod fs;
mod fswatch;
mod git;
mod repowatch;

pub mod control;
mod hooks;
pub mod hostkeys;
mod keyboard;
pub mod launchenv;
mod mcpinject;
#[cfg(target_os = "macos")]
mod menu;
mod model;
mod path_env;
mod persistence;
mod pets;
mod portscan;
mod power;
mod procscan;
mod pty;
// Public so the resource-observability integration tests (`tests/`) can drive
// the monitor against real spawned processes through the crate's own API.
pub mod resources;
// Remote hosts: reading the user's own OpenSSH configuration today; the
// connection, inventory and remote PTY land on top of it.
// Public for the source-provider integration tests: they drive the
// *production* CLI layer — against a scripted fake `gh` in the mandatory suite,
// and against the allowlisted sandbox repository in the ignored live suite.
pub mod source;
mod ssh;
mod state;
// Execution-target identity (`local`, `ssh:<host>`) plus the fencing that stops
// a mutation prepared for one machine from running on another.
mod target;
mod updater;
mod views;
mod which;
mod winproc;
mod worktreeclean;
mod worktreeloc;
mod zero;

use std::sync::atomic::Ordering;
use std::time::Duration;

use tauri::{Emitter, Manager, WindowEvent};

use crate::commands::{AgentDetectedEvent, GitStatusEvent};
use crate::model::AppData;
use crate::persistence::PersistenceManager;
use crate::state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Enrich `PATH` for a macOS GUI launch (Finder/Dock omit the login-shell
    // `PATH`, so Homebrew/npm/version-manager CLIs would otherwise be invisible
    // to agent/`gh`/editor detection and to PTY shells). Must run first, before
    // any child is spawned or any thread reads `PATH`. A no-op off macOS.
    crate::path_env::enrich_for_gui_launch();

    tauri::Builder::default()
        .manage(views::ViewStore::default())
        .register_asynchronous_uri_scheme_protocol("uxnan-view", |_ctx, request, responder| {
            let method = request.method().as_str().to_owned();
            let path = request.uri().path().to_owned();
            let store = _ctx.app_handle().state::<views::ViewStore>();
            let response = views::response_for_uri(&method, &path, &store);
            responder.respond(response);
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        // In-app auto-updater (Settings → Updates). Endpoints are set per channel
        // at runtime in `updater.rs`; the pubkey for signature verification comes
        // from `tauri.conf.json`. Desktop-only — harmless until signed releases
        // exist (check just finds nothing / fails to verify; the app runs fine).
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Restore the main window's last size/position/maximized state on launch
        // and save it on exit (so the app reopens where the user left it). The
        // window config provides the first-run defaults.
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            // The host engines the installer carries, one per platform, for the
            // app to put on a remote host (`ssh::engine`).
            if let Ok(resources) = app.path().resource_dir() {
                ssh::engine::set_bundled_dir(resources.join("host-engine"));
            }
            // The native half of the keyboard layer (`keyboard.rs`). On macOS
            // the app builds its own menu bar — the default one binds Close
            // Window to ⌘W and quits without the app's shutdown (`menu.rs`);
            // the UI fills in its commands once it has loaded.
            app.manage(keyboard::KeyboardState::default());
            #[cfg(target_os = "macos")]
            {
                crate::menu::install(app.handle(), &keyboard::Snapshot::default())?;
                app.on_menu_event(|app, event| crate::menu::on_event(app, event.id().as_ref()));
            }
            // Resolve the app data directory (the OS-specific one, unless
            // `UXNAN_DATA_DIR` points the process at a disposable profile) and
            // load (or default) the persisted state, then publish it as managed
            // state.
            let data_dir = crate::datadir::resolve(app.path().app_data_dir()?);
            // Arm post-mortem diagnostics before anything else can fail: this is
            // what turns "the app went black and I had to force-close it" from an
            // unanswerable report into a log line. Also reports whether the
            // previous session ever reached its clean exit path.
            crate::diagnostics::init(&data_dir, &crate::updater::app_version());
            crate::diagnostics::install_panic_hook();
            let persistence = PersistenceManager::new(&data_dir);
            let mut data = persistence.load().unwrap_or_else(|err| {
                let message = format!("failed to load persisted state ({err}); starting fresh");
                crate::diagnostics::log(crate::diagnostics::Level::Error, "persistence", &message);
                eprintln!("[uxnan-desktop] {message}");
                AppData::default()
            });
            // Seed terminal profiles when missing (state persisted before they
            // existed, or a fresh install where load() returned defaults anyway).
            data.settings.ensure_terminal_profiles();
            // Drop agent cache entries past their 7-day TTL (spec 02d §1.5).
            data.prune_agent_cache(crate::hooks::now_secs());
            // The reporters moved out of this profile and into the machine's
            // shared directory, so an agent the person wired by hand with the
            // generic wrapper names a file that is no longer there — and that
            // path is its *launch command*, not a reporting detail. Move it
            // with them, once, and persist it so the setting they can see in
            // Settings → Agents matches what actually runs.
            if let Some(shared) = crate::agent_hooks::shared_hooks_dir() {
                let moved = crate::agent_hooks::repoint_profiles(
                    &mut data.settings.agent_profiles,
                    &data_dir.join("hooks"),
                    &shared,
                );
                if moved > 0 {
                    crate::diagnostics::log(
                        crate::diagnostics::Level::Info,
                        "hooks",
                        &format!("moved {moved} hand-wired reporter path(s) to {shared:?}"),
                    );
                    if let Err(err) = persistence.save(&data) {
                        crate::diagnostics::log(
                            crate::diagnostics::Level::Warn,
                            "hooks",
                            &format!("the moved reporter paths could not be saved ({err}); they are correct for this run and will be written on the next save"),
                        );
                    }
                }
            }
            // Whether to auto-install the Claude hooks block this launch (off once
            // the user uninstalls). Captured before `data` moves into the state.
            let auto_install_hooks = data.settings.auto_install_hooks;
            let state = AppState::new(persistence, data, data_dir.clone());
            let git_watch = state.git_watch.clone();
            let focused = state.focused.clone();
            let hook_slot = state.hook.clone();
            let hook_install_slot = state.hook_install.clone();
            let resources = state.resources.clone();
            let control_token = state.control_token.clone();
            let bridge = state.bridge.clone();
            app.manage(state);
            app.manage(browser::BrowserHost::default());
            app.manage(browser::approval::Approvals::default());

            // The bridge client (`bridgeclient`): parked while the mode is
            // `off`; otherwise it connects (and, in `managed` mode — a fresh
            // install's default — makes sure the bridge runs as the user's
            // service, installing the runtime this app carries when there is
            // no bridge at all) and keeps reconnecting.
            bridge.set_runtime(
                app.path()
                    .resource_dir()
                    .ok()
                    .map(|r| r.join(crate::bridgeclient::runtime::RESOURCE_DIR)),
                crate::bridgeclient::runtime::runtime_root(),
            );
            crate::bridgeclient::spawn(app.handle().clone(), bridge);

            // Resource observability sampler (`resources.rs`). Fully parked —
            // no timer, no process-table walks — until a consumer subscribes
            // (the backend popover) or the opt-in orphan sweep is enabled.
            crate::resources::spawn_collector(app.handle().clone(), resources);

            // Delete worktree folders a previous run moved aside but never
            // finished deleting (a crash, or the app closing mid-delete). Only
            // entries this app named, inside a trash folder inside a managed
            // root — so a leftover costs disk, never data.
            let sweep_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let roots = {
                    let state = sweep_handle.state::<AppState>();
                    crate::commands::managed_roots(&state).await
                };
                let swept = crate::worktreeclean::sweep_trash(&roots).await;
                // Also drop group folders left holding nothing but their marker:
                // a marker that outlives its repository is read as a live claim
                // by the next project of the same name.
                let pruned = crate::worktreeclean::prune_empty_groups(&roots).await;
                if swept > 0 || pruned > 0 {
                    crate::diagnostics::log(
                        crate::diagnostics::Level::Info,
                        "worktrees",
                        &format!(
                            "swept {swept} leftover worktree folder(s) and {pruned} empty group(s)"
                        ),
                    );
                }
            });

            // Upgrade cleanup: versions before the per-launch MCP registration
            // wrote a `uxnan-browser` server into each CLI's user-global config,
            // where it outlived the app and made agents launched *outside* uxnan
            // report a broken MCP server. Remove any that are still there (and any
            // stale per-window launch config). Removal-only and best-effort.
            let mcp_sweep_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    crate::mcpinject::sweep_legacy(&mcp_sweep_handle);
                })
                .await;
            });

            // Read the installed OpenCode's version off the startup path, so the
            // first terminal does not wait on `opencode --version` to learn how
            // OpenCode is launched and registered (`mcpinject.rs`).
            tauri::async_runtime::spawn(async {
                crate::agentcli::opencode_major_version().await;
            });

            // Start the app's local server (`control::server`): hook reports,
            // the browser shim, MCP and the control RPC, on one loopback port.
            // On success, publish the hook coordinates (+ the endpoint-file path
            // it writes to `<data>/hooks/`) so `pty_create` can inject them into
            // every terminal, and write the control discovery file so
            // `uxnan-cli` can find the app from any shell.
            //
            // Two directories, and the split is the point: **this instance's
            // coordinates** live in its own profile (`<data>/hooks/endpoint.*`,
            // injected per terminal), while the **reporters** live once per
            // machine (`agent_hooks::shared_hooks_dir`) because the agent
            // configs that name them are themselves one per machine.
            let hook_handle = app.handle().clone();
            let endpoint_dir = data_dir.join("hooks");
            let hooks_dir_for_server = endpoint_dir.clone();
            let discovery_dir = data_dir.clone();
            let mcp_config_handle = hook_handle.clone();
            tauri::async_runtime::spawn(async move {
                let launch_token = uuid::Uuid::new_v4().to_string();
                // The token the Uxnan bridge's agents present (`desktop/attach`):
                // its own, so they are scoped as chat agents, never as a
                // terminal or as the user's shell.
                let bridge_token = format!(
                    "{}{}",
                    uuid::Uuid::new_v4().simple(),
                    uuid::Uuid::new_v4().simple()
                );
                match crate::control::server::start(
                    hook_handle.clone(),
                    launch_token,
                    control_token.clone(),
                    bridge_token.clone(),
                    hooks_dir_for_server,
                )
                .await
                {
                    Ok(started) => {
                        {
                            let state = hook_handle.state::<crate::state::AppState>();
                            let enabled = state.data.read().await.settings.browser.mcp_enabled;
                            state.bridge.set_tools_enabled(enabled).await;
                            state
                                .bridge
                                .set_desktop_tools(crate::bridgeclient::DesktopTools {
                                    mcp_url: crate::mcpinject::mcp_endpoint(&started.hook.url),
                                    token: bridge_token,
                                })
                                .await;
                        }
                        // Write Claude Code's per-launch MCP config for this
                        // window now that the endpoint is known, so it is on disk
                        // before the first agent is launched (`mcpinject.rs`).
                        let endpoint = crate::mcpinject::mcp_endpoint(&started.hook.url);
                        crate::mcpinject::ensure_claude_config(&mcp_config_handle, &endpoint);
                        if crate::control::discovery::write(
                            &discovery_dir,
                            &started.origin,
                            &control_token.read().await,
                        )
                        .is_none()
                        {
                            crate::diagnostics::log(
                                crate::diagnostics::Level::Error,
                                "control",
                                "control discovery file not written; uxnan-cli cannot find this app from outside",
                            );
                        }
                        *hook_slot.write().await = Some(started.hook);
                    }
                    Err(err) => {
                        let message = format!("local server failed to start: {err}");
                        crate::diagnostics::log(
                            crate::diagnostics::Level::Error,
                            "hooks",
                            &message,
                        );
                        eprintln!("[uxnan-desktop] {message}");
                    }
                }
            });

            // Write the bundled per-agent hook scripts to the machine's shared
            // hooks directory so the Settings → Agents → Hooks pane can install
            // the ready-made configs. Best-effort: a failure here doesn't break
            // the app (precise hook reporting still works; the one-click
            // install is just unavailable).
            //
            // Anything an older build left inside this profile goes: the
            // registrations are rewritten below to the shared path, so those
            // copies are orphans — and an orphan reporter is exactly what a
            // deleted development profile used to leave behind.
            let removed = crate::agent_hooks::clear_profile_scripts(&endpoint_dir);
            if removed > 0 {
                crate::diagnostics::log(
                    crate::diagnostics::Level::Info,
                    "hooks",
                    &format!("removed {removed} reporter(s) from {endpoint_dir:?}; they live in the machine's shared hooks directory now"),
                );
            }
            match crate::agent_hooks::install_shared_scripts() {
                Ok(install) => {
                    // Auto-install the managed hooks for every supported agent
                    // (Claude Code, Codex, OpenCode, Pi, Grok, Antigravity, …) so precise states
                    // work out of the box. Idempotent; a failure for one agent does
                    // not abort the others. Skipped when the user opted out.
                    if auto_install_hooks {
                        crate::agent_hooks::install_all(
                            &install,
                            &crate::agentcli::command_installed,
                            crate::agent_hooks::Reach::EveryKnownAgent,
                        );
                    }
                    let slot = hook_install_slot;
                    tauri::async_runtime::spawn(async move {
                        *slot.write().await = Some(install);
                    });
                }
                Err(err) => {
                    let message = format!("hook scripts not installed: {err}");
                    crate::diagnostics::log(crate::diagnostics::Level::Warn, "hooks", &message);
                    eprintln!("[uxnan-desktop] {message}");
                }
            }

            // The bundled `uxnan-cli`: a shim in the user's own shell, refreshed
            // on every start (see `control::cli`). Best-effort: a shim that
            // cannot be written is logged, never fatal — every terminal the app
            // opens still gets the sidecar on its PATH. A development build
            // never touches it: cargo puts its `uxnan-cli` next to the debug
            // app, and re-pointing the person's shim at it would leave their
            // shell talking to the `-dev` profile instead of their app.
            match crate::control::cli::bundled() {
                Some(_) if cfg!(debug_assertions) => {}
                Some(bundled) => {
                    if let Err(err) = crate::control::cli::ensure_shim(&bundled) {
                        crate::diagnostics::log(
                            crate::diagnostics::Level::Warn,
                            "cli",
                            &format!("uxnan-cli shim not installed: {err}"),
                        );
                    }
                }
                None => crate::diagnostics::log(
                    crate::diagnostics::Level::Warn,
                    "cli",
                    "uxnan-cli is not bundled with this build (built without the sidecar overlay)",
                ),
            }

            // The main window, created here rather than from the config so its
            // web inspector exists only in development builds: in a release, F12
            // or Ctrl+Shift+I must not open DevTools on the app itself (the
            // integrated browser's pages keep theirs — the `devtools` feature).
            // Created after every piece of state is managed, so the UI never
            // calls a command whose state is missing.
            let main_config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .cloned()
                .ok_or("the main window is missing from tauri.conf.json")?;
            let main = tauri::WebviewWindowBuilder::from_config(app.handle(), &main_config)?
                .devtools(cfg!(debug_assertions))
                .build()?;
            keyboard::quiet_engine_keys(&main);

            // Pause the git watcher while the window is unfocused, and take the
            // desktop pet window down with the main window — with the pet still
            // open the app would keep running, headless but for the pet, after
            // the main window is gone.
            if let Some(window) = app.get_window("main") {
                let focused_for_event = focused.clone();
                let handle_for_close = app.handle().clone();
                window.on_window_event(move |event| match event {
                    WindowEvent::Focused(is_focused) => {
                        focused_for_event.store(*is_focused, Ordering::Relaxed);
                    }
                    WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => {
                        if let Some(pet) =
                            handle_for_close.get_webview_window(crate::commands::PET_WINDOW_LABEL)
                        {
                            let _ = pet.destroy();
                        }
                    }
                    _ => {}
                });
            }

            // The one writer of `save_soon` requests (the agents' reported
            // state): the latest state, at most once per coalescing window.
            let persist_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let state = persist_handle.state::<AppState>();
                loop {
                    state.persistence.next_coalesced().await;
                    let data = state.data.read().await;
                    let _ = state.persistence.save(&data);
                }
            });

            // Background git watcher: poll the watched worktree every 3 s (paused
            // when unfocused) and emit `git:status-changed` only when it changes.
            let handle = app.handle().clone();
            let focused_for_agent = focused.clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(3));
                interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
                let mut last: Option<String> = None;
                loop {
                    interval.tick().await;
                    if !focused.load(Ordering::Relaxed) {
                        continue;
                    }
                    let Some(path) = git_watch.read().await.clone() else {
                        continue;
                    };
                    // One working-tree scan per tick: `status_with_summary`
                    // returns the file list, ahead/behind and HEAD from a single
                    // `git2` walk plus a ref lookup instead of two tree scans.
                    let (files, status, head) = crate::git::status_with_summary(&path)
                        .await
                        .unwrap_or_default();
                    let payload = GitStatusEvent {
                        path,
                        files,
                        ahead: status.ahead,
                        behind: status.behind,
                        unpublished: status.unpublished,
                        head,
                    };
                    let snapshot = serde_json::to_string(&payload).ok();
                    if snapshot != last {
                        last = snapshot;
                        let _ = handle.emit("git:status-changed", &payload);
                    }
                }
            });

            // Background agent watcher: every 2 s scan each terminal's process
            // tree for a known agent command and emit `agent:detected` on change,
            // so a terminal that runs (or stops running) any agent updates its
            // sidebar row + tab name — even one the user typed by hand. Paused
            // while the window is unfocused (like the git watcher); a re-scan
            // happens on the first tick after focus returns.
            let agent_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(2));
                interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
                let mut table = crate::procscan::Table::default();
                let mut last: std::collections::HashMap<String, Option<String>> =
                    std::collections::HashMap::new();
                loop {
                    interval.tick().await;
                    if !focused_for_agent.load(Ordering::Relaxed) {
                        continue;
                    }
                    let state = agent_handle.state::<AppState>();
                    let pids = state.pty.live_pids();
                    if pids.is_empty() {
                        last.clear();
                        continue;
                    }
                    let commands = state.agent_commands.read().await.clone();
                    // A blocking walk of the whole process table: on a blocking
                    // thread (moving the table in and back out) rather than
                    // stalling this Tokio worker.
                    table = tokio::task::spawn_blocking(move || {
                        table.refresh();
                        table
                    })
                    .await
                    .expect("agent scan task panicked");
                    let mut live = std::collections::HashSet::new();
                    for (pty_id, pid) in pids {
                        live.insert(pty_id.clone());
                        let command = table.agent_of(pid, &commands);
                        if last.get(&pty_id) != Some(&command) {
                            last.insert(pty_id.clone(), command.clone());
                            // Keep the resource monitor's terminal link in step,
                            // so that terminal's subtree is attributed to the
                            // agent (by kind) on the next resource sample.
                            state.resources.set_terminal_agent(&pty_id, command.clone());
                            let _ = agent_handle
                                .emit("agent:detected", AgentDetectedEvent { pty_id, command });
                        }
                    }
                    last.retain(|id, _| live.contains(id));
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Automations (spec 02f): the definition on disk and the OS task
            // always move together, so every mutation returns the resulting
            // scheduler status.
            automations::commands::automations_list,
            automations::commands::automations_save,
            automations::commands::automations_set_enabled,
            automations::commands::automations_delete,
            automations::commands::automations_seed_examples,
            automations::commands::automations_runs,
            automations::commands::automations_runs_dir,
            automations::commands::automations_run_now,
            automations::commands::automations_scheduler_status,
            automations::commands::automations_scheduler_supported,
            bridgeclient::commands::bridge_client_status,
            bridgeclient::commands::bridge_client_retry,
            bridgeclient::commands::bridge_call,
            bridgeclient::commands::bridge_hosts_status,
            commands::host_bridge_status,
            commands::host_bridge_install,
            commands::host_bridge_supervise,
            commands::host_bridge_set_lan,
            bridgeclient::commands::bridge_host_retry,
            bridgeclient::commands::bridge_install_probe,
            bridgeclient::commands::bridge_install,
            bridgeclient::commands::bridge_uninstall,
            bridgeclient::commands::bridge_restart,
            bridgeclient::commands::bridge_pairing_qr,
            commands::get_app_state,
            commands::update_settings,
            commands::quick_commands_set,
            commands::pets_list,
            commands::pets_sheet,
            commands::pets_scan,
            commands::pets_codex_dir,
            commands::pets_import,
            commands::pets_delete,
            commands::pet_window_show,
            commands::pet_window_hide,
            commands::pet_focus_main,
            commands::ping,
            commands::resources_summary,
            commands::resources_subscribe,
            commands::resources_unsubscribe,
            commands::resources_set_policy,
            commands::resources_export,
            commands::mcp_info,
            commands::pty_create,
            commands::pty_write,
            commands::pty_paste_submit,
            commands::pty_resize,
            commands::pty_close,
            commands::pty_stop_agent,
            commands::repo_add,
            commands::repo_remove,
            commands::repo_list,
            commands::repo_update,
            commands::repo_probe_git,
            control::bridge::control_respond,
            control::bridge::control_notify,
            commands::repo_set_branch_icon,
            commands::repo_reorder,
            commands::repo_set_worktree_order,
            commands::repo_set_worktree_root,
            commands::repo_remote_owner,
            commands::repos_missing,
            commands::worktree_stale_scan,
            commands::worktree_prune,
            commands::branch_list,
            commands::git_identity,
            commands::worktree_preview_path,
            commands::worktree_cleanup_count,
            commands::worktree_cleanup_scan,
            commands::worktree_cleanup_sizes,
            commands::worktree_cleanup_remove,
            commands::worktree_create,
            commands::worktree_remove,
            commands::worktree_list,
            commands::branch_integrated,
            commands::ssh_config_hosts,
            commands::ssh_config_resolve,
            commands::ssh_hosts_list,
            commands::ssh_host_add,
            commands::ssh_host_remove,
            commands::ssh_host_trust,
            commands::ssh_host_connect,
            commands::ssh_host_answer,
            commands::ssh_host_cancel,
            commands::ssh_host_replace_key,
            commands::ssh_host_update,
            commands::ssh_host_set_carrier,
            commands::ssh_host_carrier,
            commands::ssh_host_disconnect,
            commands::ssh_hosts_connected,
            commands::ssh_hosts_resumable,
            commands::ssh_host_inventory,
            commands::ssh_browse_dirs,
            commands::ssh_host_doctor,
            commands::ssh_host_sessions,
            commands::ssh_host_session_end,
            commands::ssh_ports_listening,
            commands::ssh_forward_open,
            commands::ssh_forward_close,
            commands::ssh_forwards,
            commands::ssh_repo_add,
            commands::browse_dirs,
            commands::fs_list_dir,
            commands::fs_read_file,
            commands::fs_read_data_url,
            commands::fs_read_attachment,
            commands::fs_is_dir,
            commands::fs_write_file,
            commands::fs_path_exists,
            commands::term_buffers_get,
            commands::term_buffers_set,
            commands::fs_rename,
            commands::fs_create_file,
            commands::fs_create_dir,
            commands::fs_delete,
            commands::fs_duplicate,
            commands::fs_search_files,
            commands::fs_search_content,
            commands::zero_session,
            commands::image_fetch_data_url,
            commands::fs_set_watch,
            commands::git_watch_repos,
            commands::browse_set_watch,
            commands::reveal_path,
            commands::editors_detect,
            commands::native_text_editor,
            commands::open_in_editor,
            fonts::list_system_fonts,
            commands::open_url,
            views::view_stage,
            commands::open_external,
            browser::host::browser_open,
            browser::host::browser_navigate,
            browser::host::browser_set_bounds,
            browser::host::browser_set_visible,
            browser::host::browser_back,
            browser::host::browser_forward,
            browser::host::browser_reload,
            browser::host::browser_stop,
            browser::host::browser_zoom,
            browser::host::browser_devtools,
            browser::host::browser_refresh,
            browser::host::browser_close,
            browser::host::browser_sessions,
            browser::host::browser_capture,
            browser::approval::browser_approval_answer,
            browser::approval::browser_approvals,
            commands::git_diff_head,
            commands::git_review,
            commands::git_repo_status,
            commands::set_terminal_layout,
            commands::set_orchestration_runs,
            commands::agents_detect,
            commands::git_numstat,
            commands::git_diff,
            commands::git_image_diff,
            commands::git_stage,
            commands::git_unstage,
            commands::git_stage_all,
            commands::git_unstage_all,
            commands::git_discard,
            commands::git_apply,
            commands::git_commit,
            commands::git_log,
            commands::git_show,
            commands::git_set_watch,
            commands::git_fetch,
            commands::git_push,
            commands::git_pull,
            commands::git_generate_commit_message,
            commands::generate_conversation_title,
            commands::ai_commit_agents,
            commands::ai_commit_models,
            commands::agent_run_headless,
            commands::agent_cancel_job,
            commands::set_agent_commands,
            commands::get_hook_info,
            commands::agent_states,
            commands::set_prevent_sleep,
            commands::get_hook_install,
            commands::list_agent_hooks,
            commands::host_hooks,
            commands::host_hook_set,
            commands::host_hook_config,
            commands::install_agent_hooks,
            commands::uninstall_agent_hooks,
            commands::render_agent_hooks_config,
            commands::install_all_hooks,
            commands::get_hook_scripts,
            updater::app_version,
            updater::updater_check,
            updater::updater_download,
            updater::updater_staged,
            updater::updater_discard_staged,
            updater::updater_install,
            commands::source_status,
            commands::source_context,
            commands::source_item_kind,
            commands::source_change_list,
            commands::source_change_view,
            commands::source_change_diff,
            commands::source_timeline,
            commands::source_review_threads,
            commands::source_change_create,
            commands::source_branches,
            commands::source_merge_info,
            commands::source_change_update_branch,
            commands::source_change_ready,
            commands::source_change_disable_auto_merge,
            commands::source_change_edit,
            commands::source_work_item_edit,
            commands::source_change_add_reviewers,
            commands::source_labels,
            commands::source_assignees,
            commands::source_change_comment,
            commands::source_change_review,
            commands::source_change_set_open,
            commands::source_change_merge,
            commands::source_change_checkout,
            commands::source_work_item_list,
            commands::source_work_item_view,
            commands::source_work_item_comment,
            commands::source_work_item_set_open,
            commands::source_work_item_create,
            commands::source_work_item_develop,
            commands::source_pipeline_list,
            commands::source_pipeline_log,
            commands::source_pipeline_rerun,
            commands::source_pipeline_cancel,
            commands::source_rate_limit,
            commands::source_notifications_count,
            commands::source_clone,
            commands::source_ai_draft_description,
            commands::diagnostics_log,
            commands::diagnostics_report,
            keyboard::keyboard_set_commands,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            // Tear down when the app exits: after its last window closed
            // (`ExitRequested`) or when macOS ends it without one — the Dock's
            // Quit, logging out (`Exit`). Runs once whichever comes first.
            if matches!(
                event,
                tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
            ) {
                static SHUT_DOWN: std::sync::atomic::AtomicBool =
                    std::sync::atomic::AtomicBool::new(false);
                if SHUT_DOWN.swap(true, std::sync::atomic::Ordering::SeqCst) {
                    return;
                }
                // Kill every live PTY child, so no shell/agent is left running
                // in the background.
                if let Some(state) = app_handle.try_state::<AppState>() {
                    // What was asked to be written soon, written now.
                    if state.persistence.take_pending() {
                        let data = state.data.blocking_read();
                        let _ = state.persistence.save(&data);
                    }
                    state.pty.close_all();
                    // Release any keep-awake helper (kills caffeinate /
                    // systemd-inhibit on macOS/Linux) so none is left running.
                    state.power.set(false);
                    // The bridge is the user's service: it keeps serving the
                    // phone after the desktop closes, so nothing stops it here.
                    // The control token dies with the server: remove the file
                    // that carries it (a client also checks pid + start time,
                    // so an unclean exit leaves nothing usable either).
                    crate::control::discovery::remove(&state.data_dir);
                }
                // The browser MCP needs no teardown: it is registered per launch,
                // inside the process uxnan spawns, and never in a config file the
                // user keeps — so an unclean exit leaves nothing behind either
                // (see `mcpinject.rs`).
                //
                // Last: disarm the session marker. Reaching this point is what
                // makes the next launch report a *clean* previous session, so it
                // runs after the other teardown rather than before it.
                if let Some(sink) = crate::diagnostics::sink() {
                    sink.mark_clean_shutdown();
                }
            }
        });
}
