import 'dart:typed_data';

import 'package:uxnan/core/extensions/uint8list_ext.dart';
import 'package:uxnan/infrastructure/crypto/push_seal_crypto.dart';
import 'package:uxnan/infrastructure/storage/secure_store.dart';

/// Keeps the phone's X25519 push key (architecture/02a §5.9.5): created on
/// first use, its private half kept in the OS keystore under
/// [SecureStore.pushPrivateKey], its public half sent to each bridge on
/// `notifications/register`. One key per installation: every paired bridge
/// seals to the same key, and the background handler needs only this one.
class PushKeyStore {
  /// Creates a [PushKeyStore].
  PushKeyStore({required SecureStore store, PushSealCrypto? crypto})
      : _store = store,
        _crypto = crypto ?? PushSealCrypto();

  final SecureStore _store;
  final PushSealCrypto _crypto;
  Future<PushKeyPair>? _pair;

  /// The push key, created and stored the first time it is asked for. Callers
  /// racing the first call share one key.
  Future<PushKeyPair> keyPair() {
    final pending = _pair ??= _loadOrCreate();
    return pending.then(
      (pair) => pair,
      onError: (Object error, StackTrace stackTrace) {
        // Not kept: the next call tries again.
        if (identical(_pair, pending)) _pair = null;
        return Future<PushKeyPair>.error(error, stackTrace);
      },
    );
  }

  /// The public half as lowercase hex, for `notifications/register`.
  Future<String> publicKeyHex() async => (await keyPair()).publicKey.toHex();

  /// The stored private half, or `null` when there is none (nothing was ever
  /// registered, or the store was cleared). Never creates one: a push that
  /// arrives without a key was not sealed to this installation.
  Future<Uint8List?> privateKey() async {
    final stored = await _store.read(SecureStore.pushPrivateKey);
    if (stored == null || stored.length != 64) return null;
    return stored.fromHex();
  }

  Future<PushKeyPair> _loadOrCreate() async {
    final existing = await privateKey();
    if (existing != null) {
      return PushKeyPair(
        privateKey: existing,
        publicKey: await _crypto.publicKeyOf(existing),
      );
    }
    final created = await _crypto.generateKeyPair();
    await _store.write(SecureStore.pushPrivateKey, created.privateKey.toHex());
    return created;
  }
}
