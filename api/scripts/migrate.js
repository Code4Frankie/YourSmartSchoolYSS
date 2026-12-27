/** Applies any new migrations. The server also does this each time it starts. */
import 'dotenv/config';
import { connectDB, mongoose } from '../src/config/database.js';
import { runMigrations } from '../src/migrations/index.js';

if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing.');
await connectDB(process.env.MONGODB_URI);
const applied = await runMigrations();
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Nothing to apply.');
await mongoose.disconnect();
