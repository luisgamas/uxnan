import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/core/errors/relay_exception.dart';
import 'package:uxnan/core/errors/transport_exception.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/infrastructure/transport/connection_error_reason.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

void main() {
  test('socket failures, wrapped by the WebSocket client or not', () {
    expect(
      connectionErrorReason(
        WebSocketChannelException.from(
          const SocketException(
            'Connection refused',
            osError: OSError('Connection refused', 61),
          ),
        ),
      ),
      ConnectionLogReason.refused,
    );
    expect(
      connectionErrorReason(
        const SocketException('Failed host lookup: pc.local'),
      ),
      ConnectionLogReason.lookupFailed,
    );
    expect(
      connectionErrorReason(
        const SocketException(
          'x',
          osError: OSError('Network is unreachable', 51),
        ),
      ),
      ConnectionLogReason.unreachable,
    );
    expect(
      connectionErrorReason(const SocketException('Connection timed out')),
      ConnectionLogReason.timeout,
    );
    expect(
      connectionErrorReason(WebSocketChannelException('Connection reset')),
      ConnectionLogReason.closed,
    );
  });

  test('timeouts and a stream that ended under the handshake', () {
    expect(
      connectionErrorReason(TimeoutException('x')),
      ConnectionLogReason.timeout,
    );
    expect(
      connectionErrorReason(StateError('No element')),
      ConnectionLogReason.closedDuringHandshake,
    );
  });

  test("the secure layer's handshake failures", () {
    ConnectionLogReason handshake(String message) => connectionErrorReason(
          TransportException(TransportErrorKind.handshake, message),
        );
    expect(
      handshake('Handshake transcript has expired'),
      ConnectionLogReason.clockSkew,
    );
    expect(
      handshake('Bridge identity key does not match the trusted device'),
      ConnectionLogReason.identityMismatch,
    );
    expect(
      handshake('The direct handshake did not finish in time'),
      ConnectionLogReason.timeout,
    );
    expect(
      handshake('Bridge signature verification failed'),
      ConnectionLogReason.other,
    );
    expect(
      connectionErrorReason(
        const TransportException(TransportErrorKind.incompatibleVersion, 'v'),
      ),
      ConnectionLogReason.incompatibleVersion,
    );
  });

  test("every relay refusal keeps the relay's reason", () {
    for (final failure in RelayFailure.values) {
      final reason = connectionErrorReason(RelayException(failure, 'x'));
      expect(reason.name, startsWith('relay'), reason: failure.name);
    }
    expect(
      connectionErrorReason(
        const RelayException(RelayFailure.revoked, 'x'),
      ),
      ConnectionLogReason.relayRevoked,
    );
  });

  test('anything else is "other"', () {
    expect(connectionErrorReason(Exception('x')), ConnectionLogReason.other);
  });
}
