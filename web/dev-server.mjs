/** Serves the web app on your own machine, with the same headers as Vercel. */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './configure.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

export function serve({ port = 3000, apiUrl = 'http://localhost:4000', out = join(here, 'dist'), host = '127.0.0.1' } = {}) {
  build({ apiUrl, out });
  const { headers: [{ headers }] } = JSON.parse(readFileSync(join(here, 'vercel.json'), 'utf8'));
  const root = normalize(out + sep);

  const server = createServer((req, res) => {
    for (const { key, value } of headers) {
      res.setHeader(key, key === 'Content-Security-Policy' ? value.replace("connect-src 'self'", `connect-src 'self' ${apiUrl}`) : value);
    }
    res.setHeader('Cache-Control', 'no-cache');
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = normalize(join(root, path === '/' ? 'index.html' : path));
      if (!file.startsWith(root)) throw new Error('outside');
      const content = readFileSync(file);
      res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
      res.end(content);
    } catch {
      res.statusCode = 404;
      res.end('Not found');
    }
  });
  return new Promise((done, failed) => {
    server.once('error', failed);
    server.listen(port, host, () => done(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  await serve({ port, apiUrl: process.env.API_URL || 'http://localhost:4000', host: process.env.HOST || '127.0.0.1' });
  console.log(`Web app: http://localhost:${port}`);
}
