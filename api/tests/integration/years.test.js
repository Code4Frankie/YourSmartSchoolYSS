import { AcademicYear, AuditEntry, Class, Enrolment, Student } from '../../src/models/index.js';
import { up } from '../../src/migrations/003-academic-years.js';
import { schoolToday } from '../../src/utils/dates.js';
import { startTestApp } from '../helpers/testApp.js';

// Built around today, so the tests give the same result on any date.
const Y = Number(schoolToday().slice(0, 4));
const OLD = {
  name: `${Y - 2}/${Y - 1}`,
  terms: [
    { startsOn: `${Y - 2}-09-10`, endsOn: `${Y - 2}-12-15` },
    { startsOn: `${Y - 1}-01-08`, endsOn: `${Y - 1}-03-30` },
    { startsOn: `${Y - 1}-04-20`, endsOn: `${Y - 1}-07-20` },
  ],
};
const NOW = {
  name: `${Y - 1}/${Y}`,
  terms: [
    { startsOn: `${Y - 1}-09-10`, endsOn: `${Y - 1}-12-15` },
    { startsOn: `${Y}-01-01`, endsOn: `${Y}-12-30` },
    { startsOn: `${Y}-12-31`, endsOn: `${Y}-12-31` },
  ],
};
const PAST_DAY = `${Y - 1}-05-05`;
const BREAK_DAY = `${Y - 1}-12-25`;

let t, platform, lafia, jos, teacher;
beforeAll(async () => {
  t = await startTestApp();
  platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
  teacher = await t.createTeacher(lafia.as, 1);
});
afterAll(() => t?.stop());

const create = (as, body) => t.call('POST', '/school/years', { ...as, body });
const start = (as, id, body = {}) => t.call('POST', `/school/years/${id}/start`, { ...as, body });
const record = (as, classId, studentId, date) => t.call('POST', '/school/attendance', {
  ...as, body: { classId, date, records: [{ studentId, status: 'present', note: 'Early' }] },
});

describe('Planning a year', () => {
  let years;
  beforeAll(async () => { years = await t.createSchool(platform, 'Planning School', 'planning'); });

  test('needs a real name, three terms in order, and dates in those two years', async () => {
    const bad = [
      { ...NOW, name: '2026' },
      { ...NOW, name: `${Y}/${Y + 2}` },
      { ...NOW, terms: NOW.terms.slice(0, 2) },
      { ...NOW, terms: [NOW.terms[1], NOW.terms[0], NOW.terms[2]] },
      { ...NOW, terms: [{ startsOn: `${Y - 1}-12-15`, endsOn: `${Y - 1}-09-10` }, NOW.terms[1], NOW.terms[2]] },
      { ...NOW, terms: [NOW.terms[0], { ...NOW.terms[1], startsOn: NOW.terms[0].endsOn }, NOW.terms[2]] },
      { ...NOW, terms: [NOW.terms[0], NOW.terms[1], { startsOn: `${Y}-02-31`, endsOn: `${Y}-12-31` }] },
      { ...NOW, name: `${Y}/${Y + 1}` },
      { ...NOW, status: 'current' },
    ];
    for (const body of bad) expect((await create(years.as, body)).status).toBe(400);
    expect(await AcademicYear.countDocuments()).toBe(0);
  });

  test('refuses the same year twice, and overlapping years', async () => {
    expect((await create(years.as, NOW)).status).toBe(201);
    expect([400, 409]).toContain((await create(years.as, NOW)).status);
    const late = { ...OLD, terms: [OLD.terms[0], OLD.terms[1], { startsOn: `${Y - 1}-04-20`, endsOn: `${Y - 1}-10-01` }] };
    expect((await create(years.as, late)).body.message).toMatch(/overlap/);
    expect((await create(jos.as, NOW)).status).toBe(201); // another school is separate
  });

  test("another school's year cannot be seen, changed or started", async () => {
    const [mine] = (await t.call('GET', '/school/years', years.as)).body.years;
    for (const res of [
      await t.call('PATCH', `/school/years/${mine.id}`, { ...lafia.as, body: { terms: NOW.terms } }),
      await start(lafia.as, mine.id),
    ]) {
      expect(res.status).toBe(404);
    }
    expect((await t.call('GET', '/school/years', lafia.as)).body.years).toEqual([]);
  });

  test('only one year can be current, even if two start at once', async () => {
    const other = await create(years.as, OLD);
    const [first] = (await t.call('GET', '/school/years', years.as)).body.years;
    const answers = await Promise.all([start(years.as, first.id), start(years.as, other.body.year.id)]);
    // The older year may start first and then make way, or be refused as too
    // old. Either way the newer one starts, and is the only current one.
    expect(answers[0].status).toBe(200);
    expect([200, 400]).toContain(answers[1].status);
    const current = await AcademicYear.find({ schoolId: years.school.id, status: 'current' });
    expect(current.map((y) => y.id)).toEqual([first.id]);
  });
});

