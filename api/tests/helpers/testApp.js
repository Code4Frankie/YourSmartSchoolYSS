import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { connectDB, mongoose } from '../../src/config/database.js';
import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/config/logger.js';
import { runMigrations } from '../../src/migrations/index.js';
import { User } from '../../src/models/index.js';
import { backgroundDone } from '../../src/services/emailService.js';
import { hashPassword } from '../../src/utils/passwords.js';

export const PASS = 'Correct-Horse-Battery-9';
const API = '/api/v1';

/** Starts a real, temporary MongoDB and the app, and captures every log line. */
export async function startTestApp(settings = {}) {
  const replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const logs = [];
  const env = loadEnv({
    NODE_ENV: 'test',
    MONGODB_URI: replset.getUri('yss-test'),
    JWT_SECRET: 'unit-tests-only-0123456789abcdef0123456789',
    CORS_ORIGINS: 'https://app.example.test',
    ...settings,
  });
  await connectDB(env.mongoUri);
  await runMigrations();
  const logger = createLogger('info', { write: (line) => logs.push(line) });
  const app = createApp({ env, logger });

  const call = (method, path, { token, slug, body, query } = {}) => {
    const req = request(app)[method.toLowerCase()](API + path);
    if (token) req.set('Authorization', `Bearer ${token}`);
    if (slug) req.set('X-School-Slug', slug);
    if (query) req.query(query);
    return body === undefined ? req : req.send(body);
  };

  const login = async (email, schoolSlug, password = PASS) => {
    const res = await call('POST', '/auth/login', { body: { email, password, schoolSlug } });
    return res.body.token;
  };

  async function createPlatformAdmin(email = 'platform@yss.test', role = 'platform_admin') {
    await User.create({ schoolId: null, email, role, passwordHash: await hashPassword(PASS) });
    return login(email);
  }

  // Accounts made by someone else must change their password first. Tests
  // about other things skip that step.
  const settle = (email) => User.updateMany({ email }, { mustChangePassword: false });

  /** Creates a school through the API and signs its admin in. */
  async function createSchool(platformToken, name, slug) {
    const res = await call('POST', '/platform/schools', {
      token: platformToken, body: { name, slug, adminEmail: `admin@${slug}.test`, adminPassword: PASS },
    });
    if (res.status !== 201) throw new Error(`createSchool answered ${res.status}`);
    await settle(`admin@${slug}.test`);
    const token = await login(`admin@${slug}.test`, slug);
    return { school: res.body.school, admin: res.body.admin, as: { token, slug } };
  }

  async function createTeacher(as, n) {
    const email = `t${n}@${as.slug}.test`;
    const res = await call('POST', '/school/users/teachers', { ...as, body: { name: `Teacher ${n}`, email, password: PASS } });
    await settle(email);
    return { id: res.body.teacher.id, email, as: { token: await login(email, as.slug), slug: as.slug } };
  }

  /** A parent account linked to a student, signed in. */
  async function createParent(as, n, student) {
    const email = `p${n}@${as.slug}.test`;
    const res = await call('POST', `/school/students/${student.id}/parents`, { ...as, body: { name: `Parent ${n}`, email } });
    await User.updateOne({ _id: res.body.parent.id }, { mustChangePassword: false, passwordHash: await hashPassword(PASS) });
    return { id: res.body.parent.id, email, as: { token: await login(email, as.slug), slug: as.slug } };
  }

  const createClass = async (as, name, level = 'primary') => (
    (await call('POST', '/school/classes', { ...as, body: { name, level } })).body.class
  );
  const createStudent = async (as, body) => (
    (await call('POST', '/school/students', { ...as, body: { firstName: 'Amina', lastName: 'Musa', ...body } })).body.student
  );

  return {
    app, env, logs, call, login, createPlatformAdmin, createSchool, createTeacher, createParent, createClass, createStudent,
    async stop() {
      await backgroundDone();
      await mongoose.disconnect();
      await replset.stop();
    },
  };
}
