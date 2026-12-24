// Everything is encrypted in the browser with a key derived from the password.
// PBKDF2-SHA256 (600k iterations) -> AES-GCM 256. Nothing leaves the computer.

const enc = new TextEncoder();
const dec = new TextDecoder();
export const KDF_ITERATIONS = 600_000;

export function b64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}
export function unb64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function newSalt() {
  return crypto.getRandomValues(new Uint8Array(16));
}

export async function deriveKey(password, salt, iterations = KDF_ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Envelope format (also the backup file format).
export async function seal(key, salt, iterations, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(data)));
  return {
    app: 'ordinacija-racuni',
    format: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) },
    cipher: 'AES-GCM',
    iv: b64(iv),
    data: b64(new Uint8Array(ct)),
    savedAt: new Date().toISOString(),
  };
}

export async function open(key, envelope) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(envelope.iv) }, key, unb64(envelope.data));
  return JSON.parse(dec.decode(pt));
}

export function isEnvelope(x) {
  return x && x.app === 'ordinacija-racuni' && x.kdf && x.iv && x.data;
}

// Derive the key for an envelope and decrypt it. Throws WrongPassword on failure.
export class WrongPassword extends Error {}
export async function openWithPassword(envelope, password) {
  const salt = unb64(envelope.kdf.salt);
  const key = await deriveKey(password, salt, envelope.kdf.iterations);
  try {
    const data = await open(key, envelope);
    return { key, salt, iterations: envelope.kdf.iterations, data };
  } catch {
    throw new WrongPassword('Kriva lozinka');
  }
}
