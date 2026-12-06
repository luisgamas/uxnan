import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:uxnan/application/services/connection_log.dart';
import 'package:uxnan/core/utils/elapsed_format.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/services/connection_diagnosis.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/devices/connect_failure_text.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/expressive_card.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/icon_surface.dart';
import 'package:uxnan/presentation/widgets/ne_top_bar.dart';
import 'package:uxnan/presentation/widgets/settings_tiles.dart';
import 'package:uxnan/presentation/widgets/transport_badge.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// Why the phone can — or cannot — reach one PC: the most likely cause, read
/// from the phone's connection log by fixed rules ([diagnoseConnection]),
/// what to do about it, and the log itself, newest first. *Test connection*
/// round-trips the bridge when connected and tries again when not; *Copy
/// log* puts the redacted log on the clipboard for support
/// ([connectionLogReport]).
///
/// Reached from the PC's offline banner on its conversation list and from
/// its details. A **child** of whatever opened it, like `PcDetailsScreen`.
class ConnectionDetailsScreen extends ConsumerStatefulWidget {
  /// Creates a [ConnectionDetailsScreen] for the PC with [deviceId].
  const ConnectionDetailsScreen({required this.deviceId, super.key});

  /// The `macDeviceId` of the PC.
  final String deviceId;

  /// Opens the connection details of the PC [deviceId] in the nearest
  /// navigator.
  static Future<void> push(BuildContext context, String deviceId) {
    return Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ConnectionDetailsScreen(deviceId: deviceId),
      ),
    );
  }

  @override
  ConsumerState<ConnectionDetailsScreen> createState() =>
      _ConnectionDetailsScreenState();
}

