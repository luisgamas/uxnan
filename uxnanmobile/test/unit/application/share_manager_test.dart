import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/managers/share_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/share_link.dart';

import '../../support/share_fakes.dart';

void main() {
  late FakeShareBridge bridge;
  late StreamController<DomainEvent> events;
  late StreamController<ConnectionPhase> phases;
  late ShareManager manager;

  setUp(() {
    bridge = FakeShareBridge(list: shareListJson());
    events = StreamController<DomainEvent>.broadcast();
    phases = StreamController<ConnectionPhase>.broadcast();
    manager = ShareManager(
      sendRequest: bridge.send,
      sendUploadRequest: bridge.sendUpload,
      domainEvents: events.stream,
      connectionPhases: phases.stream,
    );
  });

  tearDown(() async {
    await manager.dispose();
    await events.close();
    await phases.close();
  });

  test('reads the list on connect and forgets it on disconnect', () async {
    phases.add(ConnectionPhase.connected);
    await pumpEventQueue();
    expect(bridge.requests.single.$1, 'share/list');
    expect(manager.list?.availability, ShareAvailability.ready);
    phases.add(ConnectionPhase.reconnecting);
    await pumpEventQueue();
    expect(manager.list, isNull);
  });

  test('a stream/share/changed replaces the mirror; a malformed one does not',
      () async {
    events.add(
      ShareChangedEvent(
        list: shareListJson(
          shares: [shareRecordJson(expiresInMs: 3 * 86400000)],
          agentSharing: true,
        ),
      ),
    );
    await pumpEventQueue();
    expect(manager.list?.links.single.expiresIn, const Duration(days: 3));
    expect(manager.list?.agentSharing, isTrue);
    events.add(const ShareChangedEvent(list: {'shares': 'no'}));
    await pumpEventQueue();
    expect(manager.list?.links, hasLength(1));
  });

  test('sharing a view uses the long wait and puts the link in front',
      () async {
    await manager.refresh();
    final link = await manager.shareView(
      'b' * 32,
      title: 'Plan',
      expiresIn: const Duration(days: 7),
    );
    expect(bridge.viaUpload, ['share/create']);
    expect(bridge.requests.last.$2, {
      'source': {'viewId': 'b' * 32},
      'title': 'Plan',
      'expiresInMs': 7 * 86400000,
    });
    expect(manager.list?.forView('b' * 32), link);
  });

  test('until revoked is sent as such: absent would take the PC default',
      () async {
    bridge.list = shareListJson();
    await manager.refresh();
    await manager.shareView('b' * 32, expiresIn: null);
    expect(bridge.requests.last.$2, {
      'source': {'viewId': 'b' * 32},
      'expiresInMs': null,
    });
  });

  test('a refusal comes back as the bridge wrote it', () async {
    bridge.refusals['share/create'] = 'Set up your relay first.';
    expect(
      () => manager.shareView('b' * 32, expiresIn: null),
      throwsA(
        isA<RpcError>().having(
          (e) => e.message,
          'message',
          'Set up your relay first.',
        ),
      ),
    );
  });

  test('revoke drops the link; the agent switch is a settings/set', () async {
    bridge.list = shareListJson(shares: [shareRecordJson()]);
    await manager.refresh();
    await manager.revoke('a' * 32);
    expect(manager.list?.links, isEmpty);
    await manager.setAgentSharing(enabled: true);
    expect(bridge.requests.last.$1, 'settings/set');
    expect(bridge.requests.last.$2, {'agentSharing': true});
  });

  test('ShareLink parses the record and refuses a malformed one', () {
    final link = ShareLink.fromJson(shareRecordJson(publishedBy: 'agent'));
    expect(link?.byAgent, isTrue);
    expect(link?.viewId, 'b' * 32);
    expect(link?.expiresIn, isNull);
    expect(ShareLink.fromJson({'shareId': 'x'}), isNull);
    expect(
      ShareList.fromJson(shareListJson(availability: 'update-needed'))
          ?.availability,
      ShareAvailability.updateNeeded,
    );
  });
}
