import 'package:equatable/equatable.dart';

/// One file a turn changed (`TurnChangedFile` in the shared contract).
class TurnChangedFile extends Equatable {
  /// Creates a [TurnChangedFile].
  const TurnChangedFile({
    required this.path,
    required this.status,
    this.additions = 0,
    this.deletions = 0,
    this.binary = false,
  });

  /// Reads one entry of `TurnChanges.files`; null when malformed.
  static TurnChangedFile? fromJson(Object? json) {
    if (json is! Map) return null;
    final path = json['path'];
    final status = json['status'];
    if (path is! String || path.isEmpty) return null;
    return TurnChangedFile(
      path: path,
      status: status == 'added' || status == 'deleted'
          ? status as String
          : 'modified',
      additions: _int(json['additions']),
      deletions: _int(json['deletions']),
      binary: json['binary'] == true,
    );
  }

  /// Path relative to the repository's top-level folder.
  final String path;

  /// `added`, `modified` or `deleted`.
  final String status;

  /// Lines added (0 for a binary file).
  final int additions;

  /// Lines removed (0 for a binary file).
  final int deletions;

  /// A binary file: its lines are not counted.
  final bool binary;

  @override
  List<Object?> get props => [path, status, additions, deletions, binary];
}

/// What a turn changed in its folder's repository, as the bridge measured it
/// between the snapshots it took before and after the turn (`Turn.changes`).
class TurnChanges extends Equatable {
  /// Creates a [TurnChanges].
  const TurnChanges({
    required this.fileCount,
    required this.additions,
    required this.deletions,
    this.files = const [],
    this.undone = false,
    this.overlapped = false,
  });

  /// Reads `Turn.changes`; null when absent or malformed.
  static TurnChanges? fromJson(Object? json) {
    if (json is! Map) return null;
    final files = json['files'];
    return TurnChanges(
      fileCount: _int(json['fileCount']),
      additions: _int(json['additions']),
      deletions: _int(json['deletions']),
      files: _files(files),
      undone: json['undone'] == true,
      overlapped: json['overlapped'] == true,
    );
  }

  /// How many files changed (may be more than [files] lists).
  final int fileCount;

  /// Lines added across the files.
  final int additions;

  /// Lines removed across the files.
  final int deletions;

  /// The changed files, as many as the bridge lists.
  final List<TurnChangedFile> files;

  /// The changes were put back: the files are as before the turn.
  final bool undone;

  /// Another conversation worked in the same repository at the same time.
  final bool overlapped;

  @override
  List<Object?> get props =>
      [fileCount, additions, deletions, files, undone, overlapped];
}

/// A turn that ended on its agent's usage limit (`Turn.usageLimit`), its
/// ages turned into moments on this phone's clock when they arrived — the
/// bridge sends "in how long", never "at what time", because two clocks never
/// agree.
class TurnUsageLimit extends Equatable {
  /// Creates a [TurnUsageLimit].
  const TurnUsageLimit({required this.agentId, this.resetsAt, this.continueAt});

  /// Reads `Turn.usageLimit` received at [receivedAt]; null when malformed.
  static TurnUsageLimit? fromJson(Object? json, DateTime receivedAt) {
    if (json is! Map) return null;
    final agentId = json['agentId'];
    if (agentId is! String || agentId.isEmpty) return null;
    DateTime? after(Object? ms) =>
        ms is num ? receivedAt.add(Duration(milliseconds: ms.toInt())) : null;
    return TurnUsageLimit(
      agentId: agentId,
      resetsAt: after(json['resetsInMs']),
      continueAt: after(json['continueInMs']),
    );
  }

  /// The agent whose limit was reached.
  final String agentId;

  /// When the limit resets, when the agent said.
  final DateTime? resetsAt;

  /// When the bridge sends "continue" on the conversation, when scheduled.
  final DateTime? continueAt;

  @override
  List<Object?> get props => [agentId, resetsAt, continueAt];
}

/// What the bridge measured about one ended turn.
class TurnOutcome extends Equatable {
  /// Creates a [TurnOutcome].
  const TurnOutcome({this.changes, this.usageLimit});

  /// Reads a turn's `changes` and `usageLimit` (a `turn/list` turn, a
  /// `stream/turn/updated` notification — the same fields).
  factory TurnOutcome.fromJson(
    Map<dynamic, dynamic> json,
    DateTime receivedAt,
  ) =>
      TurnOutcome(
        changes: TurnChanges.fromJson(json['changes']),
        usageLimit: TurnUsageLimit.fromJson(json['usageLimit'], receivedAt),
      );

  /// The files the turn changed, when it changed any.
  final TurnChanges? changes;

  /// The usage limit it ended on, when it did.
  final TurnUsageLimit? usageLimit;

  /// Nothing to show.
  bool get isEmpty => changes == null && usageLimit == null;

  @override
  List<Object?> get props => [changes, usageLimit];
}

/// `turn/changes`: a turn's whole diff, every file listed.
class TurnChangesDiff extends Equatable {
  /// Creates a [TurnChangesDiff].
  const TurnChangesDiff({
    required this.diff,
    required this.files,
    this.truncated = false,
  });

  /// Reads a `turn/changes` result.
  factory TurnChangesDiff.fromJson(Map<dynamic, dynamic> json) {
    final files = json['files'];
    return TurnChangesDiff(
      diff: json['diff'] is String ? json['diff'] as String : '',
      files: _files(files),
      truncated: json['truncated'] == true,
    );
  }

  /// The unified diff of every file.
  final String diff;

  /// Every changed file.
  final List<TurnChangedFile> files;

  /// The diff was cut at a file boundary (every file is still listed).
  final bool truncated;

  @override
  List<Object?> get props => [diff, files, truncated];
}

int _int(Object? value) => value is num ? value.toInt() : 0;

List<TurnChangedFile> _files(Object? value) => value is List
    ? value.map(TurnChangedFile.fromJson).whereType<TurnChangedFile>().toList()
    : const [];
