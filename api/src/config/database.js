import mongoose from 'mongoose';

// Indexes are created by the migrations, so a uniqueness rule can never be
// missing just because an automatic index build failed quietly.
mongoose.set('autoIndex', false);
mongoose.set('strictQuery', true);

export async function connectDB(uri) {
  await mongoose.connect(uri);
  return mongoose.connection;
}

export { mongoose };