describe('Sections', () => {
  test('one class can have several, each with a clear name', async () => {
    const add = (body) => t.call('POST', '/school/classes', { ...jos.as, body: { name: 'JSS 2', level: 'jss', ...body } });
    const a = await add({ section: 'A' });
    expect(a.body.class.label).toBe('JSS 2A');
    expect((await add({ section: 'Gold' })).body.class.label).toBe('JSS 2 Gold');
    expect((await add({})).body.class.label).toBe('JSS 2');
    expect((await add({ section: 'A' })).status).toBe(409);

    const rename = (as, body) => t.call('PATCH', `/school/classes/${a.body.class.id}`, { ...as, body });
    expect((await rename(jos.as, { section: 'B' })).body.class.label).toBe('JSS 2B');
    expect((await rename(jos.as, { section: 'Gold' })).status).toBe(409);
    expect((await rename(jos.as, { classTeacherId: null })).status).toBe(400);
    expect((await rename(lafia.as, { section: 'C' })).status).toBe(404);
  });

  test('the migration keeps old classes and replaces the old rule', async () => {
    const raw = Class.collection;
    await raw.createIndex({ schoolId: 1, name: 1 }, { unique: true, partialFilterExpression: { name: 'none' }, name: 'schoolId_1_name_1' });
    const { insertedId } = await raw.insertOne({ schoolId: null, name: 'Old class', level: 'primary' });
    await Promise.all([up(), up()]); // two servers starting together
    await up();
    expect((await raw.findOne({ _id: insertedId })).section).toBe('');
    expect((await raw.indexes()).map((i) => i.name)).not.toContain('schoolId_1_name_1');
    await raw.deleteOne({ _id: insertedId });
  });
});

