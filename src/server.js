require('dotenv').config();
const app = require('./app');
const { connectDB } = require('./models');

const PORT = process.env.PORT || 4000;

async function start() {
  await connectDB();
  console.log('Connected to MongoDB');
  app.listen(PORT, () => console.log(`YSS API listening on port ${PORT}`));
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
