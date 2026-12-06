import 'package:uxnan/domain/value_objects/sealed_push_payload.dart';

/// Localized copy for the notifications the app raises — from the live session
/// (`PushRegistrar`) and from a sealed background push (`SealedPushHandler`).
///
/// A plain data holder with no Flutter/l10n dependency: the UI resolves the
/// strings from `AppLocalizations` and injects them, and the background
/// isolate builds them with `backgroundPushStrings()`.
class PushNotificationStrings {
  /// Creates a [PushNotificationStrings].
  const PushNotificationStrings({
    required this.turnCompletedBody,
    required this.turnErrorBody,
    required this.approvalNeededBody,
    required this.questionBody,
    required this.fallbackTitle,
  });

  /// Default English copy (used until the UI provides localized strings).
  const PushNotificationStrings.fallback()
      : turnCompletedBody = _fallbackCompleted,
        turnErrorBody = _fallbackError,
        approvalNeededBody = _fallbackApproval,
        questionBody = _fallbackQuestion,
        fallbackTitle = 'Uxnan';

  /// Body for a completed turn given the agent label, e.g. "Opencode replied".
  /// The notification's title is the thread's name (or [fallbackTitle]).
  final String Function(String agent) turnCompletedBody;

  /// Body for a failed turn given the agent label.
  final String Function(String agent) turnErrorBody;

  /// Body when an agent asks for an approval and waits, given its label.
  final String Function(String agent) approvalNeededBody;

  /// Body when an agent asks the user a question and waits, given its label.
  final String Function(String agent) questionBody;

  /// Title used when the thread's name is unknown.
  final String fallbackTitle;

  /// The title and body a sealed push shows: titled with the conversation,
  /// the body the event's sentence — or, for a reply, its preview — followed
  /// by the preview when there is one. `null` for [PushEventKind.resolved],
  /// which shows nothing.
  ({String title, String body})? forPush(SealedPushPayload push) {
    final agent = push.agent ?? fallbackTitle;
    final title = push.title ?? fallbackTitle;
    final preview = push.preview;
    String withPreview(String sentence) =>
        preview == null ? sentence : '$sentence: $preview';
    return switch (push.kind) {
      PushEventKind.turnCompleted => (
          title: title,
          body: preview ?? turnCompletedBody(agent)
        ),
      PushEventKind.turnError => (
          title: title,
          body: withPreview(turnErrorBody(agent))
        ),
      PushEventKind.approval => (
          title: title,
          body: withPreview(approvalNeededBody(agent))
        ),
      PushEventKind.question => (
          title: title,
          body: withPreview(questionBody(agent))
        ),
      PushEventKind.resolved => null,
    };
  }
}

String _fallbackCompleted(String agent) => '$agent replied';
String _fallbackError(String agent) => '$agent reported an error';
String _fallbackApproval(String agent) => '$agent needs your approval';
String _fallbackQuestion(String agent) => '$agent has a question for you';
