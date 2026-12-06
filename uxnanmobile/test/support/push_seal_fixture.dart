import 'dart:convert';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';

/// Seals [payload] to [phonePublicKey] the way the bridge does
/// (`bridge/src/push/push-seal.ts`, architecture/02a §5.9.5), so tests can
/// feed the phone's opener real sealed pushes. The cross-language agreement
/// itself is pinned by the shared vector (`push_seal_crypto_test.dart`).
Future<String> sealPushForTest(
  Uint8List phonePublicKey,
  Map<String, Object?> payload,
) async {
  final x25519 = X25519();
  final ephemeral = await x25519.newKeyPair();
  final ephemeralPublic = (await ephemeral.extractPublicKey()).bytes;
  final shared = await (await x25519.sharedSecretKey(
    keyPair: ephemeral,
    remotePublicKey: SimplePublicKey(phonePublicKey, type: KeyPairType.x25519),
  ))
      .extractBytes();
  final key = await Hkdf(hmac: Hmac.sha256(), outputLength: 32).deriveKey(
    secretKey: SecretKey(shared),
    nonce: [...ephemeralPublic, ...phonePublicKey],
    info: utf8.encode('uxnan-push-v1'),
  );
  final header = [1, ...ephemeralPublic];
  final box = await AesGcm.with256bits().encrypt(
    utf8.encode(jsonEncode(payload)),
    secretKey: key,
    aad: header,
  );
  return base64.encode([
    ...header,
    ...box.nonce,
    ...box.cipherText,
    ...box.mac.bytes,
  ]);
}
