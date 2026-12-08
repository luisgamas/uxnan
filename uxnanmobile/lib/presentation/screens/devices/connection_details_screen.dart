import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/services/connection_diagnosis.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/devices/connection_log_screen.dart';
import 'package:uxnan/presentation/theme/breakpoints.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/expressive_card.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/ne_entrance_scope.dart';
import 'package:uxnan/presentation/widgets/ne_top_bar.dart';
import 'package:uxnan/presentation/widgets/settings_tiles.dart';
import 'package:uxnan/presentation/widgets/transport_badge.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// Why the phone can — or cannot — reach one PC.
///
/// Three parts, none of which grows: the most likely cause, read by fixed
/// rules ([diagnoseConnection]) from the phone's connection log together with
/// what the checks just found; a fixed set of connection checks
/// ([ConnectionCheckKind]) — the phone's network, each route, the secure
/// session, the round trip, the bridge's version and notifications — that
/// run when the screen opens and again on *Check again*, each row updating
/// in place; and a link to the full connection log ([ConnectionLogScreen]).
///
/// Reached from the PC's offline banner on its conversation list and from
/// its details. A **child** of whatever opened it, like `PcDetailsScreen`.
/// On an expanded window (or pane) the cause and the log sit beside the
/// checks instead of above them.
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
  /// Whether the checks have been started for this visit — once the PC is
  /// known, which can be a frame after the screen opens.
  bool _started = false;

  void _startOnce() {
    if (_started) return;
    _started = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _run();
    });
  }

  void _run() =>
      ref.read(connectionChecksProvider(widget.deviceId).notifier).run();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final device = ref
        .watch(trustedDevicesProvider)
        .value
        ?.firstWhereOrNull((d) => d.macDeviceId == widget.deviceId);
    if (device != null) _startOnce();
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
    final checks = ref.watch(connectionChecksProvider(widget.deviceId));
    final cause = diagnoseConnection(
      [...entries, ...checks.evidence],
      connected: connected,
      hasRelay: hasRelay,
    );

    final causeSection = _CauseSection(
      cause: cause,
      connected: connected,
      connecting: connecting,
      route: route,
    );
    final logLink = _LogLink(
      count: entries.length,
      onTap: () => ConnectionLogScreen.push(context, widget.deviceId),
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        // The screen may fill a pane rather than the window: its own width
        // decides, never the window's.
        final wide =
            UxnanBreakpoint.fromWidth(constraints.maxWidth).isAtLeastExpanded;
        return NeScaffold(
          title: l10n.connectionDetailsTitle,
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(
                UxnanSpacing.lg,
                UxnanSpacing.sm,
                UxnanSpacing.lg,
                UxnanSpacing.xxl,
              ),
              sliver: SliverToBoxAdapter(
                child: wide
                    ? Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [causeSection, logLink],
                            ),
                          ),
                          const SizedBox(width: UxnanSpacing.xl),
                          Expanded(
                            child: _ChecksSection(
                              run: checks,
                              onRun: _run,
                              first: true,
                            ),
                          ),
                        ],
                      )
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          causeSection,
                          _ChecksSection(run: checks, onRun: _run),
                          logLink,
                        ],
                      ),
              ),
            ),
          ],
        );
      },
    );
  }
}

/// "Likely cause" and its card.
class _CauseSection extends StatelessWidget {
  const _CauseSection({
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        NeSectionHeader(label: l10n.connectionDetailsCause, first: true),
        _CauseCard(
          cause: cause,
          connected: connected,
          connecting: connecting,
          route: route,
        ),
      ],
    );
  }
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
      color: colors.surfaceContainer,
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

/// "Checks": the summary and *Check again*, then one row per check.
class _ChecksSection extends StatelessWidget {
  const _ChecksSection({
    required this.run,
    required this.onRun,
    this.first = false,
  });

  final ConnectionCheckRun run;
  final VoidCallback onRun;

  /// Whether this section heads its column (beside the cause, on a wide
  /// window), so its header lines up with the cause's.
  final bool first;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final summary = connectionChecksSummary(l10n, run);
    final problems = !run.running && run.failures > 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        NeSectionHeader(label: l10n.connectionDetailsChecks, first: first),
        Padding(
          padding: const EdgeInsets.only(
            left: UxnanSpacing.xs,
            bottom: UxnanSpacing.md,
          ),
          // Side by side while both fit; the button drops under the summary
          // on a narrow window or a large text size.
          child: OverflowBar(
            alignment: MainAxisAlignment.spaceBetween,
            overflowSpacing: UxnanSpacing.sm,
            spacing: UxnanSpacing.sm,
            children: [
              Text(
                summary,
                style: textTheme.bodyMedium?.copyWith(
                  color: problems ? colors.error : colors.onSurfaceVariant,
                ),
              ),
              FilledButton.tonalIcon(
                onPressed: run.running ? null : onRun,
                icon: run.running
                    ? const PolygonLoader()
                    : const UxIcon(
                        UxIcons.refresh,
                        size: UxnanSize.iconContentSmall,
                      ),
                label: Text(l10n.connectionChecksRun),
              ),
            ],
          ),
        ),
        ExpressiveCardGroup(
          count: run.checks.length,
          itemBuilder: (context, index, position) => NeEntranceRow(
            index: index,
            child: ConnectionCheckRow(
              check: run.checks[index],
              position: position,
            ),
          ),
        ),
        NeSectionHint(text: l10n.connectionChecksHint),
      ],
    );
  }
}

