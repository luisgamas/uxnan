import 'dart:async';

import 'package:rxdart/rxdart.dart';
import 'package:uxnan/application/managers/thread_manager.dart' show RpcSend;
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/value_objects/share_link.dart';

/// The connected PC's shared links, as its bridge reports them, and the
/// `share/*` actions the phone can ask for (architecture/02a §5.10.4).
///
/// The bridge owns shared links: it seals a page with a key only the link
/// carries, uploads the ciphertext to the user's own relay Worker and keeps
/// the record. This manager only mirrors the list (`share/list` on every
/// connect, then `stream/share/changed`) and asks; it never seals or uploads.
/// A link carries its key: it is shown and handed to the share sheet, never
/// logged.
class ShareManager {
  /// Creates a [ShareManager] and starts following [domainEvents].
  ///
  /// [sendUploadRequest] carries the requests the bridge answers only after
  /// uploading to the Worker (create, republish) with a longer wait
  /// ([uploadTimeout]); it defaults to [sendRequest].
  ShareManager({
    required RpcSend sendRequest,
    required Stream<DomainEvent> domainEvents,
    Stream<ConnectionPhase>? connectionPhases,
    RpcSend? sendUploadRequest,
  })  : _sendRequest = sendRequest,
        _sendUploadRequest = sendUploadRequest ?? sendRequest {
    _eventsSub = domainEvents.listen(_onEvent);
    _phaseSub = connectionPhases?.listen(_onPhase);
  }

  /// How long a publish may take: sealing and uploading up to 10 MiB.
  static const Duration uploadTimeout = Duration(seconds: 150);

  final RpcSend _sendRequest;
  final RpcSend _sendUploadRequest;
  late final StreamSubscription<DomainEvent> _eventsSub;
  StreamSubscription<ConnectionPhase>? _phaseSub;
  ConnectionPhase? _phase;

  final BehaviorSubject<ShareList?> _list = BehaviorSubject.seeded(null);

  /// The connected PC's links; `null` while not connected, before they were
  /// read, or against a bridge that does not know `share/list`.
  Stream<ShareList?> get listStream => _list.stream;

  /// The last list the bridge reported this connection.
  ShareList? get list => _list.value;

  void _onPhase(ConnectionPhase phase) {
    final was = _phase;
    _phase = phase;
    if (phase == ConnectionPhase.connected &&
        was != ConnectionPhase.connected) {
      unawaited(refresh());
    } else if (phase != ConnectionPhase.connected) {
      // A new connection may be another PC: its links stand once read.
      _list.add(null);
    }
  }

  void _onEvent(DomainEvent event) {
    if (event case ShareChangedEvent(:final list)) {
      if (ShareList.fromJson(list) case final ShareList next) _list.add(next);
    }
  }

  /// Re-reads the list (`share/list`). Never throws.
  Future<ShareList?> refresh() async {
    try {
      final response = await _sendRequest('share/list');
      if (response.error != null) return null;
      final next = ShareList.fromJson(response.result);
      if (next != null) _list.add(next);
      return next;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('share/list failed', error, stackTrace);
      return null;
    }
  }

  /// Publishes the view [viewId] as a link living [expiresIn] (`null`: until
  /// revoked — sent as such, since leaving it out would take the PC's default
  /// lifetime). Throws the bridge's `RpcError` when it refuses.
  Future<ShareLink> shareView(
    String viewId, {
    required Duration? expiresIn,
    String? title,
  }) =>
      _record(
        'share/create',
        {
          'source': {'viewId': viewId},
          if (title != null) 'title': title,
          'expiresInMs': expiresIn?.inMilliseconds,
        },
        upload: true,
      );

  /// Republishes the source's current content under the same link.
  Future<ShareLink> republish(String shareId) =>
      _record('share/update', {'shareId': shareId}, upload: true);

  /// Takes a link down. Always allowed.
  Future<void> revoke(String shareId) async {
    final response = await _sendRequest('share/revoke', {'shareId': shareId});
    final error = response.error;
    if (error != null) throw error;
    final current = _list.value;
    if (current != null) {
      _list.add(
        ShareList(
          links: [
            for (final link in current.links)
              if (link.shareId != shareId) link,
          ],
          availability: current.availability,
          agentSharing: current.agentSharing,
        ),
      );
    }
  }

  /// Lets agents publish links, or stops them (`settings/set`). The new
  /// value arrives with `stream/share/changed`.
  Future<void> setAgentSharing({required bool enabled}) async {
    final response =
        await _sendRequest('settings/set', {'agentSharing': enabled});
    final error = response.error;
    if (error != null) throw error;
  }

  Future<ShareLink> _record(
    String method,
    Map<String, dynamic> params, {
    bool upload = false,
  }) async {
    final send = upload ? _sendUploadRequest : _sendRequest;
    final response = await send(method, params);
    final error = response.error;
    if (error != null) throw error;
    final link = ShareLink.fromJson(response.result);
    if (link == null) throw StateError('$method: malformed answer');
    final current = _list.value;
    if (current != null) {
      _list.add(
        ShareList(
          links: [
            link,
            for (final other in current.links)
              if (other.shareId != link.shareId) other,
          ],
          availability: current.availability,
          agentSharing: current.agentSharing,
        ),
      );
    }
    return link;
  }

  /// Releases resources.
  Future<void> dispose() async {
    await _eventsSub.cancel();
    await _phaseSub?.cancel();
    await _list.close();
  }
}
