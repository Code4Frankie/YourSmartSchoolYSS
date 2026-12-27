import { AcademicYear, Class, Enrolment } from '../models/index.js';

export const id = '003-academic-years';

/** Lets one class name have several sections, such as JSS 2A and JSS 2B. */
export async function up() {
  await AcademicYear.createIndexes();
  await Enrolment.createIndexes();

  await Class.updateMany({ section: { $exists: false } }, { $set: { section: '' } });
  // The new rule goes in before the old one comes out.
  await Class.createIndexes();
  const indexes = await Class.collection.indexes();
  if (indexes.some((index) => index.name === 'schoolId_1_name_1')) {
    // Another server may be doing the same at this moment.
    await Class.collection.dropIndex('schoolId_1_name_1')
      .catch((err) => { if (err.codeName !== 'IndexNotFound') throw err; });
  }
}
