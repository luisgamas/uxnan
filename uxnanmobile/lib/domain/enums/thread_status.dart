/// High-level state of a conversation thread.
enum ThreadStatus {
  /// Open: in the working set every client lists — the phone's conversation
  /// list, the desktop's sidebar (architecture/02a §5.8.16).
  active,

  /// The person is done with it for now (`thread/close`: closed here, by
  /// closing its desktop tab, or through the control surface). Nothing is
  /// deleted or stopped; it folds under its project's closed conversations
  /// and comes back to the list while it needs attention. Reopening it or
  /// sending it a message makes it [active] again.
  closed,

  /// The thread has been archived by the user.
  archived,

  /// The thread is currently syncing its history from the bridge.
  syncing,

  /// The thread is in an error state.
  error,
}
