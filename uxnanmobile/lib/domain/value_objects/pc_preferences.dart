import 'package:equatable/equatable.dart';
import 'package:uxnan/domain/enums/approval_mode.dart';

/// The lifetimes a new shared link can have, in days; `null` = until revoked
/// (`SHARE_LIFETIME_DAYS` in `@uxnan/shared`).
const List<int?> shareLifetimeChoices = [1, 7, 30, null];

/// What a new link lives for until someone picks another default
/// (`DEFAULT_SHARE_LIFETIME_DAYS`).
const int defaultShareLifetimeDays = 30;

/// Three of the settings a PC's bridge shares with every client
/// (`BridgeSettings`, architecture/02a §5.8.17) that the phone shows and
/// changes: whether the PC stays awake while agents work, how long a new
/// shared link lives unless its publisher says, and the access mode new agent
/// work starts in. The bridge owns them; this is the phone's reading of them.
class PcPreferences extends Equatable {
  /// Creates a [PcPreferences].
  const PcPreferences({
    required this.keepAwakeWhileWorking,
    required this.shareLifetimeDays,
    this.accessMode = ApprovalMode.shared,
  });

  /// Reads them from a wire `BridgeSettings` object, or `null` when it does
  /// not carry them (a bridge older than these settings): then the phone
  /// offers neither, rather than show a value nobody set.
  static PcPreferences? fromSettings(Object? settings) {
    if (settings is! Map) return null;
    final keepAwake = settings['keepAwakeWhileWorking'];
    if (keepAwake is! bool || !settings.containsKey('shareLifetimeDays')) {
      return null;
    }
    final lifetime = settings['shareLifetimeDays'];
    return PcPreferences(
      keepAwakeWhileWorking: keepAwake,
      shareLifetimeDays: shareLifetimeChoices.contains(lifetime)
          ? lifetime as int?
          : defaultShareLifetimeDays,
      accessMode:
          ApprovalMode.fromName(settings['accessMode']) ?? ApprovalMode.shared,
    );
  }

  /// Whether the PC stays awake while agents work on it.
  final bool keepAwakeWhileWorking;

  /// How long a new link lives unless its publisher says, in days (one of
  /// [shareLifetimeChoices]); `null` = until revoked.
  final int? shareLifetimeDays;

  /// The access mode new agent work starts in on this PC — a new
  /// conversation from any client, an agent its desktop launches in a
  /// terminal, a worker a coordinator starts (`BridgeSettings.accessMode`).
  final ApprovalMode accessMode;

  @override
  List<Object?> get props =>
      [keepAwakeWhileWorking, shareLifetimeDays, accessMode];
}
