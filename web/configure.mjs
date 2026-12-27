/**
 * The web app's only build step. Copies public/ to dist/ and fills in:
 *  - the API address, from the API_URL environment variable
 *  - the offline file list and a version made from the files themselves, so
 *    phones pick up a new release by themselves
 */
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

export function checkApiUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Set API_URL to the address of the API, such as https://yss-api.onrender.com. On Vercel: Settings > Environment Variables, then deploy again. See DEPLOY.md, step 6.');
  }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('API_URL must start with https://');
  if (url.pathname !== '/' || url.search || url.hash || url.username) throw new Error('API_URL must have nothing after the address.');
  return url.origin;
}

export function build({ apiUrl, out = join(here, 'dist') }) {
  const origin = checkApiUrl(apiUrl);
  rmSync(out, { recursive: true, force: true });
  cpSync(join(here, 'public'), out, { recursive: true });

  for (const name of ['index.html', 'js/config.js']) {
    const path = join(out, name);
    writeFileSync(path, readFileSync(path, 'utf8').replaceAll('%API_ORIGIN%', origin));
  }

  const files = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== 'sw.js')
    // Pictures for visitors. Phones do not need them to work offline.
    .filter((f) => relative(out, f.parentPath) !== 'welcome')
    .map((f) => relative(out, join(f.parentPath, f.name)).split(sep).join('/'))
    .sort();
  const version = createHash('sha256');
  for (const file of files) version.update(file).update(readFileSync(join(out, file)));

  const sw = join(out, 'sw.js');
  writeFileSync(sw, readFileSync(sw, 'utf8')
    .replace("'%VERSION%'", JSON.stringify(version.digest('hex').slice(0, 16)))
    .replace("['%FILES%']", JSON.stringify(files.map((f) => (f === 'index.html' ? '/' : `/${f}`)))));
  return { origin, files: files.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // On a real build a missing address must stop the release.
  const apiUrl = process.env.API_URL || (process.env.VERCEL || process.env.CI ? '' : 'http://localhost:4000');
  try {
    const { origin, files } = build({ apiUrl });
    console.log(`Built ${files} files for ${origin}`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
