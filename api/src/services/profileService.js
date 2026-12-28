import { randomUUID } from 'node:crypto';
import { School, SchoolLogo } from '../models/index.js';
import { cleanPng } from '../utils/png.js';
import { withAudit } from './auditService.js';

const PARTS = ['address', 'phone', 'motto'];

export async function readProfile({ schoolId }) {
  const [school, logo] = await Promise.all([
    School.findById(schoolId).select('profile').lean(), SchoolLogo.findOne({ schoolId }).lean(),
  ]);
  return {
    version: school.profile?.version ?? null,
    ...Object.fromEntries(PARTS.map((part) => [part, school.profile?.[part] ?? ''])),
    logo: logo ? Buffer.from(logo.png.buffer).toString('base64') : null,
  };
}

/** Every change gets a new version, which tells each device to fetch it again. */
const touch = (schoolId, session, change = {}) => School.updateOne(
  { _id: schoolId }, { $set: { ...change, 'profile.version': randomUUID() } }, { session },
);

export async function saveProfile(context, { schoolId }, values) {
  await withAudit(context, async (session, audit) => {
    const school = await School.findById(schoolId).select('profile').session(session).lean();
    const changed = PARTS.filter((part) => values[part] !== (school.profile?.[part] ?? ''));
    if (changed.length === 0) return;
    await touch(schoolId, session, Object.fromEntries(changed.map((part) => [`profile.${part}`, values[part]])));
    await audit({ action: 'school.details_changed', entity: 'School', entityId: schoolId, changedFields: changed });
  });
  return readProfile({ schoolId });
}

export async function saveLogo(context, { schoolId, isTest }, file) {
  const png = cleanPng(file);
  await withAudit(context, async (session, audit) => {
    await SchoolLogo.updateOne({ schoolId }, { $set: { png, ...(isTest && { isTest: true }) } }, { upsert: true, session });
    await touch(schoolId, session);
    await audit({ action: 'school.logo_changed', entity: 'School', entityId: schoolId });
  });
  return readProfile({ schoolId });
}

export async function removeLogo(context, { schoolId }) {
  await withAudit(context, async (session, audit) => {
    const { deletedCount } = await SchoolLogo.deleteOne({ schoolId }, { session });
    if (!deletedCount) return;
    await touch(schoolId, session);
    await audit({ action: 'school.logo_removed', entity: 'School', entityId: schoolId });
  });
  return readProfile({ schoolId });
}
