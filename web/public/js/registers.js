import { call, OfflineError, signedInAs } from './api.js';
import { today } from './ui.js';
import * as store from './store.js';

/**
 * Taking a register, with or without a connection. A register is always
 * saved on the device first, then sent. It is removed from the device only
 * when the API confirms it.
 */
let sending = null;
const listeners = new Set();
export const onWaitingChange = (callback) => { listeners.add(callback); return () => listeners.delete(callback); };
const changed = () => listeners.forEach((callback) => callback());

/** Reads from the API and keeps a copy, or uses the copy when offline. */
async function readThrough(userId, name, path, query, { keep = true } = {}) {
  try {
    const value = await call('GET', path, { query, as: userId });
    // The person may have signed out while this was loading.
    if (keep && signedInAs() === userId) await store.saveList(userId, name, value);
    return { ...value, fromDevice: false };
  } catch (err) {
    if (!(err instanceof OfflineError)) throw err;
    const kept = await store.readList(userId, name);
    if (!kept) throw err;
    return { ...kept, fromDevice: true };
  }
}

export const loadClasses = (userId) => readThrough(userId, 'classes', '/school/classes');

/** The class list last kept on this device, or an empty one. */
export const keptStudents = async (userId, classId) => (
  (await store.readList(userId, `students|${classId}`))?.students ?? []
);

/** The class list, what the API has saved for the day, and what is waiting here. */
export async function loadRegister(userId, classId, date) {
  const list = await readThrough(userId, `students|${classId}`, `/school/classes/${classId}/students`, { date }, { keep: date === today() });
  let saved = { records: [], version: null };
  let savedIsKnown = true;
  try {
    saved = await call('GET', '/school/attendance', { query: { classId, date }, as: userId });
  } catch (err) {
    if (!(err instanceof OfflineError)) throw err;
    savedIsKnown = false;
  }
  return { ...list, saved, savedIsKnown, waiting: await store.readWaiting(userId, classId, date) };
}

/** Saves on the device, tries to send, and answers sent, waiting or a problem. */
export async function saveRegister(entry) {
  await store.saveWaiting({ ...entry, savedAt: new Date().toISOString(), problem: null });
  changed();
  await sendWaiting(entry.userId);
  const left = await store.readWaiting(entry.userId, entry.classId, entry.date);
  if (!left) return { state: 'sent' };
  return left.problem ? { state: 'problem', problem: left.problem } : { state: 'waiting' };
}

export async function discardRegister(userId, classId, date) {
  await store.removeWaiting(userId, classId, date);
  changed();
}

async function sendAll(userId) {
  for (const { classId: id, date: day } of await store.listWaiting(userId)) {
    // Read again, because it may have been changed or thrown away by now.
    const entry = await store.readWaiting(userId, id, day);
    if (!entry || entry.problem) continue;
    const { classId, date, records, lastSeen } = entry;
    try {
      await call('POST', '/school/attendance', { as: userId, body: { classId, date, records, ...(lastSeen !== undefined && { lastSeen }) } });
    } catch (err) {
      // No connection, signed out, too many requests or a server fault: keep
      // it and try later. Anything else needs the person to look at it.
      if (err instanceof OfflineError || [401, 403, 429].includes(err.status) || err.status >= 500) return;
      await putIfUnchanged(entry, { ...entry, problem: { code: err.errorCode, message: err.message } });
      continue;
    }
    await putIfUnchanged(entry, null);
  }
}

/** Leaves the entry alone if the person saved it again while it was being sent. */
async function putIfUnchanged(entry, next) {
  const now = await store.readWaiting(entry.userId, entry.classId, entry.date);
  if (now?.savedAt !== entry.savedAt) return;
  if (next) await store.saveWaiting(next);
  else await store.removeWaiting(entry.userId, entry.classId, entry.date);
}

/** Sends everything waiting, once at a time, in one tab at a time. */
export async function sendWaiting(userId) {
  while (sending) await sending;
  sending = (navigator.locks ? navigator.locks.request('yss-send', () => sendAll(userId)) : sendAll(userId))
    .finally(() => { sending = null; changed(); });
  return sending;
}
