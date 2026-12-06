import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:uuid/uuid.dart';
import 'package:uxnan/core/utils/clock_format.dart';
import 'package:uxnan/domain/enums/agent_id.dart';
import 'package:uxnan/domain/value_objects/provider_usage.dart';
import 'package:uxnan/domain/value_objects/window_pace.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/profile/usage_format.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/agent_logo.dart';
import 'package:uxnan/presentation/widgets/expressive_card.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/ne_badge.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// Plan limits: how much of each provider's allowance is used, read live from
/// the connected PC (`agent/usageStats` — the bridge asks each provider's own
/// CLI). Each window shows what is used, where the window stands in
/// time, and whether the current pace reaches the limit before it resets.
/// Codex's redeemable resets can be spent from here, as on the desktop.
///
/// Hidden while no PC is connected: limits are live, never cached.
class UsageSection extends ConsumerWidget {
  /// Creates a [UsageSection].
  const UsageSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final connected = ref.watch(connectedDeviceProvider).value;
    if (connected == null) return const SizedBox.shrink();
    final usageAsync = ref.watch(usageStatsProvider);
    final shown = (usageAsync.value ?? const <ProviderUsage>[])
        .where((u) => u.status != UsageStatus.notInstalled)
        .toList();
    final loading = usageAsync.isLoading;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(l10n.usageLimitsTitle, style: textTheme.titleLarge),
                  Text(
                    l10n.usageLimitsFrom(connected.displayName),
                    style: textTheme.bodySmall?.copyWith(
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
            if (loading) const PolygonLoader(),
          ],
        ),
        const SizedBox(height: UxnanSpacing.sm),
        if (shown.isNotEmpty)
          ExpressiveCardGroup(
            count: shown.length,
            itemBuilder: (context, index, position) => _ProviderCard(
              usage: shown[index],
              position: position,
            ),
          )
        else if (!loading)
          Text(
            l10n.usageNoData,
            style:
                textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),
          ),
      ],
    );
  }
}

class _ProviderCard extends ConsumerWidget {
  const _ProviderCard({
    required this.usage,
    required this.position,
  });

  final ProviderUsage usage;
  final CardGroupPosition position;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final agent = _agentOf(usage.provider);
    final plan = usage.account?.plan;
    final type = usage.account?.accountType;
    final resets = usage.resetCredits;
    return ExpressiveCard(
      position: position,
      color: colors.surfaceContainer,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (agent != null)
                AgentLogo(
                  agent: agent,
                  size: UxnanSize.iconContent,
                  color: colors.onSurface,
                )
              else
                UxIcon(
                  UxIcons.code,
                  size: UxnanSize.iconContent,
                  color: colors.onSurfaceVariant,
                ),
              const SizedBox(width: UxnanSpacing.md),
              Expanded(
                child: Text(
                  usage.provider.displayName,
                  style: textTheme.titleMedium,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              // The plan, said once: its name, else the kind of account (a
              // type derived from that same plan would only repeat it).
              if (plan != null)
                NeBadge(label: plan)
              else if (type != null)
                NeBadge(label: _accountTypeLabel(l10n, type)),
            ],
          ),
          if (usage.status != UsageStatus.ok) ...[
            const SizedBox(height: UxnanSpacing.sm),
            Text(
              usage.status == UsageStatus.error
                  ? (usage.message ?? l10n.usageLoadError)
                  : l10n.usageNotSignedIn,
              style: textTheme.bodySmall?.copyWith(
                color: usage.status == UsageStatus.error
                    ? colors.error
                    : colors.onSurfaceVariant,
              ),
            ),
          ] else ...[
            if (usage.windows.isEmpty && usage.credits.isEmpty)
              Padding(
                padding: const EdgeInsets.only(top: UxnanSpacing.sm),
                child: Text(
                  l10n.usageNoWindow,
                  style: textTheme.bodySmall?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                ),
              ),
            for (final window in usage.windows) ...[
              const SizedBox(height: UxnanSpacing.md),
              _WindowBar(window: window),
            ],
            for (final (i, balance) in usage.credits.indexed) ...[
              SizedBox(height: i == 0 ? UxnanSpacing.md : UxnanSpacing.xs),
              _Line(
                icon: UxIcons.accountBalanceWallet,
                text: '${balanceFigure(l10n, balance)} · '
                    '${balanceLabel(l10n, balance)}',
              ),
            ],
            if (resets != null && resets.available > 0) ...[
              const SizedBox(height: UxnanSpacing.sm),
              _Resets(provider: usage.provider, resets: resets),
            ],
          ],
        ],
      ),
    );
  }
}

