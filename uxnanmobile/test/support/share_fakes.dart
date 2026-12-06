import 'package:uxnan/domain/value_objects/rpc_message.dart';

/// A shared link as the bridge sends it (`ShareRecord`).
Map<String, Object?> shareRecordJson({
  String shareId = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  String title = 'Quarterly plan',
  String viewId = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  String? url =
      'https://uxnan-relay.me.workers.dev/s/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa#kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk',
  int? expiresInMs,
  String publishedBy = 'person',
}) =>
    {
      'shareId': shareId,
      'title': title,
      'source': {'kind': 'view', 'viewId': viewId},
      'kind': 'view',
      if (url != null) 'url': url,
      'createdAgoMs': 0,
      'updatedAgoMs': 0,
      if (expiresInMs != null) 'expiresInMs': expiresInMs,
      'revision': 1,
      'bytes': 1200,
      'publishedBy': publishedBy,
    };

/// The bridge's `share/list` answer (`ShareListResult`).
Map<String, Object?> shareListJson({
  List<Map<String, Object?>> shares = const [],
  String availability = 'ready',
  bool agentSharing = false,
}) =>
    {
      'shares': shares,
      'availability': availability,
      'agentSharing': agentSharing,
    };

/// A bridge that answers `share/*` in the contract's shape: the list for
/// `share/list`, [record] for create/update, `{}` for the rest.
class FakeShareBridge {
  /// Creates a [FakeShareBridge].
  FakeShareBridge({required this.list, Map<String, Object?>? record})
      : record = record ?? shareRecordJson();

  /// What `share/list` answers.
  Map<String, Object?> list;

  /// What `share/create` and `share/update` answer.
  Map<String, Object?> record;

  /// Methods the bridge refuses, with its message.
  final Map<String, String> refusals = {};

  /// Every request, in order.
  final List<(String, Map<String, dynamic>?)> requests = [];

  /// Requests that went through the long-wait (upload) sender.
  final List<String> viaUpload = [];

  /// The plain sender.
  Future<RpcMessage> send(String method, [Map<String, dynamic>? params]) =>
      _answer(method, params);

  /// The long-wait sender.
  Future<RpcMessage> sendUpload(
    String method, [
    Map<String, dynamic>? params,
  ]) {
    viaUpload.add(method);
    return _answer(method, params);
  }

  Future<RpcMessage> _answer(
    String method,
    Map<String, dynamic>? params,
  ) async {
    requests.add((method, params));
    final refusal = refusals[method];
    if (refusal != null) {
      return RpcMessage(
        id: '1',
        error: RpcError(code: -32000, message: refusal),
      );
    }
    return RpcMessage(
      id: '1',
      result: switch (method) {
        'share/list' => list,
        'share/create' || 'share/update' => record,
        _ => const <String, Object?>{},
      },
    );
  }
}
