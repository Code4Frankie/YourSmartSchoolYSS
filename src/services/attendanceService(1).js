const { Attendance, Class, Student } = require('../models');

/**
 * Loads a class and decides whether this user may work with it.
 * - class not in this school  -> not_found (same answer as "doesn't exist")
 * - teacher who isn't THE class teacher -> forbidden
 * - school_admin -> always allowed within their own school
 */
async function loadAuthorizedClass(schoolId, user, classId) {
  const cls = await Class.findOne({ _id: classId, schoolId });
  if (!cls) return { code: 'not_found', error: 'Class not found.' };

  if (user.role === 'teacher' && String(cls.classTeacherId) !== String(user.userId)) {
    return { code: 'forbidden', error: 'You are not the class teacher for this class.' };
  }
  return { cls };
}

async function recordAttendance(schoolId, user, classId, date, records) {
  const auth = await loadAuthorizedClass(schoolId, user, classId);
  if (auth.error) return auth;

  // Every student must belong to this school AND this class.
  const ids = [...new Set(records.map((r) => r.studentId))];
  const found = await Student.countDocuments({ _id: { $in: ids }, schoolId, classId });
  if (found !== ids.length) {
    return { code: 'invalid', error: 'One or more students are not in this class.' };
  }

  const ops = records.map((r) => {
    const set = { classId, status: r.status, recordedBy: user.userId };
    if (r.note !== undefined) set.note = r.note;
    return {
      updateOne: {
        // The filter's equality fields (school, student, date) are what an
        // upsert inserts, so re-recording the same day updates in place.
        filter: { schoolId, studentId: r.studentId, date },
        update: { $set: set },
        upsert: true,
      },
    };
  });

  await Attendance.bulkWrite(ops);
  return { recorded: records.length };
}

async function getClassAttendance(schoolId, user, classId, date) {
  const auth = await loadAuthorizedClass(schoolId, user, classId);
  if (auth.error) return auth;

  const records = await Attendance.find({ schoolId, classId, date }).sort({ studentId: 1 });
  return { records };
}

module.exports = { recordAttendance, getClassAttendance };
