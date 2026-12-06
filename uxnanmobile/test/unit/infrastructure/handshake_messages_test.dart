import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/enums/handshake_mode.dart';
import 'package:uxnan/infrastructure/transport/handshake_messages.dart';

ClientHello _hello({
  int lastAppliedBridgeOutboundSeq = 0,
  String? bridgeInstanceId,
}) =>
    ClientHello(
      sessionId: 'session-xyz',
      handshakeMode: HandshakeMode.trustedReconnect,
      phoneDeviceId: 'phone-1',
      phoneIdentityPublicKey: Uint8List.fromList(List<int>.filled(32, 1)),
      phoneEphemeralPublicKey: Uint8List.fromList(List<int>.filled(32, 2)),
      clientNonce: Uint8List.fromList(List<int>.filled(32, 3)),
      lastAppliedBridgeOutboundSeq: lastAppliedBridgeOutboundSeq,
      bridgeInstanceId: bridgeInstanceId,
    );

void main() {
  group('ClientHello.toJson resumeState', () {
    test('omits resumeState when no seq has been applied (0)', () {
      final json = _hello().toJson();
      expect(json.containsKey('resumeState'), isFalse);
    });

    test('carries resumeState.lastAppliedBridgeOutboundSeq when > 0', () {
      final json = _hello(lastAppliedBridgeOutboundSeq: 7).toJson();
      expect(json['resumeState'], {'lastAppliedBridgeOutboundSeq': 7});
    });

    test('serializes the core handshake fields as hex', () {
      final json = _hello().toJson();
      expect(json['kind'], 'clientHello');
      expect(json['sessionId'], 'session-xyz');
      expect(json['handshakeMode'], 'trusted_reconnect');
      expect(json['clientNonce'], '03' * 32);
    });
  });

  group('bridge run (architecture/02a §5.9.2)', () {
    test('resumeState names the bridge run its seq counts in', () {
      final json = _hello(
        lastAppliedBridgeOutboundSeq: 7,
        bridgeInstanceId: 'run-1',
      ).toJson();
      expect(json['resumeState'], {
        'lastAppliedBridgeOutboundSeq': 7,
        'bridgeInstanceId': 'run-1',
      });
      // A cursor of 0 tied to a run is still a cursor: sent with its run.
      expect(_hello(bridgeInstanceId: 'run-1').toJson()['resumeState'], {
        'lastAppliedBridgeOutboundSeq': 0,
        'bridgeInstanceId': 'run-1',
      });
    });

    test('Ready reads the bridge run and the gap flag', () {
      final ready = Ready.fromJson({
        'kind': 'ready',
        'sessionId': 's',
        'keyEpoch': 1,
        'macDeviceId': 'mac-1',
        'bridgeInstanceId': 'run-2',
        'gap': true,
        'outboundSeq': 41,
      });
      expect(ready.bridgeInstanceId, 'run-2');
      expect(ready.gap, isTrue);
      expect(ready.outboundSeq, 41);
    });

    test('Ready without them names no run and no gap', () {
      final ready = Ready.fromJson({
        'kind': 'ready',
        'sessionId': 's',
        'keyEpoch': 1,
        'macDeviceId': 'mac-1',
        'bridgeInstanceId': '',
      });
      expect(ready.bridgeInstanceId, isNull);
      expect(ready.gap, isFalse);
      expect(ready.outboundSeq, 0);
    });
  });
}
