//! Error types for the backend.
//!
//! `AppError` is the internal `Result` error (via `thiserror`). `CommandError`
//! is the serializable shape sent back to the Svelte frontend across the Tauri
//! command boundary — it never leaks internals beyond a stable `code` + message.

use serde::Serialize;

/// Internal backend error. Use this in module functions; convert to
/// [`CommandError`] at the Tauri command boundary.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("i/o error: {0}")]
    Io(#[from] std::io::Error),
    #[error("serialization error: {0}")]
    Serde(#[from] serde_json::Error),
    #[error("unsupported persistence schema version: {0}")]
    UnsupportedVersion(u32),
    #[error("pty error: {0}")]
    Pty(String),
    #[error("not found: {0}")]
    NotFound(String),
    #[error("git error: {0}")]
    Git(String),
    #[error("agent error: {0}")]
    Agent(String),
    #[error("invalid input: {0}")]
    Invalid(String),
    /// A host has no live session yet. Its own variant because it is not a
    /// *failure* the user has to read: it happens every time the app starts
    /// before a host is connected, and the interface should say "not connected
    /// yet" and retry once it is — not print an error over an empty panel.
    #[error("{0} is not connected")]
    NotConnected(String),
    /// A mutation was prepared for one execution target and would have run on
    /// another (see `target::check`). Always fatal to the call: nothing runs.
    #[error("execution target mismatch: {0}")]
    TargetMismatch(String),
    /// A run was ended on purpose — by the person, or by the engine tearing a
    /// run down. Its own variant because it is not a failure to report: a step
    /// somebody stopped must not read as a step that broke.
    #[error("cancelled")]
    Cancelled,
    #[error("updater error: {0}")]
    Updater(String),
    /// A source provider (GitHub, GitLab) refused or failed: its CLI's own
    /// message, verbatim, because that is the actionable part.
    #[error("source provider error: {0}")]
    Source(String),
}

/// The workspace engine's errors keep their meaning across the crate boundary:
/// a terminal that is gone is still `NotFound`, a refused PTY still `Pty`.
impl From<uxnan_workspace_engine::Error> for AppError {
    fn from(e: uxnan_workspace_engine::Error) -> Self {
        match e {
            uxnan_workspace_engine::Error::Pty(m) => AppError::Pty(m),
            uxnan_workspace_engine::Error::NotFound(m) => AppError::NotFound(m),
            uxnan_workspace_engine::Error::Io(e) => AppError::Io(e),
            uxnan_workspace_engine::Error::Invalid(m) => AppError::Invalid(m),
            uxnan_workspace_engine::Error::Json(e) => AppError::Serde(e),
            uxnan_workspace_engine::Error::Git(m) => AppError::Git(m),
            uxnan_workspace_engine::Error::Agent(m) => AppError::Agent(m),
            uxnan_workspace_engine::Error::Cancelled => AppError::Cancelled,
        }
    }
}

/// Serializable error returned to the frontend. `code` is a stable,
/// machine-readable identifier; `message` is human-readable detail.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    pub message: String,
    pub code: String,
}

impl CommandError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            code: code.into(),
        }
    }
}

impl From<uxnan_workspace_engine::Error> for CommandError {
    fn from(e: uxnan_workspace_engine::Error) -> Self {
        CommandError::from(AppError::from(e))
    }
}

impl From<AppError> for CommandError {
    fn from(e: AppError) -> Self {
        let code = match &e {
            AppError::Io(_) => "IO_ERROR",
            AppError::Serde(_) => "SERDE_ERROR",
            AppError::UnsupportedVersion(_) => "UNSUPPORTED_VERSION",
            AppError::Pty(_) => "PTY_ERROR",
            AppError::NotFound(_) => "NOT_FOUND",
            AppError::Git(_) => "GIT_ERROR",
            AppError::Agent(_) => "AGENT_ERROR",
            AppError::Invalid(_) => "INVALID_INPUT",
            AppError::NotConnected(_) => "NOT_CONNECTED",
            AppError::TargetMismatch(_) => "TARGET_MISMATCH",
            AppError::Cancelled => "CANCELLED",
            AppError::Updater(_) => "UPDATER_ERROR",
            AppError::Source(_) => "SOURCE_ERROR",
        };
        CommandError::new(code, e.to_string())
    }
}
