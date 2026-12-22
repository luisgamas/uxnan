import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/domain/entities/agent_descriptor.dart';
import 'package:uxnan/domain/enums/agent_id.dart';
import 'package:uxnan/domain/enums/update_check_interval.dart';
import 'package:uxnan/domain/value_objects/app_update_status.dart';
import 'package:uxnan/domain/value_objects/bridge_update.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/app_info_provider.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/providers/update_providers.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/agent_logo.dart';
import 'package:uxnan/presentation/widgets/bridge_update_action.dart';
import 'package:uxnan/presentation/widgets/expressive_card.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/ne_entrance_scope.dart';
import 'package:uxnan/presentation/widgets/ne_top_bar.dart';
import 'package:uxnan/presentation/widgets/settings_tiles.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// The Updates settings section: the installed version, the live update state
/// with an in-section download → install flow (no silent install), and a
/// configurable automatic check interval.
class UpdatesSectionScreen extends ConsumerWidget {
  /// Creates the updates section screen.
  const UpdatesSectionScreen({this.embedded = false, super.key});

  /// Whether this is the **content of a pane** rather than a pushed screen.
  ///
  /// Embedded it keeps its title — the pane needs to say which section it is —
  /// but drops the back arrow: in the two-pane layout there is nothing behind
  /// it, and `canPop` would answer for the Settings route still open on the
  /// left, so tapping it would leave Settings entirely.
  final bool embedded;

  /// Pushes the screen onto the navigator.
  static Future<void> push(BuildContext context) {
    return Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const UpdatesSectionScreen()),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);

    return NeScaffold(
      automaticBackButton: !embedded,
      title: l10n.settingsUpdatesSection,
      slivers: [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(
            UxnanSpacing.lg,
            UxnanSpacing.sm,
            UxnanSpacing.lg,
            UxnanSpacing.xxl,
          ),
          sliver: SliverList.list(
            children: NeEntranceScope.stagger([
              NeSectionHeader(
                label: l10n.settingsUpdatesVersionGroup,
                first: true,
              ),
              const _CurrentVersionCard(),
              const SizedBox(height: UxnanSpacing.sm),
              const _UpdateStateCard(),
              NeSectionHeader(label: l10n.updateIntervalSectionTitle),
              const _IntervalSelector(),
              NeSectionHeader(label: l10n.settingsUpdatesBridgeGroup),
              const _BridgeVersionCard(),
              const _AgentVersions(),
            ]),
          ),
        ),
      ],
    );
  }
}

/// The installed app version row (name + build), from `package_info_plus`.
class _CurrentVersionCard extends ConsumerWidget {
  const _CurrentVersionCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final info = ref.watch(appPackageInfoProvider);
    final version = info.maybeWhen(
      data: (i) =>
          i.buildNumber.isEmpty ? i.version : '${i.version} (${i.buildNumber})',
      orElse: () => '—',
    );

    return ExpressiveCard(
      color: colors.surfaceContainer,
      padding: EdgeInsets.zero,
      child: ListTile(
        leading: UxIcon(
          UxIcons.info,
          color: colors.onSurfaceVariant,
        ),
        title: Text(l10n.updateCurrentVersionTitle),
        subtitle: Text(version),
      ),
    );
  }
}

/// The connected PC's bridge: its version, whether a newer one is out, and the
/// same one-tap update the notice atop the conversations offers — the bridge
/// updates itself (`bridge/update`) when it runs as the PC user's service.
class _BridgeVersionCard extends ConsumerStatefulWidget {
  const _BridgeVersionCard();

  @override
  ConsumerState<_BridgeVersionCard> createState() => _BridgeVersionCardState();
}

class _BridgeVersionCardState extends ConsumerState<_BridgeVersionCard> {
  bool _checking = false;

  /// Asks the bridge for the newest version now; its answer lands through
  /// `bridgeUpdateStreamProvider`, the same way a notification does.
  Future<void> _check() async {
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _checking = true);
    try {
      await ref.read(bridgeReplicaProvider).checkBridgeUpdate();
    } on RpcError catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(error.message)));
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final status = ref.watch(bridgeStatusProvider).value;
    final live = ref.watch(bridgeUpdateStreamProvider).value;
    final update = live ?? status?.update;
    final version = status?.version ?? update?.version ?? '';
    final updating = update?.phase == BridgeUpdatePhase.updating;
    final subtitle = switch (update) {
      _ when status == null => l10n.bridgeVersionNotConnected,
      null => l10n.bridgeVersionOlder(version),
      _ when updating => l10n.bridgeVersionUpdating(
          update.targetVersion ?? update.latestVersion ?? '',
        ),
      _ when update.phase == BridgeUpdatePhase.failed =>
        l10n.bridgeVersionFailed(version),
      _ when update.available => l10n.bridgeVersionAvailable(
          version,
          update.latestVersion ?? '',
        ),
      _ => l10n.bridgeVersionUpToDate(version),
    };
    final canUpdate = status != null &&
        update != null &&
        update.canApply &&
        update.available &&
        !updating;
    // A bridge that knows how to update itself can also be asked to look
    // again now; an older one has no such question to answer.
    final canCheck = status != null && update != null && !updating;

    return ExpressiveCard(
      color: colors.surfaceContainer,
      padding: EdgeInsets.zero,
      child: ListTile(
        leading: UxIcon(UxIcons.dns, color: colors.onSurfaceVariant),
        title: Text(l10n.bridgeVersionTitle),
        subtitle: Text(subtitle),
        trailing: updating || _checking
            ? const PolygonLoader(size: 20)
            : canUpdate
                ? FilledButton.tonal(
                    onPressed: () => requestBridgeUpdate(context, ref),
                    child: Text(l10n.bridgeUpdateAction),
                  )
                : canCheck
                    ? IconButton(
                        tooltip: l10n.bridgeCheckNowAction,
                        onPressed: _check,
                        icon: UxIcon(
                          UxIcons.refresh,
                          color: colors.onSurfaceVariant,
                        ),
                      )
                    : null,
      ),
    );
  }
}