/// The row that opens the full connection log.
class _LogLink extends StatelessWidget {
  const _LogLink({required this.count, required this.onTap});

  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: UxnanSpacing.xl),
      child: NeNavTile(
        icon: UxIcons.history,
        title: l10n.connectionLogTitle,
        subtitle: l10n.connectionLogCount(count),
        onTap: onTap,
      ),
    );
  }
}

/// One connection check: what it tests, what it found in one line, and a
/// mark for where it stands. The same row from the first frame to the last —
/// a run changes its line and its mark, never the list.
class ConnectionCheckRow extends StatelessWidget {
  /// Creates a [ConnectionCheckRow] for [check] at [position] in its group.
  const ConnectionCheckRow({
    required this.check,
    this.position = CardGroupPosition.single,
    super.key,
  });

  /// The check shown.
  final ConnectionCheck check;

  /// Where the row sits in its group (drives the corner radii).
  final CardGroupPosition position;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final failed = check.state == ConnectionCheckState.failed;
    return ExpressiveCard(
      position: position,
      color: colors.surfaceContainer,
      padding: EdgeInsets.zero,
      child: ListTile(
        // Eight of these sit together; the compact density keeps the whole
        // set on one phone screen without shrinking the type.
        visualDensity: VisualDensity.compact,
        leading: UxIcon(
          connectionCheckIcon(check.kind),
          color: colors.onSurfaceVariant,
        ),
        title: Text(connectionCheckTitle(l10n, check.kind)),
        subtitle: Text(
          connectionCheckLine(l10n, check),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: textTheme.bodyMedium?.copyWith(
            color: failed ? colors.error : colors.onSurfaceVariant,
          ),
        ),
        trailing: _CheckMark(state: check.state),
      ),
    );
  }
}

/// Where a check stands, as a glyph (or the loader while it runs).
class _CheckMark extends StatelessWidget {
  const _CheckMark({required this.state});

  final ConnectionCheckState state;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    if (state == ConnectionCheckState.running) {
      return PolygonLoader(
        size: UxnanSize.iconContent,
        semanticsLabel: l10n.connectionChecksRunning,
      );
    }
    final (icon, color, label) = switch (state) {
      ConnectionCheckState.passed => (
          UxIcons.checkCircle,
          colors.primary,
          l10n.connectionCheckPassed,
        ),
      ConnectionCheckState.warning => (
          UxIcons.warningAmber,
          colors.tertiary,
          l10n.connectionCheckWarning,
        ),
      ConnectionCheckState.failed => (
          UxIcons.cancel,
          colors.error,
          l10n.connectionCheckFailed,
        ),
      ConnectionCheckState.skipped => (
          UxIcons.removeCircle,
          colors.outline,
          l10n.connectionCheckSkipped,
        ),
      ConnectionCheckState.pending || ConnectionCheckState.running => (
          UxIcons.radioButtonUnchecked,
          colors.outlineVariant,
          l10n.connectionChecksPending,
        ),
    };
    return UxIcon(
      icon,
      size: UxnanSize.iconContent,
      color: color,
      semanticLabel: label,
    );
  }
}

/// The line over the checks: running, nothing wrong, or how many failed and
/// how many are worth a look.
String connectionChecksSummary(AppLocalizations l10n, ConnectionCheckRun run) {
  if (run.running || run.finishedAt == null) {
    return l10n.connectionChecksRunning;
  }
  if (run.failures == 0 && run.warnings == 0) {
    return l10n.connectionChecksAllPassed;
  }
  return [
    if (run.failures > 0) l10n.connectionChecksProblems(run.failures),
    if (run.warnings > 0) l10n.connectionChecksWarnings(run.warnings),
  ].join(' · ');
}

/// What the check of [kind] tests, as its row's title.
String connectionCheckTitle(
  AppLocalizations l10n,
  ConnectionCheckKind kind,
) =>
    switch (kind) {
      ConnectionCheckKind.network => l10n.connectionCheckNetwork,
      ConnectionCheckKind.lan => l10n.connectionCheckLan,
      ConnectionCheckKind.tailscale => l10n.connectionCheckTailscale,
      ConnectionCheckKind.relay => l10n.connectionCheckRelay,
      ConnectionCheckKind.session => l10n.connectionCheckSession,
      ConnectionCheckKind.roundTrip => l10n.connectionCheckRoundTrip,
      ConnectionCheckKind.bridge => l10n.connectionCheckBridge,
      ConnectionCheckKind.notifications => l10n.connectionCheckNotifications,
    };

