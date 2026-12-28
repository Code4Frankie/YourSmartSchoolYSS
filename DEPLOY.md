# Deploying

Use free plans with **test data only**. Before the first real school, work through [docs/LAUNCH.md](docs/LAUNCH.md).

The order matters: the database first, then the API, then the web app. Each needs the address of the one before it.

## 1. Put the code on GitHub

From the repo root:

```bash
git init -b main
git add .
git status --short        # must not list api/.env or node_modules
git commit -m "YourSmartSchool v1.8"
git remote add origin https://github.com/Code4Frankie/YourSmartSchoolYSS.git
git push -u origin main
```

Create the repository as **private**. Then open the Actions tab and wait for CI to pass.

Block merging when checks fail: Settings > Rules > Rulesets > New branch ruleset, target `main`, require status checks `test`, `browser-test` and `secret-scan`. GitHub may require a paid plan to enforce this on a private repository. If so, merge only when the checks are green.

CodeQL is skipped on private repositories unless you have GitHub's paid code security add-on. If you do, add a repository variable `ENABLE_CODEQL` set to `true`.

## 2. Create the database (MongoDB Atlas)

1. Create a cluster in a region near Frankfurt.
2. Create a database user with **read and write access to the `yss` database only**, not Atlas admin.
3. Network access: add the outbound addresses that Render shows for your service (Connect > Outbound).
4. Copy the Node.js connection string and put `/yss` before the `?`.

Keep the connection string out of chat, email and the repo.

## 3. Create the API (Render)

1. Render > New > Blueprint > choose the repository. It reads `render.yaml`.
2. When asked, enter `MONGODB_URI`. For `CORS_ORIGINS`, enter `https://not-yet.invalid` for now: the web app has no address yet. Step 6 replaces it.
3. Render creates `JWT_SECRET` itself.

The API refuses to start if a setting is missing or unsafe. The reason is in the Logs tab. New database migrations run each time it starts.

```bash
curl https://YOUR-API.onrender.com/health
curl https://YOUR-API.onrender.com/health/ready
```

Expect `{"status":"ok","demoMode":false}` and `{"status":"ok"}`. A free service can take about a minute to wake up.

## 4. Create the super admin

Free Render services have no shell, so run this from your own machine. Temporarily add your own address in Atlas network access first.

```bash
read -rs MONGODB_URI && export MONGODB_URI                          # paste, then Enter
read -r  PLATFORM_ADMIN_EMAIL && export PLATFORM_ADMIN_EMAIL
read -rs PLATFORM_ADMIN_PASSWORD && export PLATFORM_ADMIN_PASSWORD   # 14 characters or more
npm --prefix api ci && npm --prefix api run seed
unset MONGODB_URI PLATFORM_ADMIN_PASSWORD
```

`read` keeps these out of your terminal history. Remove your address from Atlas afterwards.

## 5. Check the caller address

