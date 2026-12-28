import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, rename, rm, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { mongoose } from '../config/database.js';

/**
 * A backup is one file: every record as a line of text, packed small, and
 * locked with a password (AES-256-GCM). A file that was changed or cut short
 * cannot be opened. Layout: "YSSBACK1", 16 bytes salt, 12 bytes iv, the
 * records, 16 bytes proof.
 */
const { EJSON } = mongoose.mongo.BSON;
const MARK = Buffer.from('YSSBACK1');
const HEAD = MARK.length + 16 + 12;
const PROOF = 16;
const BATCH = 1000;
// Bringing these back could sign in again someone who had signed out.
const LEFT_OUT = ['sessions', 'passwordresets'];

const keyFrom = (password, salt) => {
  if ((password ?? '').length < 14) throw new Error('Set BACKUP_PASSWORD to 14 characters or more. Without it the file can never be opened.');
  return scryptSync(password, salt, 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 });
};

// Requests to join remove themselves when their time is up, even during a restore.
const REQUESTS = 'schoolrequests';

const collectionsOf = async (db) => (await db.listCollections({ type: 'collection' }).toArray())
  .map((c) => c.name).filter((name) => !name.startsWith('system.') && !LEFT_OUT.includes(name)).sort();

/** Saves everything as it was at one moment, even while people are working. */
export async function saveBackup(connection, file, password) {
  const [salt, iv] = [randomBytes(16), randomBytes(12)];
  const cipher = createCipheriv('aes-256-gcm', keyFrom(password, salt), iv);
  const counts = {};
  const session = connection.getClient().startSession({ snapshot: true });
  async function* lines() {
    for (const name of await collectionsOf(connection.db)) {
      counts[name] = 0;
      yield `${JSON.stringify({ collection: name })}\n`;
      for await (const record of connection.db.collection(name).find(name === REQUESTS ? { expiresAt: { $gt: new Date() } } : {}, { session }).sort({ _id: 1 })) {
        counts[name] += 1;
        yield `${EJSON.stringify(record, { relaxed: false })}\n`;
      }
    }
    yield `${JSON.stringify({ end: counts })}\n`;
  }
  const partly = `${file}.part`;
  try {
    const out = createWriteStream(partly, { flags: 'wx', mode: 0o600 });
    out.write(Buffer.concat([MARK, salt, iv]));
    await pipeline(Readable.from(lines()), createGzip(), cipher, out);
    const end = await open(partly, 'a');
    await end.write(cipher.getAuthTag());
    await end.close();
    await rename(partly, file);
  } catch (err) {
    if (err.code === 'EEXIST') throw new Error(`An earlier save did not finish. Delete ${partly} and try again.`, { cause: err });
    await rm(partly, { force: true });
    throw err;
  } finally {
    await session.endSession();
  }
  return counts;
}

async function* recordsIn(file, password) {
  const size = (await stat(file)).size;
  const handle = await open(file);
  const head = Buffer.alloc(HEAD);
  const proof = Buffer.alloc(PROOF);
  await handle.read(head, 0, HEAD, 0);
  await handle.read(proof, 0, PROOF, Math.max(0, size - PROOF));
  await handle.close();
  if (size <= HEAD + PROOF || !head.subarray(0, MARK.length).equals(MARK)) throw new Error('This is not a YourSmartSchool backup file.');
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(password, head.subarray(8, 24)), head.subarray(24)).setAuthTag(proof);
  const unpacked = createGunzip();
  const done = pipeline(createReadStream(file, { start: HEAD, end: size - PROOF - 1 }), decipher, unpacked);
  done.catch(() => {}); // it is thrown again below
  try {
    for await (const line of createInterface({ input: unpacked, crlfDelay: Infinity })) yield line;
    await done;
  } catch {
    throw new Error('The password is wrong, or the file is damaged.');
  }
}

/** Reads the whole file without changing anything. Answers what is in it. */
export async function checkBackup(file, password) {
  let counts = null;
  for await (const line of recordsIn(file, password)) {
    if (line.startsWith('{"end":')) counts = JSON.parse(line).end;
  }
  if (!counts) throw new Error('This backup is not complete.');
  return counts;
}

/**
 * Puts a backup into an empty database. It never writes over anything, and
 * it checks the whole file before it writes the first record.
 */
export async function restoreBackup(connection, file, password) {
  const expected = await checkBackup(file, password);
  // The API writes its own list of migrations when it starts, even with no data yet.
  for (const name of (await collectionsOf(connection.db)).filter((n) => n !== 'migrations')) {
    if (await connection.db.collection(name).findOne({})) throw new Error('This database is not empty. Restore into a new one.');
  }
  await connection.db.collection('migrations').deleteMany({});
  const counts = {};
  let name = null;
  let batch = [];
  const flush = async () => {
    if (batch.length > 0) await connection.db.collection(name).insertMany(batch, { ordered: true });
    batch = [];
  };
  for await (const line of recordsIn(file, password)) {
    if (line.startsWith('{"end":')) break;
    if (line.startsWith('{"collection":')) {
      await flush();
      name = JSON.parse(line).collection;
      counts[name] = 0;
    } else {
      batch.push(EJSON.parse(line, { relaxed: false }));
      counts[name] += 1;
      if (batch.length === BATCH) await flush();
    }
  }
  await flush();
  for (const [collection, count] of Object.entries(expected)) {
    const found = await connection.db.collection(collection).countDocuments();
    if (found !== count && !(collection === REQUESTS && found < count)) throw new Error(`Some records of ${collection} are missing. Do not use this database.`);
  }
  return counts;
}
