import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/application/services/workspace_grouping.dart';
import 'package:uxnan/core/errors/relay_exception.dart';
import 'package:uxnan/core/errors/transport_exception.dart';
import 'package:uxnan/domain/entities/connection_recovery_state.dart';
import 'package:uxnan/domain/entities/project.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/client_kind.dart';
import 'package:uxnan/domain/enums/thread_activity.dart';
import 'package:uxnan/domain/enums/thread_status.dart';
import 'package:uxnan/domain/enums/thread_sync_state.dart';
import 'package:uxnan/domain/value_objects/client_presence.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/domain/value_objects/thread_origin.dart';
import 'package:uxnan/domain/value_objects/thread_queue_state.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/providers/open_thread_provider.dart';
import 'package:uxnan/presentation/providers/thread_preview_provider.dart';
import 'package:uxnan/presentation/providers/workspace_git_provider.dart';
import 'package:uxnan/presentation/router/app_router.dart';
import 'package:uxnan/presentation/screens/devices/connection_details_screen.dart';
import 'package:uxnan/presentation/screens/threads/space_rows.dart';
import 'package:uxnan/presentation/screens/threads/threads_screen.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/widgets/agent_logo.dart';
import 'package:uxnan/presentation/widgets/agent_status_indicator.dart';
import 'package:uxnan/presentation/widgets/ne_card.dart';
import '../../support/ux_icon_finder.dart';

Thread _thread(
  String id,
  String title,
  String agentId, {
  String? cwd,
  String? projectId,
  ThreadOrigin? origin,
}) =>
    Thread(
      id: id,
      title: title,
      agentId: agentId,
      syncState: ThreadSyncState.synced,
      status: ThreadStatus.active,
      lastActivity: DateTime(2026, 6, 6, 10, 30),
      cwd: cwd,
      projectId: projectId,
      origin: origin,
    );