/// One window: what is used, a mark where the window stands in time, when it
/// resets, and whether the current pace reaches the limit first.
class _WindowBar extends StatelessWidget {
  const _WindowBar({required this.window});

  final UsageWindow window;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final label = windowLabel(l10n, window);
    final used = window.usedPercent.clamp(0, 100).toDouble();
    final pace = WindowPace.of(window, DateTime.now());
    final hot = pace?.runsOutIn != null;
    final fill = used >= 90 ? colors.error : colors.primary;
    final reset = window.resetsAt;
    final lines = [
      if (reset != null && reset.isAfter(DateTime.now()))
        _resetLabel(l10n, reset),
      if (pace != null && hot)
        l10n.usagePaceRunsOut(shortDuration(pace.runsOutIn!))
      else if (pace != null)
        l10n.usagePaceOk,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                label,
                style: textTheme.labelLarge,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            Text(
              '${window.usedPercent.round()}%',
              style: textTheme.titleSmall?.copyWith(
                color: fill,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
        const SizedBox(height: UxnanSpacing.xs),
        Semantics(
          label: label,
          value: '${window.usedPercent.round()}%',
          child: SizedBox(
            height: 12,
            child: LayoutBuilder(
              builder: (context, constraints) => Stack(
                alignment: Alignment.centerLeft,
                children: [
                  ClipRRect(
                    borderRadius: const BorderRadius.all(UxnanRadius.full),
                    child: LinearProgressIndicator(
                      value: used / 100,
                      minHeight: UxnanSpacing.sm,
                      backgroundColor: colors.surfaceContainerHighest,
                      color: fill,
                    ),
                  ),
                  // Where the window stands in time: used left of this mark
                  // means spending slower than the window passes.
                  if (pace != null)
                    Positioned(
                      left: (constraints.maxWidth * pace.elapsed - 2)
                          .clamp(0, constraints.maxWidth - 4),
                      top: 0,
                      bottom: 0,
                      child: Container(
                        width: 4,
                        decoration: BoxDecoration(
                          color: colors.onSurface,
                          border: Border.symmetric(
                            vertical:
                                BorderSide(color: colors.surfaceContainer),
                          ),
                          borderRadius:
                              const BorderRadius.all(UxnanRadius.full),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
        if (lines.isNotEmpty) ...[
          const SizedBox(height: UxnanSpacing.xs),
          Text(
            lines.join(' · '),
            style: textTheme.labelSmall?.copyWith(
              color: hot ? colors.error : colors.onSurfaceVariant,
            ),
          ),
        ],
      ],
    );
  }
}

/// Codex's redeemable resets: how many, when the next one expires, and a
/// button that spends the soonest-expiring one, after a confirmation.
class _Resets extends ConsumerStatefulWidget {
  const _Resets({required this.provider, required this.resets});

  final UsageProvider provider;
  final ResetCredits resets;

  @override
  ConsumerState<_Resets> createState() => _ResetsState();
}

class _ResetsState extends ConsumerState<_Resets> {
  bool _busy = false;

  Future<void> _redeem() async {
    final l10n = AppLocalizations.of(context);
    final next = widget.resets.entries.firstOrNull;
    final ok = await showDialog<bool>(
      context: context,
      anchorPoint: context.displayAnchor,
      builder: (context) => AlertDialog(
        title: Text(l10n.usageRedeemTitle),
        content: Text(
          l10n.usageRedeemBody(widget.resets.available - 1),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(l10n.actionCancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.usageRedeemAction),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(usageStatsProvider.notifier).redeemReset(
            widget.provider,
            attempt: const Uuid().v4(),
            creditId: next?.id,
          );
    } on UsageRedeemException catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
          ..clearSnackBars()
          ..showSnackBar(SnackBar(content: Text(error.message)));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final resets = widget.resets;
    final expires = resets.entries.firstOrNull?.expiresAt;
    final command = resets.redeemCommand;
    final muted = Theme.of(context)
        .textTheme
        .bodySmall
        ?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: _Line(
                icon: UxIcons.refresh,
                text: [
                  l10n.usageResetsAvailable(resets.available),
                  if (expires != null)
                    l10n.usageResetExpires(DateFormat.MMMd().format(expires)),
                ].join(' · '),
              ),
            ),
            // A reset the bridge can spend (Codex) is redeemed from here,
            // after a confirmation; one only the CLI spends gets no button.
            if (command == null) ...[
              const SizedBox(width: UxnanSpacing.sm),
              FilledButton.tonal(
                onPressed: _busy ? null : _redeem,
                child: Text(l10n.usageRedeemAction),
              ),
            ],
          ],
        ),
        if (resets.entries.length > 1 ||
            resets.entries.any((e) => (e.title ?? '').isNotEmpty))
          for (final entry in resets.entries)
            Padding(
              padding: const EdgeInsets.only(
                left: UxnanSize.iconContentSmall + UxnanSpacing.sm,
                top: UxnanSpacing.xs,
              ),
              child: Text(
                [
                  if ((entry.title ?? '').isNotEmpty)
                    entry.title!
                  else
                    l10n.usageResetEntry,
                  if (entry.expiresAt != null)
                    l10n.usageResetEntryExpires(
                      DateFormat.MMMd().format(entry.expiresAt!),
                    ),
                ].join(' · '),
                style: muted,
              ),
            ),
        if (command != null)
          Padding(
            padding: const EdgeInsets.only(
              left: UxnanSize.iconContentSmall + UxnanSpacing.sm,
              top: UxnanSpacing.xs,
            ),
            child: Text(
              l10n.usageRedeemInCli(widget.provider.cliName, command),
              style: muted,
            ),
          ),
      ],
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.icon, required this.text});

  final UxIconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Row(
      children: [
        UxIcon(
          icon,
          size: UxnanSize.iconContentSmall,
          color: colors.onSurfaceVariant,
        ),
        const SizedBox(width: UxnanSpacing.sm),
        Expanded(
          child: Text(
            text,
            style: Theme.of(context)
                .textTheme
                .bodySmall
                ?.copyWith(color: colors.onSurfaceVariant),
          ),
        ),
      ],
    );
  }
}

/// The reset label: a relative duration for a window resetting within a day
/// ("Resets in 6h 30min"), days and the clock time past that ("Resets in 5d at
/// 14:30").
String _resetLabel(AppLocalizations l10n, DateTime reset) {
  final diff = reset.difference(DateTime.now());
  if (diff.inDays >= 1) {
    return l10n.usageResetsInDays(diff.inDays, formatClock(reset));
  }
  return l10n.usageResetsIn(shortDuration(diff));
}

AgentId? _agentOf(UsageProvider provider) => switch (provider) {
      UsageProvider.codex => AgentId.codex,
      UsageProvider.claude => AgentId.claudeCode,
      UsageProvider.grok => AgentId.grok,
      UsageProvider.antigravity => AgentId.antigravity,
      UsageProvider.opencode => AgentId.opencode,
      UsageProvider.copilot => null,
    };

String _accountTypeLabel(AppLocalizations l10n, AccountType type) =>
    switch (type) {
      AccountType.subscription => l10n.usageAccountSubscription,
      AccountType.payAsYouGo => l10n.usageAccountPayAsYouGo,
      AccountType.free => l10n.usageAccountFree,
      AccountType.team => l10n.usageAccountTeam,
      AccountType.enterprise => l10n.usageAccountEnterprise,
    };