/// The glyph of the check of [kind] — the route glyphs are the ones the
/// connection badge uses, so a route looks the same everywhere.
UxIconData connectionCheckIcon(ConnectionCheckKind kind) => switch (kind) {
      ConnectionCheckKind.network => UxIcons.smartphone,
      ConnectionCheckKind.lan => connectionRouteIcon(ConnectionRoute.lan),
      ConnectionCheckKind.tailscale =>
        connectionRouteIcon(ConnectionRoute.tailscale),
      ConnectionCheckKind.relay => connectionRouteIcon(ConnectionRoute.relay),
      ConnectionCheckKind.session => UxIcons.lock,
      ConnectionCheckKind.roundTrip => UxIcons.swapHoriz,
      ConnectionCheckKind.bridge => UxIcons.dns,
      ConnectionCheckKind.notifications => UxIcons.notifications,
    };

/// What [check] found, in one line — or that it waits or runs.
String connectionCheckLine(AppLocalizations l10n, ConnectionCheck check) {
  final note = check.note;
  if (note == null || !check.state.settled) {
    return check.state == ConnectionCheckState.running
        ? l10n.connectionChecksRunning
        : l10n.connectionChecksPending;
  }
  final ms = check.elapsed?.inMilliseconds ?? 0;
  final version = check.version ?? '';
  final latest = check.latestVersion ?? '';
  final line = switch (note) {
    ConnectionCheckNote.wifi => l10n.connectionNoteWifi,
    ConnectionCheckNote.ethernet => l10n.connectionNoteEthernet,
    ConnectionCheckNote.cellular => l10n.connectionNoteCellular,
    ConnectionCheckNote.otherNetwork => l10n.connectionNoteOtherNetwork,
    ConnectionCheckNote.noNetwork => l10n.connectionNoteNoNetwork,
    ConnectionCheckNote.answered ||
    ConnectionCheckNote.relayAnswered =>
      l10n.connectionNoteAnswered(ms),
    ConnectionCheckNote.noAddress => l10n.connectionNoteNoAddress,
    ConnectionCheckNote.refused => l10n.connectionNoteRefused,
    ConnectionCheckNote.noAnswer => l10n.connectionNoteNoAnswer,
    ConnectionCheckNote.lookupFailed => l10n.connectionNoteLookupFailed,
    ConnectionCheckNote.relayNotSetUp => l10n.connectionNoteRelayNotSetUp,
    ConnectionCheckNote.relayOff => l10n.connectionNoteRelayOff,
    ConnectionCheckNote.relayPcAway => l10n.connectionNoteRelayPcAway,
    ConnectionCheckNote.relayUnreachable => l10n.connectionNoteRelayUnreachable,
    ConnectionCheckNote.relayOutdated => l10n.connectionNoteRelayOutdated,
    ConnectionCheckNote.secured => l10n.connectionNoteSecured(
        check.route == null ? '' : connectionRouteLabel(check.route!, l10n),
      ),
    ConnectionCheckNote.otherPcLive => l10n.connectionNoteOtherPcLive,
    ConnectionCheckNote.noRoute => l10n.connectionNoteNoRoute,
    ConnectionCheckNote.sessionFailed => l10n.connectionNoteSessionFailed(
        connectionReasonText(l10n, check.reason),
      ),
    ConnectionCheckNote.roundTrip => l10n.connectionNoteRoundTrip(ms),
    ConnectionCheckNote.slowRoundTrip => l10n.connectionNoteSlowRoundTrip(ms),
    ConnectionCheckNote.noReply => l10n.connectionNoteNoReply,
    ConnectionCheckNote.upToDate => l10n.connectionNoteUpToDate(version),
    ConnectionCheckNote.updateAvailable =>
      l10n.connectionNoteUpdateAvailable(version, latest),
    ConnectionCheckNote.updating => l10n.connectionNoteUpdating(latest),
    ConnectionCheckNote.updateFailed =>
      l10n.connectionNoteUpdateFailed(version),
    ConnectionCheckNote.updateOnPc => l10n.connectionNoteUpdateOnPc(version),
    ConnectionCheckNote.incompatible => l10n.connectionNoteIncompatible,
    ConnectionCheckNote.versionUnknown => l10n.connectionNoteVersionUnknown,
    ConnectionCheckNote.pushUnavailable => l10n.connectionNotePushUnavailable,
    ConnectionCheckNote.noPushToken => l10n.connectionNoteNoPushToken,
    ConnectionCheckNote.pushRegistered => l10n.connectionNotePushRegistered,
    ConnectionCheckNote.pushNotRegistered =>
      l10n.connectionNotePushNotRegistered,
    ConnectionCheckNote.pushNoGateway => l10n.connectionNotePushNoGateway,
    ConnectionCheckNote.pushOffOnPc => l10n.connectionNotePushOffOnPc,
    ConnectionCheckNote.pushOff => l10n.connectionNotePushOff,
    ConnectionCheckNote.needsSession => l10n.connectionNoteNeedsSession,
  };
  return check.inUse ? l10n.connectionCheckInUse(line) : line;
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
