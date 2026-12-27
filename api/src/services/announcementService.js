import { AcademicYear, Announcement, Class, ParentLink, Student } from '../models/index.js';
import { badRequest, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';

const currentYearId = async (schoolId, session = null) => (
  (await AcademicYear.findOne({ schoolId, status: 'current' }).select('_id').session(session).lean())?._id ?? null
);

/** Which announcements this person may read. */
async function scopeFor(schoolId, user) {
  if (user.role === 'school_admin') return { schoolId };
  const open = { schoolId, takenDownAt: null };
  if (user.role === 'teacher') return { ...open, audience: { $in: ['everyone', 'teachers'] } };

  const ids = await ParentLink.distinct('studentId', { schoolId, parentId: user.userId });
  const children = await Student.find({ schoolId, _id: { $in: ids }, status: { $ne: 'archived' } }).select('classId status').lean();
  // Someone with no child here any more gets no more of the school's news.
  if (children.length === 0) return { ...open, _id: { $in: [] } };
  const classIds = children.filter((c) => c.classId && ['active', 'suspended'].includes(c.status)).map((c) => c.classId);
  // A class holds other children each year, so its old notices are not for
  // the parents of the children in it now.
  const forClass = { classId: { $in: classIds }, yearId: await currentYearId(schoolId) };
  return { ...open, audience: { $in: ['everyone', 'parents'] }, $or: [{ classId: null }, forClass] };
}

export async function listAnnouncements(schoolId, user, { page, limit }) {
  const query = await scopeFor(schoolId, user);
  const [items, total] = await Promise.all([
    Announcement.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Announcement.countDocuments(query),
  ]);
  const classes = await Class.find({ schoolId, _id: { $in: items.map((a) => a.classId).filter(Boolean) } });
  const classOf = new Map(classes.map((c) => [c.id, c.label]));
  return {
    announcements: items.map((a) => ({
      id: String(a._id),
      title: a.title,
      text: a.text,
      audience: a.audience,
      class: classOf.get(String(a.classId)) ?? null,
      at: a.createdAt,
      takenDown: Boolean(a.takenDownAt),
    })),
    total,
    page,
    limit,
  };
}

export async function postAnnouncement(context, schoolId, user, { title, text, audience, classId = null }) {
  return withAudit(context, async (session, audit) => {
    if (classId && audience !== 'parents') throw badRequest('Only parents can be chosen by class.');
    if (classId && !(await Class.exists({ _id: classId, schoolId }).session(session))) {
      throw badRequest('That class was not found in your school.');
    }
    const [item] = await Announcement.create([{
      schoolId, title, text, audience, classId, yearId: await currentYearId(schoolId, session), postedBy: user.userId, isTest: context.isTest,
    }], { session });
    await audit({ action: 'announcement.posted', entity: 'Announcement', entityId: item._id });
    return { id: item.id };
  });
}

/** Nobody but school admins sees it any more. Doing it twice is fine. */
export async function takeDown(context, schoolId, announcementId) {
  return withAudit(context, async (session, audit) => {
    const where = { _id: announcementId, schoolId };
    if (!(await Announcement.exists(where).session(session))) throw notFound('We could not find that announcement.');
    const { modifiedCount } = await Announcement.updateOne(
      { ...where, takenDownAt: null }, { $set: { takenDownAt: new Date() } }, { session },
    );
    if (modifiedCount) await audit({ action: 'announcement.taken_down', entity: 'Announcement', entityId: announcementId });
  });
}
