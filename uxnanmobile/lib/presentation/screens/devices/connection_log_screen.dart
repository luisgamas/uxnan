import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uxnan/application/services/connection_log.dart';
import 'package:uxnan/core/utils/elapsed_format.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/services/connection_diagnosis.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/expressive_card.dart';
import 'package:uxnan/presentation/widgets/icon_surface.dart';
import 'package:uxnan/presentation/widgets/ne_entrance_scope.dart';
import 'package:uxnan/presentation/widgets/ne_top_bar.dart';
import 'package:uxnan/presentation/widgets/settings_tiles.dart';
import 'package:uxnan/presentation/widgets/transport_badge.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// The phone's connection log for one PC, newest first: every route tried,
/// handshake, relay answer, session gained or lost and retry, as the
/// transport and the session recorded them ([ConnectionLog]).
///
/// Filters narrow it to the failures and to one or more routes. *Copy* and
/// *Share* hand over the whole redacted log ([connectionLogReport]) — with
/// the latest connection checks when the details screen ran them — never
/// just what the filters show, so support always sees the full sequence.
///
/// A **child** of the connection details screen, pushed into its navigator.
class ConnectionLogScreen extends ConsumerStatefulWidget {
  /// Creates a [ConnectionLogScreen] for the PC with [deviceId].
  const ConnectionLogScreen({required this.deviceId, super.key});

  /// The `macDeviceId` of the PC.
  final String deviceId;

  /// Opens the connection log of the PC [deviceId] in the nearest navigator.
  static Future<void> push(BuildContext context, String deviceId) {
    return Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ConnectionLogScreen(deviceId: deviceId),
      ),
    );
  }

  @override
  ConsumerState<ConnectionLogScreen> createState() =>
      _ConnectionLogScreenState();
}

class _ConnectionLogScreenState extends ConsumerState<ConnectionLogScreen> {
  bool _problemsOnly = false;
  final Set<ConnectionRoute> _routes = {};

  /// The whole redacted report of this PC's log, as support needs it.
  String _report(List<ConnectionLogEntry> entries) {
    final device = ref
        .read(trustedDevicesProvider)
        .value
        ?.firstWhereOrNull((d) => d.macDeviceId == widget.deviceId);
    final connected =
        ref.read(connectedDeviceProvider).value?.macDeviceId == widget.deviceId;
    final hasRelay = device?.relay?.enabled ?? false;
    final checks = ref.read(connectionChecksProvider(widget.deviceId));
    return connectionLogReport(
      entries,
      now: DateTime.now(),
      connected: connected,
      hasRelay: hasRelay,
      cause: diagnoseConnection(
        [...entries, ...checks.evidence],
        connected: connected,
        hasRelay: hasRelay,
      ),
      checks: checks.finishedAt == null ? null : checks,
    );
  }

