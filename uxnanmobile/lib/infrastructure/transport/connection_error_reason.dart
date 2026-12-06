import 'dart:async';
import 'dart:io';

import 'package:uxnan/core/errors/relay_exception.dart';
import 'package:uxnan/core/errors/transport_exception.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

/// Names why a connection step failed, in the connection log's closed
/// vocabulary — never by copying the error's text, which can carry an
/// address or the relay's routing path.
///
/// Recognizes what the transport actually throws: a socket error (wrapped
/// by the WebSocket client or not), a timeout, the secure layer's
/// [TransportException]s, the relay's [RelayException]s, and the stream
/// ending under a handshake that was still waiting for the bridge's answer
/// (a [StateError] — how a bridge that no longer trusts the phone closes it).
ConnectionLogReason connectionErrorReason(Object error) => switch (error) {
      RelayException(:final failure) => _relayReason(failure),
      TransportException(kind: TransportErrorKind.incompatibleVersion) =>
        ConnectionLogReason.incompatibleVersion,
      TransportException(kind: TransportErrorKind.timeout) =>
        ConnectionLogReason.timeout,
      TransportException(kind: TransportErrorKind.handshake, :final message) =>
        _handshakeReason(message),
      TransportException() => ConnectionLogReason.other,
      TimeoutException() => ConnectionLogReason.timeout,
      // FOR-DEV: inferred, not stated — a typed refusal from the bridge would
      // make "phone removed" certain; not yet verified on a phone (FOR-DEV.md).
      StateError() => ConnectionLogReason.closedDuringHandshake,
      WebSocketChannelException(:final inner?) => connectionErrorReason(inner),
      WebSocketChannelException(:final message) => _socketReason(message ?? ''),
      SocketException(:final message, :final osError) =>
        _socketReason('$message ${osError?.message ?? ''}'),
      HttpException() || WebSocketException() => ConnectionLogReason.closed,
      _ => ConnectionLogReason.other,
    };

/// The secure layer's handshake failures, by the fixed messages it raises
/// them with (`SecureTransportLayer`, `DirectTransportSelector`).
ConnectionLogReason _handshakeReason(String message) {
  final text = message.toLowerCase();
  if (text.contains('expired')) return ConnectionLogReason.clockSkew;
  if (text.contains('identity key does not match')) {
    return ConnectionLogReason.identityMismatch;
  }
  if (text.contains('in time')) return ConnectionLogReason.timeout;
  return ConnectionLogReason.other;
}

ConnectionLogReason _socketReason(String message) {
  final text = message.toLowerCase();
  if (text.contains('refused')) return ConnectionLogReason.refused;
  if (text.contains('host lookup') ||
      text.contains('nodename') ||
      text.contains('no address associated')) {
    return ConnectionLogReason.lookupFailed;
  }
  if (text.contains('timed out')) return ConnectionLogReason.timeout;
  if (text.contains('closed') || text.contains('reset')) {
    return ConnectionLogReason.closed;
  }
  return ConnectionLogReason.unreachable;
}

ConnectionLogReason _relayReason(RelayFailure failure) => switch (failure) {
      RelayFailure.authFailed => ConnectionLogReason.relayAuthFailed,
      RelayFailure.authTimeout => ConnectionLogReason.relayAuthTimeout,
      RelayFailure.notAllowed => ConnectionLogReason.relayNotAllowed,
      RelayFailure.bridgeOffline => ConnectionLogReason.relayBridgeOffline,
      RelayFailure.bridgeTimeout => ConnectionLogReason.relayBridgeTimeout,
      RelayFailure.peerClosed => ConnectionLogReason.relayPeerClosed,
      RelayFailure.badFrame => ConnectionLogReason.relayProtocol,
      RelayFailure.replaced => ConnectionLogReason.relayReplaced,
      RelayFailure.revoked => ConnectionLogReason.relayRevoked,
      RelayFailure.full => ConnectionLogReason.relayFull,
      RelayFailure.unreachable => ConnectionLogReason.relayUnreachable,
      RelayFailure.protocol => ConnectionLogReason.relayProtocol,
    };
