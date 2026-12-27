/**
 * Backups of the database named in MONGODB_URI, locked with BACKUP_PASSWORD.
 *   npm run backup -- save FILE      saves everything to a new file
 *   npm run backup -- check FILE     opens the file and counts what is in it
 *   npm run backup -- restore FILE   puts it into an EMPTY database
 */
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { connectDB, mongoose } from '../src/config/database.js';
import { runMigrations } from '../src/migrations/index.js';
import { checkBackup, restoreBackup, saveBackup } from '../src/utils/backup.js';

const [task, file] = process.argv.slice(2);
const started = Date.now();
const show = (counts) => Object.entries(counts).map(([name, n]) => `  ${name}: ${n}`).join('\n');
const { MONGODB_URI, BACKUP_PASSWORD } = process.env;

try {
  if (!['save', 'check', 'restore'].includes(task) || !file) throw new Error('Use: npm run backup -- save FILE, or check FILE, or restore FILE');
  if (task === 'save' && existsSync(file)) throw new Error('That file already exists. Choose a new name.');
  if (task !== 'check') {
    if (!MONGODB_URI) throw new Error('MONGODB_URI is missing.');
    await connectDB(MONGODB_URI);
  }
  const work = {
    save: async () => {
      await saveBackup(mongoose.connection, file, BACKUP_PASSWORD);
      return checkBackup(file, BACKUP_PASSWORD);
    },
    check: () => checkBackup(file, BACKUP_PASSWORD),
    restore: async () => {
      const counts = await restoreBackup(mongoose.connection, file, BACKUP_PASSWORD);
      await runMigrations(); // the indexes, and anything newer than the backup
      return counts;
    },
  }[task];
  console.log(`${show(await work())}\nDone in ${((Date.now() - started) / 1000).toFixed(1)} seconds.`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
