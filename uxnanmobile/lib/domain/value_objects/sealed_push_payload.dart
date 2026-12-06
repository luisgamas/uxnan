import 'package:equatable/equatable.dart';
import 'package:uxnan/core/constants/protocol_constants.dart';

/// What a background push is about (spec contract `PushEventKind`).
enum PushEventKind {
  /// A turn ended with a reply.
  turnCompleted,

  /// A turn ended with an error.
  turnError,

  /// An agent waits for an approval.
  approval,

  /// An agent waits for an answer to its question.
  question,

  /// That approval or question was settled: take its notification back.
  resolved;

  /// The kind with this wire name, or `null`.
  static PushEventKind? fromWire(Object? value) {
    for (final kind in values) {
      if (kind.name == value) return kind;
    }
    return null;
  }
}

/// The plaintext of a sealed background push, which only this phone can open
/// (spec contract `SealedPushPayload`, architecture/02a §5.9.5). Mirrors
/// `parseSealedPushPayload` in `shared/`: unknown fields are dropped, labels
/// and the preview are cut to their limits, and anything malformed is refused.
class SealedPushPayload extends Equatable {
  /// Creates a [SealedPushPayload].
  const SealedPushPayload({
    required this.id,
    required this.kind,
    required this.threadId,
    this.turnId,
    this.requestId,
    this.title,
    this.agent,
    this.project,
    this.preview,
  });

  /// Reads an opened payload, or `null` when it is not one this version
  /// understands.
  static SealedPushPayload? tryParse(Object? json) {
    if (json is! Map) return null;
    if (json['v'] != 1) return null;
    final id = json['id'];
    if (id is! String || !_idPattern.hasMatch(id)) return null;
    final kind = PushEventKind.fromWire(json['kind']);
    if (kind == null) return null;
    final threadId = json['threadId'];
    if (threadId is! String || threadId.isEmpty) return null;
    final texts = <String, String?>{};
    for (final field in const [
      'turnId',
      'requestId',
      'title',
      'agent',
      'project',
      'preview',
    ]) {
      final value = json[field];
      if (value != null && value is! String) return null;
      texts[field] = (value as String?)?.isEmpty ?? true ? null : value;
    }
    final turnId = texts['turnId'];
    final requestId = texts['requestId'];
    final needsRequest = kind == PushEventKind.approval ||
        kind == PushEventKind.question ||
        kind == PushEventKind.resolved;
    if (needsRequest && requestId == null) return null;
    if (kind != PushEventKind.resolved && turnId == null) return null;
    const label = ProtocolConstants.pushLabelMaxChars;
    return SealedPushPayload(
      id: id,
      kind: kind,
      threadId: threadId,
      turnId: turnId,
      requestId: requestId,
      title: _clip(texts['title'], label),
      agent: _clip(texts['agent'], label),
      project: _clip(texts['project'], label),
      preview: _clip(texts['preview'], ProtocolConstants.pushPreviewMaxChars),
    );
  }

  /// Random id (32 lowercase hex): a given push is shown once.
  final String id;

  /// What happened.
  final PushEventKind kind;

  /// The conversation it is about.
  final String threadId;

  /// The turn it is about (absent on [PushEventKind.resolved]).
  final String? turnId;

  /// The approval or question id.
  final String? requestId;

  /// The conversation's title.
  final String? title;

  /// The agent's display name.
  final String? agent;

  /// The project's name.
  final String? project;

  /// A short preview of the reply, error, approval or question.
  final String? preview;

  static final RegExp _idPattern = RegExp(r'^[0-9a-f]{32}$');

  /// Cuts [text] to [max] code points, ending with `…` when it was longer.
  static String? _clip(String? text, int max) {
    if (text == null) return null;
    final points = text.runes.toList();
    if (points.length <= max) return text;
    return '${String.fromCharCodes(points.take(max - 1))}…';
  }

  @override
  List<Object?> get props => [
        id,
        kind,
        threadId,
        turnId,
        requestId,
        title,
        agent,
        project,
        preview,
      ];
}
