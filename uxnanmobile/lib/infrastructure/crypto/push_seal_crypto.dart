import 'dart:convert';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';
import 'package:uxnan/core/constants/protocol_constants.dart';

/// The phone's X25519 push key: its private half stays in secure storage, its
/// public half is what the bridge seals every background push to.
class PushKeyPair {
  /// Creates a [PushKeyPair].
  const PushKeyPair({required this.privateKey, required this.publicKey});

  /// 32-byte X25519 private key (secure storage only).
  final Uint8List privateKey;

  /// 32-byte X25519 public key (sent on `notifications/register`).
  final Uint8List publicKey;
}

/// Opens the background pushes the bridge sealed for this phone
/// (architecture/02a §5.9.5) — the E2EE session's primitives, nothing else:
///
/// ```text
/// sealed = 0x01 | ephemeralPublic(32) | nonce(12) | ciphertext | tag(16)
/// shared = X25519(phonePushPrivate, ephemeralPublic)     (all-zero → refuse)
/// key    = HKDF-SHA256(shared, salt = ephemeralPublic || phonePushPublic,
///                      info = "uxnan-push-v1", 32 bytes)
/// aad    = 0x01 | ephemeralPublic
/// ```
///
/// The bridge's sealer (`bridge/src/push/push-seal.ts`) and this opener are
/// pinned to the same vector (`shared/test/vectors/push-seal-v1.json`).
class PushSealCrypto {
  /// Creates a [PushSealCrypto].
  PushSealCrypto();

  final X25519 _x25519 = X25519();
  final Hkdf _hkdf = Hkdf(hmac: Hmac.sha256(), outputLength: 32);
  final AesGcm _aesGcm = AesGcm.with256bits();

  static const int _keyBytes = 32;
  static const int _nonceBytes = 12;
  static const int _tagBytes = 16;
  static const int _headerBytes = 1 + _keyBytes;

  /// A fresh push key pair.
  Future<PushKeyPair> generateKeyPair() async {
    final pair = await _x25519.newKeyPair();
    final privateKey = await pair.extractPrivateKeyBytes();
    final publicKey = await pair.extractPublicKey();
    return PushKeyPair(
      privateKey: Uint8List.fromList(privateKey),
      publicKey: Uint8List.fromList(publicKey.bytes),
    );
  }

  /// The public key of a stored [privateKey].
  Future<Uint8List> publicKeyOf(Uint8List privateKey) async {
    final pair = await _x25519.newKeyPairFromSeed(privateKey);
    return Uint8List.fromList((await pair.extractPublicKey()).bytes);
  }

  /// Opens [sealedBase64] with this phone's [privateKey]; returns the
  /// plaintext, or `null` when it was not sealed to this key, was altered, or
  /// is malformed. Never throws.
  Future<Uint8List?> open({
    required Uint8List privateKey,
    required String sealedBase64,
  }) async {
    try {
      final sealed = base64.decode(sealedBase64);
      if (sealed.length < _headerBytes + _nonceBytes + _tagBytes ||
          sealed[0] != ProtocolConstants.pushSealVersion) {
        return null;
      }
      final header = sealed.sublist(0, _headerBytes);
      final ephemeralPublic = header.sublist(1);
      final nonce = sealed.sublist(_headerBytes, _headerBytes + _nonceBytes);
      final body = sealed.sublist(_headerBytes + _nonceBytes);
      final pair = await _x25519.newKeyPairFromSeed(privateKey);
      final ownPublic = (await pair.extractPublicKey()).bytes;
      final shared = await (await _x25519.sharedSecretKey(
        keyPair: pair,
        remotePublicKey:
            SimplePublicKey(ephemeralPublic, type: KeyPairType.x25519),
      ))
          .extractBytes();
      // A low-order ephemeral key gives an all-zero secret anyone can compute.
      if (shared.every((b) => b == 0)) return null;
      final key = await _hkdf.deriveKey(
        secretKey: SecretKey(shared),
        nonce: [...ephemeralPublic, ...ownPublic],
        info: utf8.encode(ProtocolConstants.pushSealInfo),
      );
      final clear = await _aesGcm.decrypt(
        SecretBox(
          body.sublist(0, body.length - _tagBytes),
          nonce: nonce,
          mac: Mac(body.sublist(body.length - _tagBytes)),
        ),
        secretKey: key,
        aad: header,
      );
      return Uint8List.fromList(clear);
    } on Object {
      return null;
    }
  }
}