class _ConnectionDetailsScreenState
    extends ConsumerState<ConnectionDetailsScreen> {
  bool _testing = false;

  bool get _connected =>
      ref.read(connectedDeviceProvider).value?.macDeviceId == widget.deviceId;

  Future<void> _test() async {
    if (_testing) return;
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final coordinator = ref.read(sessionCoordinatorProvider);
    final recorder = ref.read(connectionLogRecorderProvider);
    setState(() => _testing = true);
    String? said;
    try {
      if (_connected) {
        final clock = Stopwatch()..start();
        final ok = await coordinator.verifyConnection();
        recorder.probe(widget.deviceId, ok: ok, elapsed: clock.elapsed);
        said = ok
            ? l10n.connectionDetailsAnswered(clock.elapsedMilliseconds)
            : l10n.connectionDetailsNoAnswer;
      } else {
        final device = (ref.read(trustedDevicesProvider).value ?? const [])
            .firstWhereOrNull((d) => d.macDeviceId == widget.deviceId);
        if (device == null) return;
        recorder.trigger(ConnectionLogReason.userAction);
        try {
          await coordinator.switchMac(device);
        } on Object catch (error) {
          said = connectFailureText(l10n, device.displayName, error);
        }
      }
    } finally {
      if (mounted) setState(() => _testing = false);
    }
    if (said != null) {
      messenger
        ..clearSnackBars()
        ..showSnackBar(SnackBar(content: Text(said)));
    }
  }

  void _copy({
    required List<ConnectionLogEntry> entries,
    required bool connected,
    required bool hasRelay,
    required ConnectionCause cause,
  }) {
    final l10n = AppLocalizations.of(context);
    final report = connectionLogReport(
      entries,
      now: DateTime.now(),
      connected: connected,
      hasRelay: hasRelay,
      cause: cause,
    );
    Clipboard.setData(ClipboardData(text: report));
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(l10n.connectionDetailsCopied)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final device = ref
        .watch(trustedDevicesProvider)
        .value
        ?.firstWhereOrNull((d) => d.macDeviceId == widget.deviceId);
    final connected = ref.watch(connectedDeviceProvider).value?.macDeviceId ==
        widget.deviceId;
    final connecting = ref.watch(connectingDeviceProvider).value?.macDeviceId ==
        widget.deviceId;
    final route = connected ? ref.watch(connectedRouteProvider).value : null;
    final hasRelay = device?.relay?.enabled ?? false;
    final entries = [
      for (final entry in ref.watch(connectionLogEntriesProvider).value ??
          const <ConnectionLogEntry>[])
        if (entry.deviceId == widget.deviceId) entry,
    ];
    final cause = diagnoseConnection(
      entries,
      connected: connected,
      hasRelay: hasRelay,
    );
    final newestFirst = entries.reversed.toList();

    return NeScaffold(
      title: l10n.connectionDetailsTitle,
      actions: [
        IconSurface(
          icon: UxIcons.contentCopy,
          tooltip: l10n.connectionDetailsCopy,
          onPressed: () => _copy(
            entries: entries,
            connected: connected,
            hasRelay: hasRelay,
            cause: cause,
          ),
        ),
      ],
      slivers: [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(
            UxnanSpacing.lg,
            UxnanSpacing.sm,
            UxnanSpacing.lg,
            0,
          ),
          sliver: SliverList.list(
            children: [
              NeSectionHeader(label: l10n.connectionDetailsCause, first: true),
              _CauseCard(
                cause: cause,
                connected: connected,
                connecting: connecting,
                route: route,
              ),
              const SizedBox(height: UxnanSpacing.md),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: FilledButton.tonalIcon(
                  onPressed: _testing || connecting ? null : _test,
                  icon: _testing || connecting
                      ? const PolygonLoader()
                      : const UxIcon(UxIcons.refresh, size: 18),
                  label: Text(
                    _testing || connecting
                        ? l10n.connectionDetailsTesting
                        : l10n.connectionDetailsTest,
                  ),
                ),
              ),
              NeSectionHeader(label: l10n.connectionDetailsEvents),
              if (newestFirst.isEmpty)
                NeSectionHint(text: l10n.connectionDetailsNoEvents),
            ],
          ),
        ),
        if (newestFirst.isNotEmpty)
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: UxnanSpacing.lg),
            // Up to the log's whole capacity: built as it scrolls.
            sliver: SliverList.separated(
              itemCount: newestFirst.length,
              separatorBuilder: (_, __) => const SizedBox(height: 3),
              itemBuilder: (context, index) => _EventRow(
                entry: newestFirst[index],
                position: _positionOf(index, newestFirst.length),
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

/// The diagnosis: what is most likely wrong and what to do, or that nothing
/// is, with the PC's live connection badge.
class _CauseCard extends StatelessWidget {
  const _CauseCard({
    required this.cause,
    required this.connected,
    required this.connecting,
    required this.route,
  });

  final ConnectionCause cause;
  final bool connected;
  final bool connecting;
  final ConnectionRoute? route;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final (title, body) = connectionCauseText(l10n, cause);
    final healthy = cause == ConnectionCause.connected ||
        cause == ConnectionCause.noAttempts;
    return ExpressiveCard(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: UxnanSize.iconSurface,
            height: UxnanSize.iconSurface,
            decoration: BoxDecoration(
              color: healthy
                  ? colors.surfaceContainerHighest
                  : colors.errorContainer,
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: UxIcon(
              connectionCauseIcon(cause),
              size: UxnanSize.iconSurfaceGlyph,
              color: healthy ? colors.primary : colors.onErrorContainer,
            ),
          ),
          const SizedBox(width: UxnanSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: textTheme.titleMedium),
                const SizedBox(height: UxnanSpacing.xs),
                Text(
                  body,
                  style: textTheme.bodyMedium?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: UxnanSpacing.sm),
                ConnectionStatusBadge(
                  connected: connected,
                  connecting: connecting,
                  route: route,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// One step of the log: what happened, how it ended, when and how long it
/// took.
class _EventRow extends StatelessWidget {
  const _EventRow({required this.entry, required this.position});

  final ConnectionLogEntry entry;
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

/// The title and the explanation of [cause], in the person's language.
(String, String) connectionCauseText(
  AppLocalizations l10n,
  ConnectionCause cause,
) =>
    switch (cause) {
      ConnectionCause.connected => (
          l10n.connectionCauseConnectedTitle,
          l10n.connectionCauseConnectedBody,
        ),
      ConnectionCause.noAttempts => (
          l10n.connectionCauseNoAttemptsTitle,
          l10n.connectionCauseNoAttemptsBody,
        ),
      ConnectionCause.incompatibleVersion => (
          l10n.connectionCauseIncompatibleTitle,
          l10n.connectionCauseIncompatibleBody,
        ),
      ConnectionCause.phoneRemoved => (
          l10n.connectionCausePhoneRemovedTitle,
          l10n.connectionCausePhoneRemovedBody,
        ),
      ConnectionCause.clockSkew => (
          l10n.connectionCauseClockTitle,
          l10n.connectionCauseClockBody,
        ),
      ConnectionCause.otherDeviceAnswered => (
          l10n.connectionCauseOtherDeviceTitle,
          l10n.connectionCauseOtherDeviceBody,
        ),
      ConnectionCause.relayFull => (
          l10n.connectionCauseRelayFullTitle,
          l10n.connectionCauseRelayFullBody,
        ),
      ConnectionCause.pcOffline => (
          l10n.connectionCausePcOfflineTitle,
          l10n.connectionCausePcOfflineBody,
        ),
      ConnectionCause.sameNetworkBlocked => (
          l10n.connectionCauseSameNetworkTitle,
          l10n.connectionCauseSameNetworkBody,
        ),
      ConnectionCause.bridgeNotListening => (
          l10n.connectionCauseBridgeStoppedTitle,
          l10n.connectionCauseBridgeStoppedBody,
        ),
      ConnectionCause.differentNetworks => (
          l10n.connectionCauseDifferentNetworksTitle,
          l10n.connectionCauseDifferentNetworksBody,
        ),
      ConnectionCause.phoneOffline => (
          l10n.connectionCausePhoneOfflineTitle,
          l10n.connectionCausePhoneOfflineBody,
        ),
      ConnectionCause.pcUnreachable => (
          l10n.connectionCausePcUnreachableTitle,
          l10n.connectionCausePcUnreachableBody,
        ),
      ConnectionCause.unknown => (
          l10n.connectionCauseUnknownTitle,
          l10n.connectionCauseUnknownBody,
        ),
    };

/// The glyph that stands for [cause].
UxIconData connectionCauseIcon(ConnectionCause cause) => switch (cause) {
      ConnectionCause.connected => UxIcons.checkCircle,
      ConnectionCause.noAttempts => UxIcons.info,
      ConnectionCause.incompatibleVersion => UxIcons.systemUpdate,
      ConnectionCause.phoneRemoved => UxIcons.block,
      ConnectionCause.clockSkew => UxIcons.schedule,
      ConnectionCause.otherDeviceAnswered => UxIcons.devices,
      ConnectionCause.relayFull => UxIcons.hub,
      ConnectionCause.pcOffline => UxIcons.laptopMac,
      ConnectionCause.sameNetworkBlocked => UxIcons.wifiFind,
      ConnectionCause.bridgeNotListening => UxIcons.dns,
      ConnectionCause.differentNetworks => UxIcons.altRoute,
      ConnectionCause.phoneOffline => UxIcons.cloudOff,
      ConnectionCause.pcUnreachable => UxIcons.laptopMac,
      ConnectionCause.unknown => UxIcons.help,
    };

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
    ConnectionLogKind.probe => l10n.connectionEventProbe,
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
  return switch (entry.reason) {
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
}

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
      ConnectionLogKind.probe => UxIcons.bolt,
    };