/// The agent CLIs on the connected PC: each one's version, and a one-tap update
/// when a newer one is out — the bridge updates it there (`agent/update`).
/// Nothing is drawn while no PC is connected (the bridge card above says so).
class _AgentVersions extends ConsumerStatefulWidget {
  const _AgentVersions();

  @override
  ConsumerState<_AgentVersions> createState() => _AgentVersionsState();
}

class _AgentVersionsState extends ConsumerState<_AgentVersions> {
  bool _checking = false;

  /// Runs [ask] and shows the bridge's refusal as it put it.
  Future<void> _ask(Future<void> Function() ask) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ask();
    } on RpcError catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(error.message)));
    }
  }

  Future<void> _check() async {
    setState(() => _checking = true);
    await _ask(ref.read(bridgeReplicaProvider).checkAgentUpdates);
    if (mounted) setState(() => _checking = false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final connected = ref.watch(connectedDeviceProvider).value != null;
    // Only the agents whose version the bridge told: an older bridge tells
    // none, and there is nothing to show for it.
    final agents = [
      for (final agent
          in ref.watch(agentsProvider).value ?? const <AgentDescriptor>[])
        if (agent.available && agent.update != null) agent,
    ];
    if (!connected || agents.isEmpty) return const SizedBox.shrink();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        NeSectionHeader(label: l10n.agentUpdatesGroup),
        ExpressiveCardGroup(
          count: agents.length + 1,
          itemBuilder: (context, i, position) => ExpressiveCard(
            position: position,
            color: colors.surfaceContainer,
            padding: EdgeInsets.zero,
            child: i < agents.length
                ? _agentTile(l10n, colors, agents[i])
                : ListTile(
                    leading: UxIcon(
                      UxIcons.refresh,
                      color: colors.onSurfaceVariant,
                    ),
                    title: Text(l10n.agentUpdatesCheck),
                    trailing: _checking ? const PolygonLoader(size: 20) : null,
                    onTap: _checking ? null : _check,
                  ),
          ),
        ),
      ],
    );
  }

  Widget _agentTile(
    AppLocalizations l10n,
    ColorScheme colors,
    AgentDescriptor agent,
  ) {
    final update = agent.update!;
    final version = update.installedVersion;
    final latest = update.latestVersion ?? '';
    final updating = update.phase == BridgeUpdatePhase.updating;
    final failure = update.failure;
    final subtitle = switch (update) {
      _ when updating => l10n.bridgeVersionUpdating(latest),
      _ when failure != null =>
        '${l10n.bridgeVersionFailed(version)}\n${failure.message}',
      _ when update.available && !update.canApply =>
        l10n.agentUpdateOnPc(version, latest),
      _ when update.available => l10n.bridgeVersionAvailable(version, latest),
      _ when update.latestVersion == null => version,
      _ => l10n.bridgeVersionUpToDate(version),
    };
    return ListTile(
      leading: AgentLogo(
        agent: AgentIdParsing.fromWireId(agent.agentId),
        size: UxnanSize.iconContent,
        color: colors.onSurfaceVariant,
      ),
      title: Text(agent.displayName),
      subtitle: Text(subtitle),
      trailing: updating
          ? const PolygonLoader(size: 20)
          : update.available && update.canApply
              ? FilledButton.tonal(
                  onPressed: () => _ask(
                    () => ref
                        .read(bridgeReplicaProvider)
                        .updateAgent(agent.agentId),
                  ),
                  child: Text(l10n.bridgeUpdateAction),
                )
              : null,
    );
  }
}

/// The live update-state card: reflects checking / up-to-date / available /
/// downloading (+% when known) / downloaded (install banner) / installing /
/// error, with the matching primary action.
class _UpdateStateCard extends ConsumerWidget {
  const _UpdateStateCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final state = ref.watch(appUpdateControllerProvider);
    final controller = ref.read(appUpdateControllerProvider.notifier);
    final unsupported = state.status?.channel == UpdateChannel.unsupported;