Widget _wrap({
  required List<Thread> threads,
  Map<String, ThreadActivity> activity = const {},
  List<Project> projects = const [],
  Map<String, List<Project>> otherPcProjects = const {},
  Map<String, WorkspaceRepo> repos = const {},
  String? openThread,
  bool connected = false,
  bool embedded = false,
  List<ClientPresence> presence = const [],
  RelayFailure? relayFailure,
  TransportErrorKind? transportFailure,
  List<TrustedDevice> pcs = const [],
}) {
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (_, __) => embedded
            ? const Scaffold(
                body: ThreadsScreen(deviceId: 'mac-1', embedded: true),
              )
            : const ThreadsScreen(deviceId: 'mac-1'),
      ),
      // Stand-ins for the folder's own screens: what is pinned here is that a
      // row reaches them for the right folder, not what they draw.
      GoRoute(
        path: AppRoutes.workspaceFilesPattern,
        builder: (_, state) =>
            Text('files:${state.uri.queryParameters['cwd']}'),
      ),
      GoRoute(
        path: AppRoutes.workspaceGitPattern,
        builder: (_, state) => Text('git:${state.uri.queryParameters['cwd']}'),
      ),
    ],
  );
  return ProviderScope(
    overrides: [
      // Which conversation the content pane holds — only the wide layout has
      // one, and it is what the open row is marked from.
      openThreadProvider.overrideWith(() => _FixedOpenThread(openThread)),
      // The row's reply preview reads the message store; a list test has no
      // database, and pulling the real one in leaves drift timers pending.
      threadPreviewProvider.overrideWith((ref, key) async => null),
      threadsProvider.overrideWith((ref) => Stream.value(threads)),
      // The list is grouped by project: the PC's registry, as the replica
      // keeps it. Feeding it keeps the real database out.
      // The replica keeps one registry per PC; this screen shows mac-1.
      projectsProvider.overrideWith(
        (ref, deviceId) => Stream.value(
          deviceId == 'mac-1'
              ? projects
              : otherPcProjects[deviceId] ?? const [],
        ),
      ),
      // The screen now asks the bridge which folders are worktrees of which
      // repository. Left real, that reaches a live ThreadManager and opens the
      // database. An empty table is also exactly what an older bridge yields,
      // which is the flat list most of these tests assert.
      workspaceRepoTableProvider.overrideWith((ref) async => repos),
      // A held queue is one of the things that blocks a thread, so the
      // queue stream is part of the row's state too.
      threadQueuesProvider.overrideWith(
        (ref) => Stream.value(const <String, ThreadQueueState>{}),
      ),
      // The row's state now includes "the agent asked and is waiting on
      // you", which the manager tracks; feed it directly so the real one
      // (drift, transport, its poll timers) stays out of a widget test.
      awaitingInputProvider.overrideWith(
        (ref) => Stream.value(const <String, Set<String>>{}),
      ),
      threadActivityProvider.overrideWith((ref) => Stream.value(activity)),
      unreadThreadsProvider.overrideWith(
        (ref) => Stream.value(const <String>{}),
      ),
      // No live bridge in the widget test: report no auth info so tiles keep
      // their normal status dot (the real provider would hit the session).
      authStatusProvider.overrideWith((ref, agentId) => null),
      trustedDevicesProvider.overrideWith((ref) => Stream.value(pcs)),
      connectedDeviceProvider.overrideWith(
        (ref) => Stream.value(
          connected
              ? TrustedDevice(
                  macDeviceId: 'mac-1',
                  displayName: 'PC',
                  macIdentityPublicKey: Uint8List(32),
                  sessionId: 'session-1',
                  pairedAt: DateTime(2026),
                )
              : null,
        ),
      ),
      bridgePresenceProvider.overrideWith((ref) => Stream.value(presence)),
      // Connected, the bridge-update banner asks the bridge what it runs;
      // left real, that spins up the session coordinator and its database.
      bridgeStatusProvider.overrideWith((ref) async => null),
      // A folder row reads its git state; connected, the real provider would
      // ask a live bridge.
      workspaceGitProvider.overrideWith(
        (ref, cwd) async => (git: null, stale: false),
      ),
      connectingDeviceProvider.overrideWith((ref) => Stream.value(null)),
      // The PC the reconnection loop works on, and why its last attempt
      // failed: the offline banner says the relay's reason for this PC.
      activeMacProvider.overrideWith(
        (ref) => Stream.value(
          TrustedDevice(
            macDeviceId: 'mac-1',
            displayName: 'PC',
            macIdentityPublicKey: Uint8List(32),
            sessionId: 'session-1',
            pairedAt: DateTime(2026),
          ),
        ),
      ),
      connectionRecoveryProvider.overrideWith(
        (ref) => Stream.value(
          ConnectionRecoveryState(
            isRecovering: relayFailure != null || transportFailure != null,
            lastRelayFailure: relayFailure,
            lastTransportFailure: transportFailure,
          ),
        ),
      ),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
    ),
  );
}