describe('Moving into a new year', () => {
  let p5, p6, jss1, ada, bola, chidi, dayo, old, now;
  const classOf = async (s) => (await t.call('GET', `/school/students/${s.id}`, lafia.as)).body;

  beforeAll(async () => {
    p5 = await t.createClass(lafia.as, 'Primary 5');
    p6 = await t.createClass(lafia.as, 'Primary 6');
    jss1 = await t.createClass(lafia.as, 'JSS 1', 'jss');
    await t.call('PATCH', `/school/classes/${p6.id}/teacher`, { ...lafia.as, body: { teacherId: teacher.id } });
    ada = await t.createStudent(lafia.as, { admissionNo: '1', firstName: 'Ada', classId: p5.id });
    bola = await t.createStudent(lafia.as, { admissionNo: '2', firstName: 'Bola', classId: p5.id });
    chidi = await t.createStudent(lafia.as, { admissionNo: '3', firstName: 'Chidi', classId: p6.id });
    old = (await create(lafia.as, OLD)).body.year;
    now = (await create(lafia.as, NOW)).body.year;
  });

  test('before any year starts, any day can have a register', async () => {
    expect((await record(teacher.as, p6.id, chidi.id, PAST_DAY)).status).toBe(201);
    const { today } = (await t.call('GET', '/school/dashboard', lafia.as)).body;
    expect(today).toMatchObject({ state: 'open', year: null, term: null });
  });

  test('the first year only records where everyone is', async () => {
    expect((await start(lafia.as, old.id, { classes: [{ classId: p5.id, then: 'graduate' }] })).status).toBe(400);
    const res = await start(lafia.as, old.id);
    expect(res.body).toMatchObject({ moved: 0, graduated: 0, stayed: 3, year: { status: 'current' } });
    expect((await classOf(ada)).history).toEqual([{ year: OLD.name, class: 'Primary 5' }]);
  });

  test('a student added or moved during the year is recorded too', async () => {
    dayo = await t.createStudent(lafia.as, { admissionNo: '4', firstName: 'Dayo', classId: p5.id });
    await t.call('PATCH', `/school/students/${dayo.id}`, { ...lafia.as, body: { classId: p6.id } });
    expect((await classOf(dayo)).history).toEqual([{ year: OLD.name, class: 'Primary 6' }]);
    await t.call('PATCH', `/school/students/${dayo.id}`, { ...lafia.as, body: { status: 'suspended' } });
  });

  test('nothing moves if the plan is incomplete or wrong', async () => {
    const foreign = await t.createClass(jos.as, 'Primary 6');
    const plans = [
      {},
      { classes: [{ classId: p5.id, then: 'move', toClassId: p6.id }] },
      { classes: [{ classId: p5.id, then: 'move' }, { classId: p6.id, then: 'graduate' }] },
      { classes: [{ classId: p5.id, then: 'move', toClassId: foreign.id }, { classId: p6.id, then: 'graduate' }] },
      { classes: [{ classId: p5.id, then: 'stay' }, { classId: p6.id, then: 'stay' }], staying: ['a'.repeat(24)] },
    ];
    for (const plan of plans) expect((await start(lafia.as, now.id, plan)).status).toBe(400);
    expect((await start(lafia.as, now.id, plans[1])).body.message).toBe('Choose what happens to Primary 6.');
    expect((await classOf(ada)).student.classId).toBe(p5.id);
    expect(await Enrolment.countDocuments({ yearId: now.id })).toBe(0);
  });

  test('classes move one step, some students repeat, and leavers graduate', async () => {
    const res = await start(lafia.as, now.id, {
      classes: [{ classId: p5.id, then: 'move', toClassId: p6.id }, { classId: p6.id, then: 'move', toClassId: jss1.id }],
      staying: [bola.id],
    });
    expect(res.body).toMatchObject({ moved: 3, graduated: 0, stayed: 1 });
    expect((await classOf(ada)).student.classId).toBe(p6.id); // not on to JSS 1
    expect((await classOf(bola)).student.classId).toBe(p5.id);
    expect((await classOf(dayo)).student).toMatchObject({ classId: jss1.id, status: 'suspended' });
    expect((await classOf(chidi)).history).toEqual([
      { year: NOW.name, class: 'JSS 1' }, { year: OLD.name, class: 'Primary 6' },
    ]);
    expect(await AuditEntry.countDocuments({ action: 'year.started', schoolId: lafia.school.id, count: 4 })).toBe(1);
    const years = (await t.call('GET', '/school/years', teacher.as)).body.years;
    expect(years.map((y) => y.status)).toEqual(['current', 'closed']);
  });

  test('a year that has not ended cannot be closed, and a closed one cannot change', async () => {
    const next = (await create(lafia.as, {
      name: `${Y}/${Y + 1}`,
      terms: [
        { startsOn: `${Y + 1}-01-02`, endsOn: `${Y + 1}-03-01` },
        { startsOn: `${Y + 1}-04-01`, endsOn: `${Y + 1}-06-01` },
        { startsOn: `${Y + 1}-07-01`, endsOn: `${Y + 1}-09-01` },
      ],
    })).body.year;
    const classes = [p5, p6, jss1].map((c) => ({ classId: c.id, then: 'graduate' }));
    expect((await start(lafia.as, next.id, { classes })).body.errorCode).toBe('YEAR_NOT_ENDED');
    expect((await start(lafia.as, now.id, { classes })).status).toBe(400);
    const edit = await t.call('PATCH', `/school/years/${old.id}`, { ...lafia.as, body: { terms: OLD.terms } });
    expect(edit.body.errorCode).toBe('YEAR_CLOSED');
  });

  test('registers are for days in term only', async () => {
    const today = schoolToday();
    expect((await record(teacher.as, p6.id, ada.id, today)).status).toBe(201);
    expect((await record(teacher.as, p6.id, ada.id, BREAK_DAY)).body.errorCode).toBe('NOT_IN_TERM');
    for (const as of [teacher.as, lafia.as]) {
      expect((await record(as, p6.id, ada.id, PAST_DAY)).body.errorCode).toBe('YEAR_CLOSED');
    }
    const { body } = await t.call('GET', '/school/attendance', { ...teacher.as, query: { classId: p6.id, date: today } });
    expect(body.day).toMatchObject({ state: 'open', year: NOW.name });
  });

  test("a teacher cannot look at last year's children, but a school admin can", async () => {
    const query = { classId: p6.id, date: PAST_DAY };
    expect((await t.call('GET', '/school/attendance', { ...teacher.as, query })).status).toBe(404);
    const students = (as) => t.call('GET', `/school/classes/${p6.id}/students`, { ...as, query: { date: PAST_DAY } });
    expect((await students(teacher.as)).status).toBe(404);
    expect((await students(lafia.as)).body.students.map((s) => s.firstName)).toEqual(['Chidi']);
    expect((await t.call('GET', '/school/attendance', { ...lafia.as, query })).body.records).toHaveLength(1);
  });

  test('graduates leave their class, and keep their history', async () => {
    await AcademicYear.updateOne({ _id: now.id }, { 'terms.1.endsOn': `${Y - 1}-12-29`, 'terms.1.startsOn': `${Y - 1}-12-28`, 'terms.2.startsOn': `${Y - 1}-12-30`, 'terms.2.endsOn': `${Y - 1}-12-31` });
    const next = (await t.call('GET', '/school/years', lafia.as)).body.years[0];
    const res = await start(lafia.as, next.id, {
      classes: [{ classId: p5.id, then: 'stay' }, { classId: p6.id, then: 'stay' }, { classId: jss1.id, then: 'graduate' }],
    });
    expect(res.body).toMatchObject({ graduated: 2, stayed: 2 });
    const { student, history } = await classOf(chidi);
    expect(student).toMatchObject({ status: 'graduated', classId: null });
    expect(history.map((h) => h.class)).toEqual(['JSS 1', 'Primary 6']);
  });

  test('a student added while a year starts is never missed', async () => {
    const school = await t.createSchool(platform, 'Busy School', 'busy');
    const cls = await t.createClass(school.as, 'Primary 1');
    const first = (await create(school.as, OLD)).body.year;
    const second = (await create(school.as, NOW)).body.year;
    await start(school.as, first.id);
    const adding = Array.from({ length: 6 }, (_, i) => t.createStudent(school.as, { admissionNo: `B${i}`, classId: cls.id }));
    const [started] = await Promise.all([
      start(school.as, second.id, { classes: [{ classId: cls.id, then: 'stay' }] }), ...adding,
    ]);
    expect(started.status).toBe(200);
    expect(await Student.countDocuments({ schoolId: school.school.id })).toBe(6);
    expect(await Enrolment.countDocuments({ yearId: second.id })).toBe(6);
  });

  test('that is true for the very first year as well', async () => {
    const school = await t.createSchool(platform, 'First School', 'first');
    const cls = await t.createClass(school.as, 'Primary 1');
    const { year } = (await create(school.as, NOW)).body;
    const adding = Array.from({ length: 6 }, (_, i) => t.createStudent(school.as, { admissionNo: `F${i}`, classId: cls.id }));
    await Promise.all([start(school.as, year.id), ...adding]);
    expect(await Enrolment.countDocuments({ yearId: year.id })).toBe(6);
  });

  test('a late register fills a gap in a closed year, once, and shows a teacher nothing', async () => {
    const school = await t.createSchool(platform, 'Late School', 'late');
    const staff = await t.createTeacher(school.as, 1);
    const p1 = await t.createClass(school.as, 'Primary 1');
    const p2 = await t.createClass(school.as, 'Primary 2');
    await t.call('PATCH', `/school/classes/${p1.id}/teacher`, { ...school.as, body: { teacherId: staff.id } });
    const child = await t.createStudent(school.as, { admissionNo: 'L1', classId: p1.id });
    const left = await t.createStudent(school.as, { admissionNo: 'L2', classId: p1.id });
    await t.call('PATCH', `/school/students/${left.id}`, { ...school.as, body: { status: 'transferred' } });
    const first = (await create(school.as, OLD)).body.year;
    const second = (await create(school.as, NOW)).body.year;
    await start(school.as, first.id);
    expect((await record(staff.as, p1.id, child.id, `${Y - 1}-07-19`)).status).toBe(201);
    const elsewhere = await t.createStudent(school.as, { admissionNo: 'L3', classId: p2.id });
    const classes = [{ classId: p1.id, then: 'move', toClassId: p2.id }, { classId: p2.id, then: 'stay' }];
    await start(school.as, second.id, { classes });

    const lateDay = `${Y - 1}-07-20`;
    const query = { classId: p1.id, date: lateDay };
    const listed = await t.call('GET', `/school/classes/${p1.id}/students`, { ...school.as, query: { date: lateDay } });
    expect(listed.body.students.map((s) => s.id)).toEqual([child.id]);
    expect((await t.call('GET', '/school/attendance', { ...school.as, query })).body.day).toMatchObject({ state: 'past', canSave: true });

    expect((await record(staff.as, p1.id, left.id, lateDay)).status).toBe(400); // not enrolled that year
    expect((await record(staff.as, p1.id, elsewhere.id, lateDay)).status).toBe(400); // in another class then
    expect((await record(staff.as, p1.id, child.id, lateDay)).status).toBe(201);
    expect((await record(staff.as, p1.id, child.id, lateDay)).status).toBe(201); // the same again is harmless
    const change = { classId: p1.id, date: lateDay, records: [{ studentId: child.id, status: 'absent' }] };
    for (const as of [staff.as, school.as]) {
      expect((await t.call('POST', '/school/attendance', { ...as, body: change })).body.errorCode).toBe('YEAR_CLOSED');
    }
    expect((await t.call('GET', '/school/attendance', { ...staff.as, query })).status).toBe(404);

    // Someone new to the class can neither add to last year nor confirm a guess.
    const newcomer = await t.createTeacher(school.as, 2);
    await t.call('PATCH', `/school/classes/${p1.id}/teacher`, { ...school.as, body: { teacherId: newcomer.id } });
    for (const date of [lateDay, `${Y - 1}-07-18`]) {
      expect((await record(newcomer.as, p1.id, child.id, date)).body.errorCode).toBe('YEAR_CLOSED');
    }
    await t.call('PATCH', `/school/classes/${p1.id}/teacher`, { ...school.as, body: { teacherId: staff.id } });

    // Between the two years there is nothing to see, but it is not an error.
    const gap = { classId: p1.id, date: `${Y - 1}-08-15` };
    const between = await t.call('GET', '/school/attendance', { ...staff.as, query: gap });
    expect(between.body).toMatchObject({ records: [], day: { state: 'break', year: NOW.name, canSave: false } });

    // A student who comes back is recorded in the current year.
    await t.call('PATCH', `/school/students/${left.id}`, { ...school.as, body: { status: 'active' } });
    expect((await t.call('GET', `/school/students/${left.id}`, school.as)).body.history).toEqual([{ year: NOW.name, class: 'Primary 1' }]);
  });
});