    final subtitle = _subtitle(l10n, state, unsupported: unsupported);
    final trailing = _trailing(
      l10n,
      controller,
      state,
      unsupported: unsupported,
    );

    return ExpressiveCard(
      color: colors.surfaceContainer,
      padding: EdgeInsets.zero,
      child: ListTile(
        leading: UxIcon(
          UxIcons.systemUpdate,
          color: colors.onSurfaceVariant,
        ),
        title: Text(l10n.updateCheckTitle),
        subtitle: Text(subtitle),
        trailing: trailing,
      ),
    );
  }

  String _subtitle(
    AppLocalizations l10n,
    AppUpdateState state, {
    required bool unsupported,
  }) {
    switch (state.phase) {
      case AppUpdatePhase.checking:
        return l10n.updateStatusChecking;
      case AppUpdatePhase.upToDate:
        return unsupported
            ? l10n.updateStatusUnsupported
            : l10n.updateStatusUpToDate;
      case AppUpdatePhase.available:
        final version = state.status?.storeVersion;
        return version == null
            ? l10n.updateAvailableBody
            : l10n.updateAvailableBodyVersion(version);
      case AppUpdatePhase.downloading:
        final fraction = state.install?.fraction;
        return fraction == null
            ? l10n.updateStatusDownloading
            : l10n.updateStatusDownloadingPercent((fraction * 100).round());
      case AppUpdatePhase.downloaded:
        return l10n.updateStatusDownloaded;
      case AppUpdatePhase.installing:
        return l10n.updateStatusInstalling;
      case AppUpdatePhase.error:
        return l10n.updateStatusError;
      case AppUpdatePhase.idle:
        return l10n.updateCheckSubtitle;
    }
  }

  Widget _trailing(
    AppLocalizations l10n,
    AppUpdateController controller,
    AppUpdateState state, {
    required bool unsupported,
  }) {
    switch (state.phase) {
      case AppUpdatePhase.checking:
      case AppUpdatePhase.installing:
        return const PolygonLoader(size: 20);
      case AppUpdatePhase.downloading:
        // Stays a CircularProgressIndicator: it reports how much of the APK has
        // actually downloaded. PolygonLoader is indeterminate by design and
        // cannot draw `fraction`. (Play leaves `fraction` null until it knows
        // the size, and the indicator spins on its own until then.)
        final fraction = state.install?.fraction;
        return SizedBox(
          width: 20,
          height: 20,
          child: CircularProgressIndicator(strokeWidth: 2, value: fraction),
        );
      case AppUpdatePhase.downloaded:
        return FilledButton(
          onPressed: controller.install,
          child: Text(l10n.updateInstallAction),
        );
      case AppUpdatePhase.available:
        final isIos = state.status?.channel == UpdateChannel.appStore;
        return FilledButton(
          onPressed: state.starting ? null : controller.download,
          child: Text(
            isIos ? l10n.updateAction : l10n.updateDownloadAction,
          ),
        );
      case AppUpdatePhase.idle:
      case AppUpdatePhase.upToDate:
      case AppUpdatePhase.error:
        return TextButton(
          onPressed: unsupported ? null : controller.check,
          child: Text(l10n.updateCheckAction),
        );
    }
  }
}

/// The automatic check-interval selector: a radio-row card group for the seven
/// [UpdateCheckInterval] options.
class _IntervalSelector extends ConsumerWidget {
  const _IntervalSelector();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final selected = ref.watch(
      appUpdateControllerProvider.select((s) => s.interval),
    );
    final controller = ref.read(appUpdateControllerProvider.notifier);
    const options = UpdateCheckInterval.values;

    return RadioGroup<UpdateCheckInterval>(
      groupValue: selected,
      onChanged: (value) {
        if (value != null) controller.setInterval(value);
      },
      child: ExpressiveCardGroup(
        count: options.length,
        itemBuilder: (context, i, pos) => ExpressiveCard(
          position: pos,
          color: colors.surfaceContainer,
          padding: EdgeInsets.zero,
          child: RadioListTile<UpdateCheckInterval>(
            value: options[i],
            title: Text(_label(l10n, options[i])),
          ),
        ),
      ),
    );
  }

  String _label(AppLocalizations l10n, UpdateCheckInterval interval) =>
      switch (interval) {
        UpdateCheckInterval.everyLaunch => l10n.updateIntervalEveryLaunch,
        UpdateCheckInterval.every6h => l10n.updateIntervalEvery6h,
        UpdateCheckInterval.every12h => l10n.updateIntervalEvery12h,
        UpdateCheckInterval.every24h => l10n.updateIntervalEvery24h,
        UpdateCheckInterval.every48h => l10n.updateIntervalEvery48h,
        UpdateCheckInterval.weekly => l10n.updateIntervalWeekly,
        UpdateCheckInterval.monthly => l10n.updateIntervalMonthly,
      };
}