Rate limits work per internet address, so the API must see the real one. `TRUST_PROXY_HOPS=3` is based on a [report from another Render user](https://community.render.com/t/what-number-of-proxies-sit-in-front-of-an-express-app-deployed-on-render/35981), not on Render's documentation, so test it:

```bash
for i in $(seq 1 35); do
  curl -s -o /dev/null -w "%{http_code} " -X POST https://YOUR-API.onrender.com/api/v1/auth/login \
    -H "Content-Type: application/json" -H "X-Forwarded-For: 10.0.0.$i" \
    -d '{"email":"nobody@example.com","password":"wrong"}'
done; echo
```

- The answers must change from `401` to `429`. If they never do, callers can fake their address: lower the number.
- Straight after, send one request from a phone on mobile data. It must get `401`. If it gets `429`, everyone is sharing one address: raise the number.

## 6. Web app (Vercel)

1. Vercel > Add New > Project > import the repository.
2. Set **Root Directory** to `web`. Leave the build settings alone, because `web/vercel.json` holds them.
3. Add the environment variable `API_URL` with your API address, such as `https://YOUR-API.onrender.com`, with nothing after it. The build stops if it is missing.
4. Deploy. Copy the web address Vercel gives you.
5. Render > your service > Environment: replace `CORS_ORIGINS` with that address, such as `https://your-app.vercel.app`, exactly, with no slash at the end. Save, and wait for the API to start again. Until then nobody can sign in.

If a build stopped with "Set API_URL", add it under Settings > Environment Variables, then Deployments > the newest one > Redeploy.

```bash
curl -s https://YOUR-WEB.vercel.app/js/config.js | grep YOUR-API
curl -sI https://YOUR-WEB.vercel.app | grep -i content-security-policy
```

Both must print a line. Vercel's preview addresses cannot reach the API, because only the address in `CORS_ORIGINS` is allowed.

When `API_URL` changes, deploy the web app again. Vercel's free Hobby plan is only for [personal or non-commercial use](https://vercel.com/terms), so you need another plan before you charge schools.

## 7. Support buttons and joining (optional)

In Render > your service > Environment:

- `SUPPORT_WHATSAPP`: the WhatsApp numbers behind the support buttons on the "Add your school" page, with the country code, no `+` or spaces, and commas between them, such as `2348000000001,2348000000002`. The first is Support 1. Without this setting the buttons are not shown.
- `SIGNUPS_OPEN=false` stops new schools from asking to join. Without it, they can.

The numbers are not in the code, on the page or in its links. A person who opens a chat does see the number, because WhatsApp shows it.

## 8. Email (optional)

With email on, people can reset a forgotten password themselves, and admins are emailed about security alerts and new schools. Without it, everything else works and admins reset passwords by hand.

Free plans, checked on 28 December 2026:

| | [Brevo](https://www.brevo.com/free-smtp-server) | [Resend](https://resend.com/pricing) |
| --- | --- | --- |
| Free emails | 300 a day | 100 a day, 3,000 a month |
| Without your own domain | Works for now. Brevo [replaces the sender address](https://help.brevo.com/hc/en-us/articles/14925263522578) with one of its own, and calls this temporary. Emails may land in spam | Needs a domain you own |
| Good for | Starting now | Later, with a domain |

Start with Brevo. Buy a domain before the first real school, so that emails arrive reliably.

1. Open the account yourself, and turn on two-step sign-in for it.
2. Add and confirm the sender address, and make an API key (not an SMTP key).
3. In Render > your service > Environment, add these three and save:
   - `EMAIL_PROVIDER`: `brevo` or `resend`
   - `EMAIL_API_KEY`: the key. Never put it in a chat or in the repository.
   - `EMAIL_FROM`: the address you confirmed
4. Check: `curl https://YOUR-API.onrender.com/api/v1/support` shows `"email":true`. Then use "Forgotten your password?" on the sign-in page with your own account, and look in spam too.

Links in emails open the first address in `CORS_ORIGINS`. If no email arrives, Render's logs show `background work failed` with the status the provider answered.

## Updating to a newer version

Push to `main`. Render deploys the API once the GitHub checks pass, and Vercel deploys the web app. Save a backup first if there is anything in the database you want to keep. An open web app changes to the new version when the person next opens another page.

## Backups

One command saves the whole database to one file, locked with a password. Run it from your own machine, from the repo root, with your address added in Atlas network access for the moment.

```bash
npm --prefix api ci
mkdir -p ~/yss-backups
read -rs MONGODB_URI && export MONGODB_URI            # paste, then Enter
read -rs BACKUP_PASSWORD && export BACKUP_PASSWORD    # 14 characters or more
npm --prefix api run backup -- save ~/yss-backups/yss-$(date +%F).yssbackup
unset MONGODB_URI BACKUP_PASSWORD
```

Then remove your address from Atlas again. The command opens the file once more and shows how many records of each kind are in it. To check an older file, use `check` instead of `save`.

- **Keep the password somewhere else than the file**, such as a password manager. Without it the file can never be opened, by anyone.
- Never put the file in the repository, a chat or an email. It holds everything about every school.
- Use a good connection. The database keeps one moment ready for about five minutes. If saving takes longer it stops with an error, leaves no file, and you run it again.

### Putting a backup back

A backup only goes into an **empty** database, so it can never write over anything.

**Anything entered after the backup was made is not in it.** Only go back when that loss is smaller than the problem.

1. **Write down what to do again.** An older backup brings back old passwords, suspended accounts and withdrawn consents. If the old database still opens, use the app's audit log to list every suspension, password reset and consent withdrawal since the backup. If it is lost, so is that log: ask each school.
2. **Stop the live API:** Render > your service > Settings > Suspend. Nobody can sign in or save until step 6. Do not start or deploy the API before then.
3. **Restore into a new, empty database.** Use the same connection string with another name in place of `/yss`, such as `/yss_restored`. The database user needs read and write access to it. Add your own address in Atlas network access for the moment.
   ```bash
   read -rs MONGODB_URI && export MONGODB_URI          # the NEW database
   read -rs BACKUP_PASSWORD && export BACKUP_PASSWORD
   npm --prefix api run backup -- restore ~/yss-backups/yss-2026-12-27.yssbackup
   ```
   Compare the numbers with those shown when it was saved. If it stops with an error, use another new name and start this step again.
4. **Do the changes from step 1 again, before anyone else can sign in.** Run the app on your own machine against the restored database, in the same window:
   ```bash
   export JWT_SECRET=$(openssl rand -hex 32) CORS_ORIGINS=http://localhost:3000 NODE_ENV=development DEMO_MODE=false
   npm --prefix api start
   ```
   In a second window, from the repo root: `node web/dev-server.mjs`. Open http://localhost:3000 and sign in as the super admin. If your account uses two-step sign-in, use one of your backup codes: codes from the app do not work with this new `JWT_SECRET`. You can reset and suspend school admins there, or suspend a whole school until its own admin has redone the changes for teachers and parents.
5. Stop both with Ctrl+C, run `unset MONGODB_URI BACKUP_PASSWORD JWT_SECRET CORS_ORIGINS NODE_ENV DEMO_MODE`, and remove your address from Atlas.
6. In Render, change `MONGODB_URI` to the new database and resume the service. Everyone signs in again.
7. Tell the schools which days they must enter again.
8. Keep the old database until you are sure. Deleting it cannot be undone.

Rehearse this once with test data on your own Atlas account before the first real school, and then every term. Use the same kind of Atlas plan as the real one. Afterwards delete the restored copy, so that no second copy of children's records is left behind.

## Roll back

- **API:** Render > your service > Events > find the last good deploy > Rollback. Then revert the bad commit, or the next push will deploy it again:
  ```bash
  git revert BAD_COMMIT && git push
  ```
- **Web:** Vercel > Deployments > last good one > Promote to Production.
- **Database:** migrations so far add indexes and an empty `section` on each class. Older code still runs after a rollback, but before v1.12 it does not ask for the second step at sign-in, and v1.2 and before cannot show sections, so JSS 2A and JSS 2B both appear as JSS 2. To get lost data back, see [Putting a backup back](#putting-a-backup-back).
