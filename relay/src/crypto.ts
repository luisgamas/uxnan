/**
 * The Worker's few cryptographic checks, shared by the relay rooms and the
 * share vaults: Ed25519 signatures from a bridge or a phone, SHA-256, and the
 * host keys the Worker was deployed with.
 */

/** The Ed25519 public keys (hex) in the `UXNAN_HOST_KEYS` binding. */
export function parseHostKeys(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter((k) => /^[0-9a-f]{64}$/.test(k));
}

/** Whether [sigHex] is [keyHex]'s Ed25519 signature of [message]; never throws. */
export async function verifyEd25519(
  keyHex: string,
  sigHex: string,
  message: string,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('raw', hexToBytes(keyHex), 'Ed25519', false, [
      'verify',
    ]);
    return await crypto.subtle.verify(
      'Ed25519',
      key,
      hexToBytes(sigHex),
      new TextEncoder().encode(message),
    );
  } catch {
    return false;
  }
}

/** SHA-256 of text (UTF-8) or bytes, as lowercase hex. */
export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

export function randomHex(bytes: number): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
