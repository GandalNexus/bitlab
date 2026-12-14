const VERSION = 1;
const PBKDF2_ITERATIONS = 310_000;
const PBKDF2_HASH = 'SHA-256';
const KEY_LENGTH_BITS = 256;
const SALT_BYTES = 16;
const IV_BYTES = 12;

function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str: string): Uint8Array {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getSubtle(): Promise<SubtleCrypto> {
  const subtle = (globalThis.crypto ?? (await import('node:crypto')).webcrypto).subtle;
  if (!subtle) {
    throw new Error('Web Crypto API indisponible — chiffrement impossible.');
  }
  return subtle;
}

async function deriveKey(
  subtle: SubtleCrypto,
  passphrase: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: PBKDF2_HASH,
    },
    keyMaterial,
    { name: 'AES-GCM', length: KEY_LENGTH_BITS },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptWithPassphrase(
  plaintext: string,
  passphrase: string,
): Promise<string> {
  if (passphrase.length === 0) {
    throw new Error('Passphrase vide — refus de chiffrer.');
  }
  const subtle = await getSubtle();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(subtle, passphrase, salt);
  const ct = new Uint8Array(
    await subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      new TextEncoder().encode(plaintext),
    ),
  );
  return [VERSION.toString(), b64urlEncode(salt), b64urlEncode(iv), b64urlEncode(ct)].join('.');
}

export async function decryptWithPassphrase(blob: string, passphrase: string): Promise<string> {
  if (passphrase.length === 0) {
    throw new Error('Passphrase vide — refus de déchiffrer.');
  }
  const parts = blob.split('.');
  if (parts.length !== 4) {
    throw new Error('Blob chiffré malformé (version.salt.iv.ciphertext).');
  }
  const version = Number.parseInt(parts[0], 10);
  if (!Number.isFinite(version) || version !== VERSION) {
    throw new Error(`Version ${parts[0]} non supportée (attendu ${VERSION}).`);
  }
  const salt = b64urlDecode(parts[1]);
  const iv = b64urlDecode(parts[2]);
  const ct = b64urlDecode(parts[3]);
  const subtle = await getSubtle();
  const key = await deriveKey(subtle, passphrase, salt);
  try {
    const pt = new Uint8Array(
      await subtle.decrypt(
        { name: 'AES-GCM', iv: iv as unknown as BufferSource },
        key,
        ct as unknown as BufferSource,
      ),
    );
    return new TextDecoder().decode(pt);
  } catch {
    throw new Error('Déchiffrement échoué — passphrase incorrecte ou blob altéré.');
  }
}

export function isEncryptedBlob(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!value.startsWith(`${VERSION}.`)) return false;
  const parts = value.split('.');
  return parts.length === 4 && parts.every((p) => p.length > 0);
}
