# YourSmartSchool

One secure system that many Nigerian schools share to manage students, classes, attendance, results, parents and fees. Each school's data stays separate.

| Folder | What it holds |
| --- | --- |
| `api/` | The API: Node.js, Express and Mongoose on MongoDB |
| `web/` | The web app: plain HTML, CSS and JavaScript. `public/` holds the source, `configure.mjs` fills in the API address |
| `e2e/` | Browser tests that drive the web app against the real API |
| `docs/` | Runbook, privacy brief, launch checklist |
| `context.md`, `requirements.md`, `constraints.md`, `decisions.md` | What we are building and why. Please keep these current |

## See it working, with invented data

You need Node 22.12 or newer, and nothing else. From the repo root:

```bash
npm --prefix api ci
npm --prefix api run demo
```

Open the address it prints. It also prints a password for a school admin, a teacher, a parent and the platform admin. The first time, it downloads MongoDB (about 400 MB) unless the tests already did. To see the support buttons too, set `SUPPORT_WHATSAPP` first (DEPLOY.md, step 7). Nothing is kept: stopping it with Ctrl+C throws everything away.

## Run it on your machine

You need Node 22.12 or newer, and Docker. Run everything from the repo root.

```bash
cp api/.env.example api/.env
# Open api/.env. Set JWT_SECRET (openssl rand -hex 32),
# PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD (14 characters or more).

docker compose up --build -d
docker compose exec api node scripts/seed.js
curl http://localhost:4000/health
```

The last line should answer `{"status":"ok","demoMode":false}`. Then start the web app, which needs nothing installed:

```bash
node web/dev-server.mjs
```

Open http://localhost:3000, tick "I manage the YourSmartSchool platform" and sign in with the platform admin you set above.

No Docker? Put a MongoDB Atlas address in `MONGODB_URI`, then:

```bash
npm --prefix api ci
npm --prefix api run seed
npm --prefix api run dev
```

A plain local MongoDB will not work unless it runs as a replica set. Atlas and the Docker setup already do.

## Invented data on your own database

Set `DEMO_MODE=true` in `api/.env`, restart the API, then:

```bash
docker compose up -d
docker compose exec api node scripts/seed-demo.js
```

It adds a demonstration school, Mbawuar Sec. Sch., and prints a password once. On a database that already has the demo school, it only changes the old names. Sign in with school `demo-school` and `admin@demo.test`, `teacher@demo.test` or `parent@demo.test`.

## Tests

```bash
npm --prefix api ci
npm --prefix api run lint
npm --prefix api test
```

The first run downloads a real MongoDB (about 400 MB) before any test starts, and keeps it for next time. Tests use their own temporary database, never yours.

Browser tests, after `npm --prefix api ci`:

```bash
cd e2e
npm ci
npx playwright install chromium
npm test
cd ..
```

## Speed

```bash
npm --prefix api run speed
```

It fills a temporary database with 5 invented schools of 1,000 students each and measures the main pages. It takes several minutes and never touches your database. The last results are in [docs/LAUNCH.md](docs/LAUNCH.md).

## API

Every route, field and role is listed in [`api/src/docs/openapi.yaml`](api/src/docs/openapi.yaml). A test fails if that file and the code disagree. To browse it, paste it into [editor.swagger.io](https://editor.swagger.io).

## How the rules are kept

- **Roles:** each route in `api/src/routes` lists its roles. The API will not start if one is missing.
- **Schools:** every query uses the signed-in account's own school. Another school's record gets the same 404 as a missing one.
- **Suspension:** the account and school are checked on every request, so suspending either works at once.
- **Offline:** a phone keeps the app's files, the class lists a teacher has opened, and registers not yet sent. Class lists are removed at sign-out.
- **Audit:** a change and its audit entry are saved together, or not at all.
- **Privacy:** logs and audit entries hold ids, field names and counts only.

See [DEPLOY.md](DEPLOY.md) to put it online and [docs/OPERATIONS.md](docs/OPERATIONS.md) to run it, and [docs/LAUNCH.md](docs/LAUNCH.md) before the first real school.
