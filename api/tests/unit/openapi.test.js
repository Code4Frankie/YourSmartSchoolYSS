import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { routes } from '../../src/routes/index.js';

const spec = parse(readFileSync(new URL('../../src/docs/openapi.yaml', import.meta.url), 'utf8'));

test('the API description lists exactly the routes that exist, with their roles', () => {
  const described = Object.entries(spec.paths).flatMap(([path, methods]) => (
    Object.entries(methods).map(([method, op]) => [`${method.toUpperCase()} ${path}`, op['x-roles'] ?? 'public'])
  ));
  const actual = routes.map((r) => [
    `${r.method} ${r.path.replace(/:(\w+)/g, '{$1}')}`, r.public ? 'public' : r.roles,
  ]);
  expect(Object.fromEntries(described)).toEqual(Object.fromEntries(actual));
});