  void _copy(List<ConnectionLogEntry> entries) {
    final copied = AppLocalizations.of(context).connectionDetailsCopied;
    Clipboard.setData(ClipboardData(text: _report(entries)));
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(copied)));
  }

  Future<void> _share(List<ConnectionLogEntry> entries, Rect origin) =>
      Share.share(
        _report(entries),
        subject: AppLocalizations.of(context).connectionLogTitle,
        sharePositionOrigin: origin,
      );

  bool _shows(ConnectionLogEntry entry) {
    if (_problemsOnly && !entry.failed) return false;
    if (_routes.isEmpty) return true;
    return entry.route != null && _routes.contains(entry.route);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final entries = [
      for (final entry in ref.watch(connectionLogEntriesProvider).value ??
          const <ConnectionLogEntry>[])
        if (entry.deviceId == widget.deviceId) entry,
    ];
    final shown = [
      for (final entry in entries.reversed)
        if (_shows(entry)) entry,
    ];

    return NeScaffold(
      title: l10n.connectionLogTitle,
      actions: [
        IconSurface(
          icon: UxIcons.contentCopy,
          tooltip: l10n.connectionDetailsCopy,
          onPressed: entries.isEmpty ? null : () => _copy(entries),
        ),
        Builder(
          builder: (button) => IconSurface(
            icon: UxIcons.iosShare,
            tooltip: l10n.connectionLogShare,
            onPressed: entries.isEmpty
                ? null
                : () => _share(entries, button.shareOrigin),
          ),
        ),
      ],
      slivers: [
        SliverToBoxAdapter(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(
              UxnanSpacing.lg,
              UxnanSpacing.sm,
              UxnanSpacing.lg,
              UxnanSpacing.md,
            ),
            child: Row(
              children: [
                FilterChip(
                  label: Text(l10n.connectionLogProblems),
                  avatar: const UxIcon(UxIcons.error),
                  selected: _problemsOnly,
                  onSelected: (on) => setState(() => _problemsOnly = on),
                ),
                for (final route in ConnectionRoute.values) ...[
                  const SizedBox(width: UxnanSpacing.sm),
                  FilterChip(
                    label: Text(connectionRouteLabel(route, l10n)),
                    avatar: UxIcon(connectionRouteIcon(route)),
                    selected: _routes.contains(route),
                    onSelected: (on) => setState(
                      () => on ? _routes.add(route) : _routes.remove(route),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        if (shown.isEmpty)
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: UxnanSpacing.lg),
            sliver: SliverToBoxAdapter(
              child: NeSectionHint(
                text: entries.isEmpty
                    ? l10n.connectionDetailsNoEvents
                    : l10n.connectionLogNoMatch,
              ),
            ),
          )
        else
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: UxnanSpacing.lg),
            // Up to the log's whole capacity: built as it scrolls.
            sliver: SliverList.separated(
              itemCount: shown.length,
              separatorBuilder: (_, __) => const SizedBox(height: 3),
              itemBuilder: (context, index) => NeEntranceRow(
                index: index,
                child: ConnectionEventRow(
                  entry: shown[index],
                  position: _positionOf(index, shown.length),
                ),
              ),
            ),
          ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(
            UxnanSpacing.lg,
            0,
            UxnanSpacing.lg,
            UxnanSpacing.xxl,
          ),
          sliver: SliverToBoxAdapter(
            child: NeSectionHint(text: l10n.connectionDetailsPrivacy),
          ),
        ),
      ],
    );
  }
}

CardGroupPosition _positionOf(int index, int count) {
  if (count == 1) return CardGroupPosition.single;
  if (index == 0) return CardGroupPosition.first;
  if (index == count - 1) return CardGroupPosition.last;
  return CardGroupPosition.middle;
}

/// One step of the log: what happened, how it ended, when and how long it
/// took.
class ConnectionEventRow extends StatelessWidget {
  /// Creates a [ConnectionEventRow] for [entry] at [position] in its group.
  const ConnectionEventRow({
    required this.entry,
    this.position = CardGroupPosition.single,
    super.key,
  });

  /// The step shown.
  final ConnectionLogEntry entry;

  /// Where the row sits in its group (drives the corner radii).
  final CardGroupPosition position;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final outcome = connectionEventOutcome(l10n, entry);
    final elapsed = entry.elapsed;
    final detail = [
      DateFormat.Hms().format(entry.at),
      if (outcome != null) outcome,
      if (elapsed != null && entry.kind != ConnectionLogKind.retry)
        '${elapsed.inMilliseconds} ms',
    ].join(' · ');
    return ExpressiveCard(
      position: position,
      color: colors.surfaceContainer,
      padding: const EdgeInsets.symmetric(
        horizontal: UxnanSpacing.md,
        vertical: UxnanSpacing.sm,
      ),
      child: Row(
        children: [
          UxIcon(
            connectionEventIcon(entry),
            size: UxnanSize.iconContentSmall,
            color: entry.failed ? colors.error : colors.onSurfaceVariant,
          ),
          const SizedBox(width: UxnanSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  connectionEventLabel(l10n, entry),
                  style: textTheme.bodyMedium,
                ),
                Text(
                  detail,
                  style: textTheme.bodySmall?.copyWith(
                    color:
                        entry.failed ? colors.error : colors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// What [entry] records, in the person's language.
String connectionEventLabel(AppLocalizations l10n, ConnectionLogEntry entry) {
  final route =
      entry.route == null ? '' : connectionRouteLabel(entry.route!, l10n);
  return switch (entry.kind) {
    ConnectionLogKind.trigger => switch (entry.reason) {
        ConnectionLogReason.appResumed => l10n.connectionEventAppResumed,
        ConnectionLogReason.networkChanged =>
          l10n.connectionEventNetworkChanged,
        _ => l10n.connectionEventRetryRequested,
      },
    ConnectionLogKind.dial => l10n.connectionEventDial(route),
    ConnectionLogKind.nearby => l10n.connectionEventNearby,
    ConnectionLogKind.handshake => l10n.connectionEventHandshake(route),
    ConnectionLogKind.relay => l10n.connectionEventRelay,
    ConnectionLogKind.noRoute => l10n.connectionEventNoRoute,
    ConnectionLogKind.connected => entry.route == null
        ? l10n.connectionConnected
        : l10n.connectionEventConnected(route),
    ConnectionLogKind.lost => l10n.connectionEventLost,
    ConnectionLogKind.retry => l10n.connectionEventRetry(
        entry.attempt ?? 0,
        entry.maxAttempts ?? 0,
        formatElapsed(entry.elapsed ?? Duration.zero),
      ),
    ConnectionLogKind.gaveUp => l10n.connectionEventGaveUp,
  };
}

/// How [entry] ended — "ok", or why it failed — or `null` for an entry that
/// does not succeed or fail.
String? connectionEventOutcome(
  AppLocalizations l10n,
  ConnectionLogEntry entry,
) {
  final ok = entry.ok;
  if (ok == null || entry.kind == ConnectionLogKind.connected) return null;
  if (ok) return l10n.connectionOutcomeOk;
  return connectionReasonText(l10n, entry.reason);
}

/// Why a step failed, as a short lowercase phrase ("timed out", "PC
/// offline"); the general "failed" for a reason with nothing more specific
/// to say.
String connectionReasonText(
  AppLocalizations l10n,
  ConnectionLogReason? reason,
) =>
    switch (reason) {
      ConnectionLogReason.timeout => l10n.connectionReasonTimeout,
      ConnectionLogReason.refused => l10n.connectionReasonRefused,
      ConnectionLogReason.unreachable => l10n.connectionReasonUnreachable,
      ConnectionLogReason.lookupFailed => l10n.connectionReasonLookupFailed,
      ConnectionLogReason.closed => l10n.connectionReasonClosed,
      ConnectionLogReason.closedDuringHandshake =>
        l10n.connectionReasonClosedDuringHandshake,
      ConnectionLogReason.identityMismatch =>
        l10n.connectionReasonIdentityMismatch,
      ConnectionLogReason.clockSkew => l10n.connectionReasonClockSkew,
      ConnectionLogReason.incompatibleVersion =>
        l10n.connectionReasonIncompatible,
      ConnectionLogReason.relayAuthFailed ||
      ConnectionLogReason.relayNotAllowed ||
      ConnectionLogReason.relayRevoked =>
        l10n.connectionReasonNotPaired,
      ConnectionLogReason.relayBridgeOffline ||
      ConnectionLogReason.relayBridgeTimeout ||
      ConnectionLogReason.relayPeerClosed =>
        l10n.connectionReasonPcOffline,
      ConnectionLogReason.relayFull => l10n.connectionReasonRelayFull,
      ConnectionLogReason.relayUnreachable =>
        l10n.connectionReasonRelayUnreachable,
      ConnectionLogReason.relayAuthTimeout ||
      ConnectionLogReason.relayReplaced ||
      ConnectionLogReason.relayProtocol ||
      ConnectionLogReason.other ||
      ConnectionLogReason.appResumed ||
      ConnectionLogReason.networkChanged ||
      ConnectionLogReason.userAction ||
      null =>
        l10n.connectionReasonFailed,
    };

/// The glyph that stands for what [entry] records.
UxIconData connectionEventIcon(ConnectionLogEntry entry) =>
    switch (entry.kind) {
      ConnectionLogKind.trigger => switch (entry.reason) {
          ConnectionLogReason.appResumed => UxIcons.smartphone,
          ConnectionLogReason.networkChanged => UxIcons.wifiTethering,
          _ => UxIcons.refresh,
        },
      ConnectionLogKind.dial => UxIcons.router,
      ConnectionLogKind.nearby => UxIcons.wifiFind,
      ConnectionLogKind.handshake => UxIcons.shield,
      ConnectionLogKind.relay => UxIcons.cloud,
      ConnectionLogKind.noRoute => UxIcons.block,
      ConnectionLogKind.connected => UxIcons.checkCircle,
      ConnectionLogKind.lost => UxIcons.cloudOff,
      ConnectionLogKind.retry => UxIcons.autorenew,
      ConnectionLogKind.gaveUp => UxIcons.error,
    };