void main() {
  testWidgets('the offline banner opens the connection details', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          connectionLogEntriesProvider.overrideWith(
            (ref) => Stream.value(const <ConnectionLogEntry>[]),
          ),
        ],
        child: _wrap(threads: [_thread('a', 'One', 'codex')]),
      ),
    );
    await tester.pump();
    await tester.pump();

    await tester.tap(find.text('Connection details'));
    await tester.pumpAndSettle();
    expect(find.byType(ConnectionDetailsScreen), findsOneWidget);
  });

  testWidgets('the offline banner says why the relay refused this PC', (
    tester,
  ) async {
    await tester.pumpWidget(
      _wrap(
        threads: [_thread('a', 'One', 'codex')],
        relayFailure: RelayFailure.bridgeOffline,
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(
      find.text('Your PC is offline or its bridge is stopped.'),
      findsOneWidget,
    );
    expect(
      find.text('Not connected to this PC — showing a cached view.'),
      findsNothing,
    );
  });

  testWidgets(
      'the offline banner says when no route reaches this PC from here '
      '(no direct host answered, remote access off)', (tester) async {
    await tester.pumpWidget(
      _wrap(
        threads: [_thread('a', 'One', 'codex')],
        transportFailure: TransportErrorKind.noRoute,
        pcs: [
          TrustedDevice(
            macDeviceId: 'mac-1',
            displayName: 'Studio',
            macIdentityPublicKey: Uint8List(32),
            sessionId: 'session-1',
            pairedAt: DateTime(2026),
          ),
        ],
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(
      find.text(
        "Can't reach Studio from this network: its remote access is off. "
        "Turn it on from the PC — or from here, the next time you're on the "
        'same network.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('without a relay reason the banner keeps its plain line', (
    tester,
  ) async {
    await tester.pumpWidget(_wrap(threads: [_thread('a', 'One', 'codex')]));
    await tester.pump();
    await tester.pump();

    expect(
      find.text('Not connected to this PC — showing a cached view.'),
      findsOneWidget,
    );
  });

  testWidgets('a conversation started in Uxnan Desktop is marked', (
    tester,
  ) async {
    await tester.pumpWidget(
      _wrap(
        threads: [
          _thread(
            'a',
            'From the desk',
            'codex',
            origin: const ThreadOrigin(kind: ClientKind.desktop, name: 'mac'),
          ),
          _thread(
            'b',
            'From the phone',
            'codex',
            origin: const ThreadOrigin(kind: ClientKind.phone, name: 'Pixel'),
          ),
        ],
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.byTooltip('Started in Uxnan Desktop'), findsOneWidget);
  });

  testWidgets('says when Uxnan Desktop is linked to the same bridge', (
    tester,
  ) async {
    await tester.pumpWidget(
      _wrap(
        threads: [_thread('a', 'One', 'codex')],
        connected: true,
        presence: [
          ClientPresence(
            id: 'local:desktop',
            kind: ClientKind.desktop,
            name: 'studio',
            since: DateTime(2026),
          ),
        ],
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Linked with Uxnan Desktop on studio'), findsOneWidget);
    // Connected, the screen schedules timed work; unmount and let it run out.
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(minutes: 1));
  });

  testWidgets('the phone alone with the bridge shows no link note', (
    tester,
  ) async {
    await tester.pumpWidget(
      _wrap(threads: [_thread('a', 'One', 'codex')], connected: true),
    );
    await tester.pump();
    await tester.pump();

    expect(find.textContaining('Linked with Uxnan Desktop'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(minutes: 1));
  });

  testWidgets('renders a tile per conversation, with no filter chips',
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        threads: [
          _thread('a', 'Fix the login bug', 'codex'),
          _thread('b', 'Add dark mode', 'claude-code'),
        ],
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Fix the login bug'), findsOneWidget);
    expect(find.text('Add dark mode'), findsOneWidget);
    // The grouping and the two orderings replaced them.
    expect(find.byType(FilterChip), findsNothing);
  });

  testWidgets(
      "a removed project's conversations list under Other, not its folder",
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        threads: [
          _thread('a', 'Kept', 'codex', cwd: '/dev/app', projectId: 'p-app'),
          _thread('b', 'Orphan', 'codex', cwd: '/dev/gone', projectId: 'p-x'),
        ],
        projects: const [Project(id: 'p-app', name: 'App', cwd: '/dev/app')],
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('App'), findsOneWidget);
    expect(find.text('Other conversations'), findsOneWidget);
    // The old folder is gone from the list; its conversation is not.
    expect(find.text('gone'), findsNothing);
    expect(find.text('Orphan'), findsOneWidget);
    // "Other" is no folder: nothing to start in it.
    final other = find.byKey(const ValueKey('workspace-other'));
    expect(
      find.descendant(of: other, matching: findUxIcon(UxIcons.add)),
      findsNothing,
    );
  });

  testWidgets('shows the empty state when there are no threads', (
    tester,
  ) async {
    await tester.pumpWidget(_wrap(threads: const []));
    await tester.pump();

    expect(find.text('No threads yet'), findsOneWidget);
  });

  testWidgets('long-pressing a thread opens the actions menu', (tester) async {
    await tester.pumpWidget(
      _wrap(threads: [_thread('th-9', 'Fix the login bug', 'codex')]),
    );
    await tester.pump();

    await tester.longPress(find.text('Fix the login bug'));
    await tester.pumpAndSettle();

    expect(find.text('Rename'), findsOneWidget);
    expect(find.text('Copy thread ID'), findsOneWidget);
    expect(find.text('Delete'), findsOneWidget);
    // The sheet header shows the thread id for reference.
    expect(find.text('th-9'), findsOneWidget);
  });

  testWidgets('a row reads state, then who, then what', (tester) async {
    await tester
        .pumpWidget(_wrap(threads: [_thread('t1', 'Claude', 'Fix it')]));
    await tester.pumpAndSettle();

    // The order `uxnandesktop` reads in, and the order the eye needs: whether a
    // row wants you decides whether you read the rest of it.
    final indicator = tester.getTopLeft(find.byType(AgentStatusIndicator)).dx;
    final logo = tester.getTopLeft(find.byType(AgentLogo)).dx;
    final title = tester.getTopLeft(find.text('Claude')).dx;
    expect(indicator, lessThan(logo));
    expect(logo, lessThan(title));

    // The mark identifies and the indicator only signals, so the mark is the
    // larger of the two — and neither is a 44 dp avatar competing with the
    // text beside it.
    expect(
      tester.getSize(find.byType(AgentLogo)).width,
      greaterThan(tester.getSize(find.byType(AgentStatusIndicator)).width),
    );
  });

  testWidgets('agent marks carry no border and no shadow', (tester) async {
    await tester
        .pumpWidget(_wrap(threads: [_thread('t1', 'Claude', 'Fix it')]));
    await tester.pumpAndSettle();

    // A framed, shadowed tile inside a card read as the CARD having a shadow —
    // which is what it looked like, and why this is asserted rather than
    // trusted.
    final boxes = tester.widgetList<Container>(
      find.descendant(
        of: find.byType(AgentLogo),
        matching: find.byType(Container),
      ),
    );
    for (final box in boxes) {
      final decoration = box.decoration;
      if (decoration is! BoxDecoration) continue;
      expect(decoration.border, isNull);
      expect(decoration.boxShadow, anyOf(isNull, isEmpty));
    }
  });

  testWidgets('the row you are reading is marked, and only in that layout',
      (tester) async {
    // Beside a permanent drawer the list never leaves the screen, so a list
    // that never says which row is open makes you hold the answer in your
    // head. On a phone the open conversation IS the screen — marking a row you
    // cannot see while reading it would be marking nothing.
    await tester.pumpWidget(
      _wrap(
        threads: [_thread('t1', 'Fix login', 'claude-code')],
        openThread: 't1',
      ),
    );
    await tester.pump();

    final colors = ThemeData.dark().colorScheme;
    final card = tester.widget<NeCard>(find.byType(NeCard).first);
    expect(card.color, isNotNull, reason: 'the open row is not marked at all');
    expect(
      card.color,
      isNot(colors.surfaceContainer),
      reason: 'the open row looks like every other row',
    );
  });

  group('folders', () {
    Thread inFolder(String id, String title, String cwd) => Thread(
          id: id,
          title: title,
          agentId: 'claude-code',
          syncState: ThreadSyncState.synced,
          status: ThreadStatus.active,
          cwd: cwd,
        );

    testWidgets('a folder heads its conversations and counts them',
        (tester) async {
      await tester.pumpWidget(
        _wrap(
          threads: [
            inFolder('a', 'Fix login', '/dev/app'),
            inFolder('b', 'Dark mode', '/dev/app'),
            inFolder('c', 'Docs', '/dev/web'),
          ],
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('app'), findsOneWidget);
      expect(find.text('web'), findsOneWidget);
      // Second line: how much is in there, without opening it.
      expect(find.text('2 conversations'), findsOneWidget);
      expect(find.text('1 conversation'), findsOneWidget);
    });

    testWidgets(
        'closed conversations fold under one row per folder, and unfold on tap',
        (tester) async {
      Thread closed(String id, String title) => Thread(
            id: id,
            title: title,
            agentId: 'codex',
            syncState: ThreadSyncState.synced,
            status: ThreadStatus.closed,
            cwd: '/dev/app',
          );
      await tester.pumpWidget(
        _wrap(
          threads: [
            inFolder('a', 'Fix login', '/dev/app'),
            closed('b', 'Old idea'),
            closed('c', 'Older idea'),
          ],
        ),
      );
      await tester.pump();
      await tester.pump();

      // The working set, then one quiet fold — what the desktop's sidebar
      // lists, with the rest a tap away.
      expect(find.text('Fix login'), findsOneWidget);
      expect(find.text('Old idea'), findsNothing);
      expect(find.text('2 closed conversations'), findsOneWidget);
      // The folder still counts everything it holds.
      expect(find.text('3 conversations'), findsOneWidget);

      await tester.tap(find.text('2 closed conversations'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('Old idea'), findsOneWidget);
      expect(find.text('Older idea'), findsOneWidget);
      expect(find.text('Hide closed conversations'), findsOneWidget);
    });

    testWidgets('a closed conversation that is working stays in the list',
        (tester) async {
      await tester.pumpWidget(
        _wrap(
          threads: const [
            Thread(
              id: 'w',
              title: 'Still running',
              agentId: 'codex',
              syncState: ThreadSyncState.synced,
              status: ThreadStatus.closed,
              cwd: '/dev/app',
            ),
          ],
          activity: const {'w': ThreadActivity.running},
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('Still running'), findsOneWidget);
      expect(find.textContaining('closed conversation'), findsNothing);
    });

    testWidgets(
        'the actions sheet offers to close an open '
        'conversation', (tester) async {
      await tester.pumpWidget(
        _wrap(threads: [inFolder('a', 'Fix login', '/dev/app')]),
      );
      await tester.pump();
      await tester.pump();
      await tester.longPress(find.text('Fix login'));
      await tester.pumpAndSettle();
      expect(find.text('Close'), findsOneWidget);
      expect(find.text('Reopen'), findsNothing);
    });

    testWidgets('closing a folder hides its rows but not its state',
        (tester) async {
      await tester.pumpWidget(
        _wrap(threads: [inFolder('a', 'Fix login', '/dev/app')]),
      );
      await tester.pump();
      await tester.pump();

      await tester.tap(find.text('app'));
      await tester.pump(const Duration(milliseconds: 300));

      expect(find.text('Fix login'), findsNothing);
      // A closed folder still reports what is happening inside it — otherwise
      // closing one hides the very thing the screen exists for.
      expect(find.byType(AgentStatusIndicator), findsWidgets);
    });

    testWidgets('a folder shows its agents only while it is closed',
        (tester) async {
      await tester.pumpWidget(
        _wrap(
          threads: [
            inFolder('a', 'Fix login', '/dev/app'),
            inFolder('b', 'Ship it', '/dev/app'),
          ],
        ),
      );
      await tester.pump();
      await tester.pump();

      // Open, each conversation carries its own mark one row below, so
      // repeating them on the header would say the same thing twice.
      final openMarks = find.byType(AgentLogo).evaluate().length;

      await tester.tap(find.text('app'));
      await tester.pump(const Duration(milliseconds: 300));

      // Closed, that evidence is gone and the header has to stand in for it.
      expect(find.text('Fix login'), findsNothing);
      expect(find.byType(AgentLogo), findsWidgets);
      expect(
        find.byType(AgentLogo).evaluate().length,
        lessThan(openMarks),
        reason: 'a closed folder summarises its agents, it does not list them',
      );
    });

    testWidgets('worktrees group even when the bridge has NO configured roots',
        (tester) async {
      // The bug this pins, found on the first real machine it met: the table
      // was built by asking `git/worktrees` once per CONFIGURED ROOT, and
      // `workspaceRoots` is optional and frequently empty — a conversation can
      // be started anywhere through the folder picker. With none configured the
      // provider bailed before asking anything, so the hierarchy silently never
      // appeared, on a code path with no error to notice.
      await tester.pumpWidget(
        _wrap(
          // No configured roots at all — the shape that broke it.
          threads: [
            inFolder('a', 'Fix login', '/dev/app'),
            inFolder('b', 'Ship it', '/dev/app-feature'),
          ],
          connected: true,
          repos: const {
            '/dev/app': WorkspaceRepo(key: '/dev/app', label: 'app'),
            '/dev/app-feature': WorkspaceRepo(key: '/dev/app', label: 'app'),
          },
        ),
      );
      await tester.pump();
      await tester.pump();

      // The repository heads both folders, and both folders are still there.
      expect(find.byType(RepoGroupRow), findsOneWidget);
      expect(find.text('app-feature'), findsOneWidget);
    });

    testWidgets('collapsing the main folder does not collapse its project',
        (tester) async {
      // Reported from the device: a repository is identified by its main
      // worktree's path, which is ALSO the identity of the folder for that
      // worktree. Collapse state is a set of those strings, so the two rows
      // shared one — tapping the main folder shut the whole project, and
      // keeping a project open with its folders closed was impossible.
      await tester.pumpWidget(
        _wrap(
          threads: [
            inFolder('a', 'Fix login', '/dev/app'),
            inFolder('b', 'Ship it', '/dev/app-feature'),
          ],
          connected: true,
          repos: {
            '/dev/app':
                WorkspaceRepo(key: repoKeyFor('/dev/app'), label: 'app'),
            '/dev/app-feature':
                WorkspaceRepo(key: repoKeyFor('/dev/app'), label: 'app'),
          },
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.byType(RepoGroupRow), findsOneWidget);
      // Two folders under it: the main worktree and its sibling.
      expect(find.byType(WorkspaceGroupRow), findsNWidgets(2));

      // Collapse the MAIN worktree's folder, which shares a path with the
      // project heading it.
      await tester.tap(find.text('app').last);
      await tester.pump(const Duration(milliseconds: 300));

      // The project is still open, with both folders still listed.
      expect(find.byType(RepoGroupRow), findsOneWidget);
      expect(find.byType(WorkspaceGroupRow), findsNWidgets(2));
      // And only that folder's conversation went away.
      expect(find.text('Fix login'), findsNothing);
      expect(find.text('Ship it'), findsOneWidget);
    });

    testWidgets('a project moves its count with the fold, like a folder does',
        (tester) async {
      // A fixed-width pane cannot keep everything on one row and hope: with
      // the branch, the count and the agent marks all competing, the line ran
      // out of room. Open, the folders are right there to be counted and the
      // count sits quietly on the right; closed, they are gone and it earns a
      // line of its own.
      await tester.pumpWidget(
        _wrap(
          threads: [
            inFolder('a', 'Fix login', '/dev/app'),
            inFolder('b', 'Ship it', '/dev/app-feature'),
          ],
          connected: true,
          repos: {
            '/dev/app':
                WorkspaceRepo(key: repoKeyFor('/dev/app'), label: 'app'),
            '/dev/app-feature':
                WorkspaceRepo(key: repoKeyFor('/dev/app'), label: 'app'),
          },
        ),
      );
      await tester.pump();
      await tester.pump();

      final repoRow = find.byType(RepoGroupRow);
      final openHeight = tester.getSize(repoRow).height;

      // Collapse the project itself.
      await tester
          .tap(find.descendant(of: repoRow, matching: find.text('app')));
      await tester.pump(const Duration(milliseconds: 300));

      expect(
        tester.getSize(find.byType(RepoGroupRow)).height,
        greaterThan(openHeight),
        reason: 'closed, the count should take a line of its own',
      );
      // And the folders it was counting really are gone.
      expect(find.byType(WorkspaceGroupRow), findsNothing);
    });

    testWidgets('long-pressing a folder opens its details with the full path',
        (tester) async {
      await tester.pumpWidget(
        _wrap(threads: [inFolder('a', 'Fix login', '/dev/app')]),
      );
      await tester.pump();
      await tester.pump();

      await tester.longPress(find.text('app'));
      await tester.pump(const Duration(milliseconds: 400));

      // The row shows a name; two folders can share one, so the path that
      // tells them apart lives here.
      expect(find.text('/dev/app'), findsOneWidget);
      expect(find.text('Copy path'), findsOneWidget);
    });

    testWidgets('a sibling worktree is just another folder', (tester) async {
      await tester.pumpWidget(
        _wrap(
          threads: [
            inFolder('a', 'On main', '/dev/app'),
            inFolder('b', 'On a branch', '/dev/app--feature'),
          ],
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('app'), findsOneWidget);
      expect(find.text('app--feature'), findsOneWidget);
    });

    testWidgets('every folder offers to start a conversation in it',
        (tester) async {
      await tester.pumpWidget(
        _wrap(threads: [inFolder('a', 'Fix login', '/dev/app')]),
      );
      await tester.pump();
      await tester.pump();

      expect(findUxIcon(UxIcons.add), findsOneWidget);
    });

    testWidgets('a folder opens its own files and source control',
        (tester) async {
      // They belong to the folder, not to a conversation: reachable from the
      // row, before (and without) opening any thread in it.
      await tester.pumpWidget(
        _wrap(
          threads: [inFolder('a', 'Fix login', '/dev/my app')],
          connected: true,
        ),
      );
      await tester.pump();
      await tester.pump();

      await tester.tap(find.byTooltip('Browse files'));
      await tester.pumpAndSettle();
      // The path survives the trip through the route's query intact —
      // spaces and all.
      expect(find.text('files:/dev/my app'), findsOneWidget);

      // Pushed over the list, as a phone does — so back returns to it.
      Navigator.of(tester.element(find.text('files:/dev/my app'))).pop();
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Source control'));
      await tester.pumpAndSettle();
      expect(find.text('git:/dev/my app'), findsOneWidget);
    });

    testWidgets("a folder's tools wait for a live channel to its PC",
        (tester) async {
      // Both read the folder through the bridge; browsing a PC we are not
      // connected to must not reach whichever one we are.
      await tester.pumpWidget(
        _wrap(threads: [inFolder('a', 'Fix login', '/dev/app')]),
      );
      await tester.pump();
      await tester.pump();

      expect(find.byTooltip('Browse files'), findsOneWidget);
      expect(find.byTooltip('Source control'), findsOneWidget);
      await tester.tap(find.byTooltip('Browse files'));
      await tester.tap(find.byTooltip('Source control'));
      await tester.pumpAndSettle();
      expect(find.textContaining('files:'), findsNothing);
      expect(find.textContaining('git:'), findsNothing);
    });

    testWidgets("the drawer's narrow column folds a folder's tools into a menu",
        (tester) async {
      // Three buttons in a 320 dp column left the folder's name a few
      // letters. The drawer keeps "+" and puts the other two behind one ⋮.
      await tester.pumpWidget(
        _wrap(
          threads: [inFolder('a', 'Fix login', '/dev/app')],
          connected: true,
          embedded: true,
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.byTooltip('Browse files'), findsNothing);
      expect(findUxIcon(UxIcons.add), findsOneWidget);

      await tester.tap(find.byTooltip('Folder tools'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Source control'));
      await tester.pumpAndSettle();
      expect(find.text('git:/dev/app'), findsOneWidget);
    });

    testWidgets(
        'the project ordering orders the whole top level, repositories and '
        'lone folders alike', (tester) async {
      // Two repositories were compared by the project ordering, but a
      // repository and a lone folder by the folder ordering — two orderings
      // in one comparison, and the list came out in whatever order the sort
      // happened to visit it. Every level persists its own choice.
      SharedPreferences.setMockInitialValues({
        'uxnan.threads.sort.projects': 'name',
      });
      tester.view.physicalSize = const Size(600, 2400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        _wrap(
          threads: [
            inFolder('z', 'In zeta', '/dev/zeta'),
            inFolder('a', 'On main', '/dev/app'),
            inFolder('b', 'On a branch', '/dev/app-feature'),
            inFolder('m', 'In mid', '/dev/mid'),
          ],
          connected: true,
          repos: {
            '/dev/app':
                WorkspaceRepo(key: repoKeyFor('/dev/app'), label: 'app'),
            '/dev/app-feature':
                WorkspaceRepo(key: repoKeyFor('/dev/app'), label: 'app'),
          },
        ),
      );
      await tester.pump();
      await tester.pump();
      await tester.pump();

      double top(String label) => tester.getTopLeft(find.text(label).first).dy;
      expect(top('app'), lessThan(top('mid')));
      expect(top('mid'), lessThan(top('zeta')));
    });

    testWidgets("a PC's list never shows another PC's projects",
        (tester) async {
      // The registry used to be the CONNECTED PC's: browsing one PC while
      // connected to another listed that other PC's empty projects among
      // this one's folders.
      await tester.pumpWidget(
        _wrap(
          threads: [inFolder('a', 'Fix login', '/dev/app')],
          otherPcProjects: {
            'mac-2': const [
              Project(id: 'p2', name: 'elsewhere', cwd: '/dev/elsewhere'),
            ],
          },
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('app'), findsOneWidget);
      expect(find.text('elsewhere'), findsNothing);
    });

    testWidgets("a folder's heading keeps clear of its first conversation",
        (tester) async {
      // Held down, the heading paints its highlight while the details sheet
      // rises; flush against the row under it, the two read as one block.
      await tester.pumpWidget(
        _wrap(threads: [inFolder('a', 'Fix login', '/dev/app')]),
      );
      await tester.pump();
      await tester.pump();

      final heading = tester.getRect(find.byType(WorkspaceGroupRow));
      final firstThread = tester.getRect(
        find.ancestor(
          of: find.text('Fix login'),
          matching: find.byType(NeCard),
        ),
      );
      expect(firstThread.top - heading.bottom, greaterThan(0));
    });
  });
}

/// Pins which conversation the content pane is showing.
class _FixedOpenThread extends OpenThread {
  _FixedOpenThread(this.threadId);

  final String? threadId;

  @override
  String? build() => threadId;
}
