/// How much the agent may do before it asks (spec 02a — access modes). Each
/// mode means the same on every agent; an agent offers only the ones it can
/// honor (`AgentCapabilities.accessModes`). The mode new agent work starts in
/// is one setting the PC's bridge owns (`BridgeSettings.accessMode`, see
/// `PcPreferences.accessMode`); a conversation keeps its own.
enum ApprovalMode {
  /// Every action with a side effect (writing, running a command, the
  /// network, a path outside the project) waits for the person.
  requestApproval,

  /// Works without asking inside the project; what goes beyond it is decided
  /// by the CLI's own reviewer where it has one.
  approveForMe,

  /// No prompts and no sandbox: the CLI's own bypass.
  fullAccess,

  /// Reads and plans; writes and runs nothing.
  plan;

  /// What the bridge's shared setting is until a person picks another
  /// (`DEFAULT_ACCESS_MODE`): full access is always someone's choice.
  static const ApprovalMode shared = ApprovalMode.approveForMe;

  /// The modes that let an agent act, from the one that asks most.
  static const List<ApprovalMode> _acting = [
    requestApproval,
    approveForMe,
    fullAccess,
  ];

  /// The mode an agent offering [offered] runs in when [wanted] is asked for
  /// — the rule the bridge applies before a turn (`resolveAccessMode`):
  /// [wanted] when offered; else the most permissive offered mode that asks
  /// more (never more access than chosen); else the agent's most cautious
  /// acting mode; [plan] only when asked for or all the agent has. Null when
  /// the agent offers no mode.
  static ApprovalMode? resolve(
    List<ApprovalMode> offered,
    ApprovalMode wanted,
  ) {
    if (offered.isEmpty) return null;
    if (offered.contains(wanted)) return wanted;
    final acting = _acting.where(offered.contains).toList();
    if (acting.isEmpty) return offered.first;
    final rank = _acting.indexOf(wanted);
    if (rank < 0) return acting.first;
    final cautious = acting.where((m) => _acting.indexOf(m) < rank).toList();
    return cautious.isNotEmpty ? cautious.last : acting.first;
  }

  /// The mode a wire name (`thread.accessMode`) stands for, or null.
  static ApprovalMode? fromName(Object? name) {
    for (final mode in values) {
      if (mode.name == name) return mode;
    }
    return null;
  }
}
