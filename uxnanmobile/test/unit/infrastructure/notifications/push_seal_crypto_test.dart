import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/core/extensions/uint8list_ext.dart';
import 'package:uxnan/domain/value_objects/sealed_push_payload.dart';
import 'package:uxnan/infrastructure/crypto/push_seal_crypto.dart';

/// The vector the bridge's sealer reproduces byte for byte
/// (`bridge/test/push/push-seal.test.ts`) — one file, both languages.
Map<String, dynamic> _vector() => jsonDecode(
      File('../shared/test/vectors/push-seal-v1.json').readAsStringSync(),
    ) as Map<String, dynamic>;

void main() {
  final vector = _vector();
  final phonePrivate = (vector['phonePrivateKey'] as String).fromHex();
  final crypto = PushSealCrypto();

  test('opens the shared vector the bridge sealed', () async {
    final clear = await crypto.open(
      privateKey: phonePrivate,
      sealedBase64: vector['sealed'] as String,
    );
    expect(clear, isNotNull);
    expect(utf8.decode(clear!), vector['plaintext']);
    final payload = SealedPushPayload.tryParse(jsonDecode(utf8.decode(clear)));
    expect(payload?.kind, PushEventKind.turnCompleted);
    expect(payload?.agent, 'Claude Code');
  });

  test('derives the same public key as the bridge', () async {
    expect(
      (await crypto.publicKeyOf(phonePrivate)).toHex(),
      vector['phonePublicKey'],
    );
    expect(
      (await crypto.publicKeyOf(
        (vector['ephemeralPrivateKey'] as String).fromHex(),
      ))
          .toHex(),
      vector['ephemeralPublicKey'],
    );
  });

  test('refuses an altered push, a low-order key, another key and junk',
      () async {
    for (final sealed in [
      vector['tampered'] as String,
      vector['lowOrder'] as String,
      'AQID',
      'not base64!',
      '',
    ]) {
      expect(
        await crypto.open(privateKey: phonePrivate, sealedBase64: sealed),
        isNull,
        reason: sealed,
      );
    }
    final other = await crypto.generateKeyPair();
    expect(
      await crypto.open(
        privateKey: other.privateKey,
        sealedBase64: vector['sealed'] as String,
      ),
      isNull,
    );
    // A wrong version byte is refused before any key work.
    final raw = base64.decode(vector['sealed'] as String);
    final wrongVersion = Uint8List.fromList(raw)..[0] = 2;
    expect(
      await crypto.open(
        privateKey: phonePrivate,
        sealedBase64: base64.encode(wrongVersion),
      ),
      isNull,
    );
  });

  test('a generated key pair is consistent', () async {
    final pair = await crypto.generateKeyPair();
    expect(pair.privateKey, hasLength(32));
    expect(await crypto.publicKeyOf(pair.privateKey), pair.publicKey);
  });
}
