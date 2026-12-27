/**
 * What this device keeps so attendance works without a connection.
 *
 *  - lists: class lists with student names. Removed at sign-out, and when
 *    the session runs out.
 *  - waiting: registers not yet sent. They hold ids, marks and notes, never
 *    names, and stay until they are sent or thrown away.
 */
let opening = null;

function open() {
  opening ??= new Promise((done, fail) => {
    const request = indexedDB.open('yss', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('lists');
      request.result.createObjectStore('waiting');
    };
    request.onsuccess = () => done(request.result);
    request.onerror = () => { opening = null; fail(request.error); };
  });
  return opening;
}

async function run(name, mode, work) {
  const db = await open();
  return new Promise((done, fail) => {
    const transaction = db.transaction(name, mode);
    const request = work(transaction.objectStore(name));
    transaction.oncomplete = () => done(request?.result);
    transaction.onabort = () => fail(transaction.error);
    transaction.onerror = () => fail(transaction.error);
  });
}

export const saveList = (userId, name, value) => run('lists', 'readwrite', (s) => s.put(value, `${userId}|${name}`));
export const readList = (userId, name) => run('lists', 'readonly', (s) => s.get(`${userId}|${name}`));
export const clearLists = () => run('lists', 'readwrite', (s) => s.clear());

const waitingKey = (userId, classId, date) => `${userId}|${classId}|${date}`;
const own = (userId) => IDBKeyRange.bound(`${userId}|`, `${userId}|\uffff`);

export const saveWaiting = (entry) => (
  run('waiting', 'readwrite', (s) => s.put(entry, waitingKey(entry.userId, entry.classId, entry.date)))
);
export const readWaiting = (userId, classId, date) => (
  run('waiting', 'readonly', (s) => s.get(waitingKey(userId, classId, date)))
);
export const listWaiting = (userId) => run('waiting', 'readonly', (s) => s.getAll(own(userId)));
export const removeWaiting = (userId, classId, date) => (
  run('waiting', 'readwrite', (s) => s.delete(waitingKey(userId, classId, date)))
);
export const clearWaiting = (userId) => run('waiting', 'readwrite', (s) => s.delete(own(userId)));
