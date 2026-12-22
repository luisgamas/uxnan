import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/entities/agent_descriptor.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/settings/sections/updates_section_screen.dart';

AgentDescriptor _agent(String id, String name, Map<String, Object?>? update) =>
    AgentDescriptor.fromJson({
      'agentId': id,
      'displayName': name,
      'available': true,
      'update': update,
    });

Map<String, Object?> _update({
  bool available = true,
  bool canApply = true,
  String phase = 'idle',
  Map<String, Object?>? failure,
}) =>
    {
      'installedVersion': '1.0.0',
      'latestVersion': available ? '1.1.0' : '1.0.0',
      'available': available,
      'canApply': canApply,
      'phase': phase,
      'failure': failure,
    };

Future<void> _pump(
  WidgetTester tester,
  List<AgentDescriptor> agents, {
  bool connected = true,
}) async {
  tester.view
    ..physicalSize = const Size(1080, 6000)
    ..devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        connectedDeviceProvider.overrideWithValue(
          AsyncData(
            connected
                ? TrustedDevice(
                    macDeviceId: 'pc-1',
                    macIdentityPublicKey: Uint8List(32),
                    displayName: 'PC',
                    sessionId: 's',
                    pairedAt: DateTime(2026),
                  )
                : null,
          ),
        ),
        agentsProvider.overrideWith((ref) async => agents),
        bridgeStatusProvider.overrideWith((ref) async => null),
      ],
      child: const MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: UpdatesSectionScreen(),
      ),
    ),
  );
  await tester.pump();
  await tester.pump(const Duration(seconds: 2));
}

void main() {
  testWidgets('each agent says its version and offers only what can be done',
      (tester) async {
    await _pump(tester, [
      _agent('claude-code', 'Claude Code', _update(available: false)),
      _agent('codex', 'Codex', _update()),
      _agent('zero', 'Zero', _update(canApply: false)),
      _agent(
        'grok',
        'Grok',
        _update(
          phase: 'failed',
          failure: {'reason': 'install', 'message': 'blocked by policy'},
        ),
      ),
    ]);
    expect(find.text('1.0.0 · up to date'), findsOneWidget);
    expect(find.text('1.0.0 · 1.1.0 is available'), findsOneWidget);
    expect(find.textContaining('update it on your PC'), findsOneWidget);
    expect(find.textContaining('blocked by policy'), findsOneWidget);
    // Codex, and Grok to try again.
    expect(find.widgetWithText(FilledButton, 'Update'), findsNWidgets(2));
  });

  testWidgets('no PC, or a bridge that tells no versions, shows no group',
      (tester) async {
    await _pump(
      tester,
      [_agent('codex', 'Codex', _update())],
      connected: false,
    );
    expect(find.text('Agents on your PC'), findsNothing);
  });

  testWidgets('an older bridge shows no group', (tester) async {
    await _pump(tester, [_agent('codex', 'Codex', null)]);
    expect(find.text('Agents on your PC'), findsNothing);
  });
}
