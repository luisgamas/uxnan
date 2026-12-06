import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/router/app_router.dart';
import 'package:uxnan/presentation/router/pane_navigation.dart';
import 'package:uxnan/presentation/screens/onboarding/features_page.dart';
import 'package:uxnan/presentation/screens/onboarding/floating_agents.dart';
import 'package:uxnan/presentation/screens/onboarding/install_step_page.dart';
import 'package:uxnan/presentation/screens/onboarding/onboarding_background.dart';
import 'package:uxnan/presentation/screens/onboarding/onboarding_page_layout.dart';
import 'package:uxnan/presentation/screens/onboarding/welcome_page.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/agent_logos.dart';
import 'package:uxnan/presentation/widgets/icon_surface.dart';
import 'package:uxnan/presentation/widgets/ne_button.dart';
import 'package:uxnan/presentation/widgets/ne_entrance_scope.dart';

/// Multi-page onboarding flow ending in a CTA to scan the pairing QR.
class OnboardingScreen extends StatefulWidget {
  /// Creates an [OnboardingScreen].
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _controller = PageController();
  int _index = 0;

  static const int _pageCount = 4;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  bool get _isLast => _index == _pageCount - 1;

  void _animateTo(int page) => _controller.animateToPage(
        page,
        duration: const Duration(milliseconds: 280),
        curve: Curves.easeInOut,
      );

  void _scanQr() => context.push(AppRoutes.pairing);

  void _enterCode() => context.push(AppRoutes.manualPairing);

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    return Scaffold(
      // Plain Scaffold, so the scope is declared here: only NeScaffold carries
      // one for free, and this flow predates it.
      body: NeEntranceScope(
        child: Stack(
          children: [
            const Positioned.fill(child: OnboardingBackground()),
            SafeArea(
              child: Center(
                child: ConstrainedBox(
                  constraints:
                      const BoxConstraints(maxWidth: UxnanSpacing.maxFormWidth),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          // A way out, on every page. This flow is always
                          // opened from somewhere — the empty home, the
                          // drawer, the welcome pane — and without it the only
                          // exit was the system back, which iOS has no button
                          // for, on a phone or a tablet.
                          Padding(
                            padding: const EdgeInsets.all(UxnanSpacing.sm),
                            child: IconSurface(
                              icon: UxIcons.close,
                              tooltip: MaterialLocalizations.of(context)
                                  .closeButtonTooltip,
                              onPressed: context.closePane,
                            ),
                          ),
                          const Spacer(),
                          AnimatedOpacity(
                            opacity: _isLast ? 0 : 1,
                            duration: const Duration(milliseconds: 200),
                            child: TextButton(
                              onPressed: _isLast
                                  ? null
                                  : () => _animateTo(_pageCount - 1),
                              child: Text(l10n.onboardingSkip),
                            ),
                          ),
                        ],
                      ),
                      Expanded(
                        child: PageView(
                          controller: _controller,
                          onPageChanged: (page) =>
                              setState(() => _index = page),
                          children: [
                            const WelcomePage(),
                            const FeaturesPage(),
                            const InstallStepPage(),
                            _PairPage(),
                          ],
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(
                          UxnanSpacing.lg,
                          UxnanSpacing.sm,
                          UxnanSpacing.lg,
                          UxnanSpacing.lg,
                        ),
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: Theme.of(context)
                                .colorScheme
                                .surfaceContainerLow,
                            borderRadius:
                                const BorderRadius.all(Radius.circular(32)),
                          ),
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(
                              UxnanSpacing.lg,
                              UxnanSpacing.md,
                              UxnanSpacing.lg,
                              UxnanSpacing.sm,
                            ),
                            child: Column(
                              children: [
                                _PageDots(count: _pageCount, index: _index),
                                const SizedBox(height: UxnanSpacing.xl),
                                _BottomControls(
                                  isFirst: _index == 0,
                                  isLast: _isLast,
                                  onBack: () => _animateTo(_index - 1),
                                  onNext: () => _animateTo(_index + 1),
                                  onScan: _scanQr,
                                ),
                                AnimatedOpacity(
                                  opacity: _isLast ? 1 : 0,
                                  duration: const Duration(milliseconds: 200),
                                  child: TextButton(
                                    onPressed: _isLast ? _enterCode : null,
                                    child: Text(l10n.actionEnterCode),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PairPage extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return OnboardingPageLayout(
      icon: UxIcons.qrCodeScanner,
      title: l10n.onboardingPairTitle,
      body: l10n.onboardingPairBody,
      top: const FloatingAgents(
        assets: [AgentLogos.claude, AgentLogos.kilocode, AgentLogos.goose],
        placements: FloatingAgents.layoutD,
      ),
    );
  }
}

class _BottomControls extends StatelessWidget {
  const _BottomControls({
    required this.isFirst,
    required this.isLast,
    required this.onBack,
    required this.onNext,
    required this.onScan,
  });

  final bool isFirst;
  final bool isLast;
  final VoidCallback onBack;
  final VoidCallback onNext;
  final VoidCallback onScan;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    final primary = isLast
        ? NeButton.icon(
            onPressed: onScan,
            icon: UxIcons.qrCodeScanner,
            label: l10n.actionScanQr,
          )
        : NeButton(onPressed: onNext, label: l10n.onboardingNext);

    if (isFirst) {
      return SizedBox(width: double.infinity, child: primary);
    }
    return Row(
      children: [
        Expanded(
          child: NeButton.outlined(
            onPressed: onBack,
            label: l10n.onboardingBack,
          ),
        ),
        const SizedBox(width: UxnanSpacing.md),
        Expanded(child: primary),
      ],
    );
  }
}

class _PageDots extends StatelessWidget {
  const _PageDots({required this.count, required this.index});

  final int count;
  final int index;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List<Widget>.generate(count, (i) {
        final isActive = i == index;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 240),
          margin: const EdgeInsets.symmetric(horizontal: UxnanSpacing.xs),
          width: isActive ? 24 : 8,
          height: 8,
          decoration: BoxDecoration(
            color: isActive ? colors.primary : colors.outline,
            borderRadius: const BorderRadius.all(UxnanRadius.full),
          ),
        );
      }),
    );
  }
}
