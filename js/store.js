// Holds the decrypted state in memory while unlocked and persists it encrypted.
import * as db from './db.js';
import { seal, open, newSalt, deriveKey, openWithPassword, isEnvelope, KDF_ITERATIONS } from './crypto.js';
import { migrate } from './model.js';

const VAULT = 'vault';
const VAULT_PREV = 'vault_prev'; // copy taken at every unlock, a safety net
const SESSION = 'session'; // non-extractable CryptoKey + expiry, so the password isn't asked every time
export const SESSION_DAYS = 30;

let state = null;
let session = null; // { key, salt, iterations }
let saveTimer = null;
let saving = Promise.resolve();
const listeners = new Set();

export const getState = () => state;
export const isUnlocked = () => !!state;
export const onChange = (fn) => listeners.add(fn);

export async function hasVault() {
  return !!(await db.get(VAULT));
}

async function persistNow() {
  if (!state || !session) return;
  const env = await seal(session.key, session.salt, session.iterations, state);
  await db.put(VAULT, env);
  return env;
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saving = persistNow().catch(reportSaveError); }, 250);
}
function reportSaveError(e) {
  console.error(e);
  alertSaveFailure?.(e);
}
let alertSaveFailure = null;
export const onSaveError = (fn) => { alertSaveFailure = fn; };

export async function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    saving = persistNow();
  }
  await saving;
}

export function update(fn) {
  fn(state);
  scheduleSave();
  listeners.forEach((l) => l(state));
}

async function rememberSession() {
  // CryptoKey objects can be stored in IndexedDB; being non-extractable, the raw key never leaves the browser.
  await db.put(SESSION, { ...session, expiresAt: Date.now() + SESSION_DAYS * 86_400_000 });
}

// Opens the vault with a remembered session. Returns false if there is none or it expired.
export async function resumeSession() {
  const sess = await db.get(SESSION);
  if (!sess || !sess.key || sess.expiresAt < Date.now()) { await db.del(SESSION); return false; }
  const env = await db.get(VAULT);
  if (!env) return false;
  try {
    const data = await open(sess.key, env);
    session = { key: sess.key, salt: sess.salt, iterations: sess.iterations };
    state = migrate(data);
    await requestPersistence();
    return true;
  } catch {
    await db.del(SESSION);
    return false;
  }
}

export async function logout() {
  await flush().catch(() => {});
  await db.del(SESSION);
  state = null;
  session = null;
}

async function requestPersistence() {
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch { /* optional */ }
}

export async function createVault(password, initialState) {
  const salt = newSalt();
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  session = { key, salt, iterations: KDF_ITERATIONS };
  state = migrate(initialState);
  await persistNow();
  await rememberSession();
  await requestPersistence();
}

export async function unlock(password) {
  const env = await db.get(VAULT);
  const { key, salt, iterations, data } = await openWithPassword(env, password);
  session = { key, salt, iterations };
  state = migrate(data);
  await db.put(VAULT_PREV, env);
  await rememberSession();
  await requestPersistence();
}

// ---------- backups ----------

export async function backupEnvelope() {
  await flush();
  state.settings.lastBackupAt = new Date().toISOString();
  return persistNow();
}

function parseBackup(text) {
  let env;
  try { env = JSON.parse(text); } catch { throw new Error('Datoteka nije sigurnosna kopija ove aplikacije.'); }
  if (!isEnvelope(env)) throw new Error('Datoteka nije sigurnosna kopija ove aplikacije.');
  return env;
}

// First run on a new computer: the backup becomes the vault (same password as the backup).
export async function restoreFromBackup(text, password) {
  const env = parseBackup(text);
  const { key, salt, iterations, data } = await openWithPassword(env, password);
  session = { key, salt, iterations };
  state = migrate(data);
  await db.put(VAULT, env);
  await persistNow();
  await rememberSession();
  await requestPersistence();
}

// While unlocked: replace all data with the backup's data, keep the current password.
export async function replaceWithBackup(text, password) {
  const env = parseBackup(text);
  const { data } = await openWithPassword(env, password);
  await flush();
  const current = await db.get(VAULT);
  await db.put(VAULT_PREV, current);
  state = migrate(data);
  await persistNow();
  listeners.forEach((l) => l(state));
}

export async function wipeEverything() {
  state = null;
  session = null;
  await db.del(VAULT);
  await db.del(VAULT_PREV);
  await db.del(SESSION);
}
