import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mongoose } from '../../src/config/database.js';
import { runMigrations } from '../../src/migrations/index.js';
import { Payment, School, Student } from '../../src/models/index.js';
import { seedDemo } from '../../src/services/demoService.js';
import { checkBackup, restoreBackup, saveBackup } from '../../src/utils/backup.js';
import { startTestApp } from '../helpers/testApp.js';

const PASSWORD = 'a-long-backup-password';
let t, folder, file;
beforeAll(async () => {
  t = await startTestApp();
  await t.createPlatformAdmin(); // signed in, so there is a session
  await seedDemo({ ...t.env, demoMode: true });
  folder = mkdtempSync(join(tmpdir(), 'yss-backup-'));
  file = join(folder, 'one.yssbackup');
});
afterAll(async () => { rmSync(folder, { recursive: true, force: true }); await t?.stop(); });

const everything = async (db) => {
  const all = {};
  for (const { name } of await db.listCollections({ type: 'collection' }).toArray()) {
    all[name] = (await db.collection(name).find({}).sort({ _id: 1 }).toArray()).map((r) => mongoose.mongo.BSON.EJSON.stringify(r, { relaxed: false }));
  }
  return all;
};

test('everything comes back exactly the same in a new database', async () => {
  const { sessions, ...before } = await everything(mongoose.connection.db);
  expect(sessions.length).toBeGreaterThan(0);
  const counts = await saveBackup(mongoose.connection, file, PASSWORD);
  expect(counts.students).toBe(await Student.countDocuments());
  expect(await checkBackup(file, PASSWORD)).toEqual(counts);

  const other = mongoose.connection.useDb('restored');
  await other.collection('migrations').insertOne({ _id: 'the API started first' });
  expect(await restoreBackup(other, file, PASSWORD)).toEqual(counts);
  const after = await everything(other.db);
  for (const [name, records] of Object.entries(before)) expect(after[name] ?? []).toEqual(records);
  expect(after.sessions).toBeUndefined();
  expect(await Payment.countDocuments()).toBeGreaterThan(0);

  await expect(restoreBackup(other, file, PASSWORD)).rejects.toThrow(/not empty/);
});

test('the file shows nothing without the password, and a changed file is refused', async () => {
  const bytes = readFileSync(file);
  const { name } = await School.findOne({ slug: 'demo-school' });
  expect(bytes.includes(name)).toBe(false);
  await expect(checkBackup(file, 'another-long-password')).rejects.toThrow(/wrong, or the file is damaged/);
  await expect(checkBackup(file, 'short')).rejects.toThrow(/BACKUP_PASSWORD/);
  const bad = join(folder, 'bad');
  const flipped = Buffer.from(bytes);
  flipped[Math.floor(bytes.length / 2)] ^= 1;
  for (const content of [flipped, bytes.subarray(0, bytes.length - 100), bytes.subarray(0, 52), Buffer.from('hello')]) {
    writeFileSync(bad, content);
    await expect(restoreBackup(mongoose.connection.useDb('never'), bad, PASSWORD)).rejects.toThrow(/damaged|not a YourSmartSchool/);
  }
  expect(await everything(mongoose.connection.useDb('never').db)).toEqual({});
});

test('saving fails cleanly when the file cannot be written', async () => {
  writeFileSync(join(folder, 'two.part'), 'half');
  await expect(saveBackup(mongoose.connection, join(folder, 'two'), PASSWORD)).rejects.toThrow(/did not finish/);
  await expect(saveBackup(mongoose.connection, join(folder, 'no', 'such'), PASSWORD)).rejects.toThrow();
  await runMigrations();
});
