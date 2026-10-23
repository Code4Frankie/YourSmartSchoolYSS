# YSS API — Phase 2 vertical slice (MongoDB)

This is the first real code for YourSmartSchool: a working proof that the
tenant-isolation model holds — not just a design on paper.

## ⚠️ Verification status — read this first

This started as a Postgres/Sequelize version, which I built, ran, and
**proved end-to-end myself**: booted a real server, ran a 7-test suite, and
manually attacked it with `curl` (logged in as one school, tried to view
another school's dashboard, watched it get rejected with a live 403).

It has since been **rewritten for MongoDB/Mongoose** at your request. I
rewrote every file carefully, and verified the whole dependency chain loads
without syntax or import errors (`node -e "require('./src/app')"` succeeds
cleanly). **What I could NOT do**: actually run it against a real MongoDB
and watch the tests pass. The test suite uses `mongodb-memory-server`,
which downloads a real `mongod` binary from a MongoDB-operated server on
first run — and the sandboxed environment this was built in only allows
outbound network access to a short allowlist of domains that doesn't
include MongoDB's download host. The download failed with a connection
error when I tried it.

**So: this is carefully-written, not yet proven.** Before trusting this is
correct, please run it yourself:
```bash
npm install
npm test
```
on a machine with normal internet access. If anything fails, tell me the
exact error and I'll fix it — but right now I can't tell you with the same
confidence I had for the Postgres version that this is bug-free.

## What this proves (once you've confirmed `npm test` passes)

**Platform & auth (`tests/tenant-isolation.test.js`):**
1. A platform admin can create a school (which creates a `school_admin`
   account for it in the same database transaction).
2. Two schools can each have their own `admin@<slug>` account without
   colliding — the uniqueness constraint is a compound index on
   `(schoolId, email)`, not `email` alone.
3. A school admin can view their own school's dashboard.
4. A school admin who is authenticated and tries to view a *different*
   school's dashboard — by changing one request header — is rejected with
   a 403. This is YSS acceptance scenario #10 from the product spec.
5. Unauthenticated requests are rejected (401). Non-platform-admins cannot
   create schools (403). Duplicate school slugs are rejected (409).

**Students (`tests/student-tenant-isolation.test.js`):**
6. A school admin can create, list, search, and update students in their
   own school.
7. Another school's student list comes back empty — not filtered client-
   side, genuinely empty from the database query.
8. **IDOR protection**: if School B's admin somehow obtains the real
   database ID of one of School A's students (e.g. by guessing, or a
   leaked URL), fetching or updating it by that ID returns 404 — not the
   record, not even an "access denied" that confirms the ID is valid.
   This is a stricter test than #4 above: #4 proves a mismatched tenant
   header gets rejected; this proves that even a *correct* tenant header
   can't be combined with someone else's object ID to leak data.
9. Two schools can each use the same admission number (e.g. both have a
   "STU-001") without colliding; a duplicate *within* the same school is
   rejected.

**Classes, teachers & attendance (`tests/class-attendance.test.js`):**
10. A school admin creates teacher accounts and classes, and assigns one
    teacher as the class teacher. A teacher sees only their own class(es)
    and cannot create classes or other accounts.
11. A teacher can record attendance only for the class they teach; a
    different teacher in the same school gets 403. Admins can record for
    any class in their own school. Re-recording a day updates in place.
12. **Cross-tenant reference attacks are blocked**: an admin cannot attach
    a student to another school's class, assign another school's teacher
    to their class, or record/read attendance against another school's
    class ID (all rejected; the other school's data is left untouched).
13. Malformed IDs return a clean 404, not a server error.

## Stack

Plain JavaScript, Express, **Mongoose/MongoDB**. Tests use
`mongodb-memory-server` (a real, temporary MongoDB, not a mock).

**Important MongoDB-specific requirement:** school creation uses a
multi-document transaction (creating the school + its first admin account
atomically). MongoDB only supports transactions on a **replica set** — a
plain standalone `mongod` does not support them. This affects where you
can run this:

- **MongoDB Atlas** (recommended): even the free M0 tier is always a
  replica set. No extra setup needed.
- **Local `mongod`**: needs to be started as a one-node replica set, e.g.:
  ```bash
  mongod --replSet rs0 --dbpath /path/to/data
  # then, once, in a mongo shell:
  rs.initiate()
  ```
  A local `mongod` started with no flags will NOT work — school creation
  will throw a "Transaction numbers are only allowed on a replica set
  member" error.

## Running it locally

```bash
npm install
cp .env.example .env
# edit .env — set MONGODB_URI to an Atlas connection string (easiest) or
# your local replica-set mongod, and set a real JWT_SECRET

npm run seed    # creates the platform admin account (see .env for email/password)
npm run dev     # starts the API on http://localhost:4000
```

Try it:
```bash
curl http://localhost:4000/health
# {"status":"ok"}

curl -X POST http://localhost:4000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"platform-admin@yoursmartschool.com","password":"ChangeMe123!"}'
# returns a JWT — use it as a Bearer token for /platform/schools
```

## Running the tests

```bash
npm test
```

The first run will take longer than usual — `mongodb-memory-server` is
downloading a real MongoDB binary (one-time, cached afterward).

## API endpoints so far

All under `/api/v1`. Everything under `/school/*` needs a Bearer token plus
an `X-School-Slug` header, and is tenant-checked on every request.

| Method | Path | Who |
|---|---|---|
| GET | `/health` | public |
| POST | `/auth/login` | public |
| POST | `/platform/schools` | platform_admin |
| GET | `/school/dashboard` | school users |
| POST / GET / GET :id / PATCH :id | `/school/students` | school_admin |
| POST / GET | `/school/classes` | school_admin (GET: teachers see only theirs) |
| PATCH | `/school/classes/:id/teacher` | school_admin |
| POST / GET | `/school/users/teachers` | school_admin |
| POST / GET | `/school/attendance` | school_admin, class teacher |

## What was actually executed vs. only written

- **Executed here, passing:** 12 smoke checks that run before any database
  call — health endpoint, 404s, every protected route returns 401 with no
  token, forged and expired tokens are rejected, login body validation.
- **Written and syntax-checked, NOT executed here:** all three Jest suites
  (they need `mongodb-memory-server`, which can't download its binary from
  the sandbox). Run `npm test` yourself.

## What's deliberately NOT here yet

Still to build:
- Sections/streams and academic years/terms (classes exist now, but
  there's no year/term structure yet)
- Grades and fees — reference studentId, same pattern as attendance
- Guardian/parent accounts and the parent-facing API (students currently
  just have a guardianName/guardianPhone text field, not a real linked
  Parent record or portal access)
- Photo/document upload for student records
- Bulk import/export (CSV) for students
- A real roles/permissions collection (currently a simple 4-value enum)
- Password reset, 2FA
- The public website CMS
- Deployment to Render.com (only run locally so far, and — see the
  verification note above — not yet run successfully by anyone at all
  against MongoDB)

## Deploying to Render.com (when ready)

1. Push this to a GitHub repo.
2. Create a free MongoDB Atlas cluster at mongodb.com/cloud/atlas, and get
   its connection string.
3. In Render: New → Web Service → connect the repo.
4. Build command: `npm install`. Start command: `npm start`.
5. Set environment variables: `MONGODB_URI` (from step 2), `JWT_SECRET`
   (generate with `openssl rand -hex 32`), `NODE_ENV=production`.
6. First deploy: run `npm run seed` once via Render's Shell tab to create
   the platform admin.
