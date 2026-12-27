# Deploying

Use free plans with **test data only**. Before the first real school: paid hosting, a database plan with backups, and a privacy review by a qualified person.

## 1. Put the code on GitHub

From the repo root:

```bash
git init -b main
git add .
git status --short        # must not list api/.env or node_modules
git commit -m "Phase 0: foundations and repair"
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
2. When asked, enter `MONGODB_URI`, and `CORS_ORIGINS` (your exact web address, such as `https://your-app.vercel.app`).
3. Render creates `JWT_SECRET` itself.

The API refuses to start if a setting is missing or unsafe. The reason is in the Logs tab. New database migrations run each time it starts.

```bash
curl https://YOUR-API.onrender.com/health
curl https://YOUR-API.onrender.com/health/ready
```

Expect `{"status":"ok","demoMode":false}` and `{"status":"ok"}`. A free service can take about a minute to wake up.

## 4. Create the platform admin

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
4. Deploy, then put the web address Vercel gives you in `CORS_ORIGINS` on Render, exactly, with no slash at the end.

```bash
curl -s https://YOUR-WEB.vercel.app/js/config.js | grep YOUR-API
curl -sI https://YOUR-WEB.vercel.app | grep -i content-security-policy
```

Both must print a line. Vercel's preview addresses cannot reach the API, because only the address in `CORS_ORIGINS` is allowed.

When `API_URL` changes, deploy the web app again. Check that Vercel's plan terms allow your use before you charge schools.

## Roll back

- **API:** Render > your service > Events > find the last good deploy > Rollback. Then revert the bad commit, or the next push will deploy it again:
  ```bash
  git revert BAD_COMMIT && git push
  ```
- **Web:** Vercel > Deployments > last good one > Promote to Production.
- **Database:** migrations so far add indexes and an empty `section` on each class. Older code still runs after a rollback, but v1.2 and before cannot show sections, so JSS 2A and JSS 2B both appear as JSS 2. Restoring data needs a backup, which the free plan does not provide.
