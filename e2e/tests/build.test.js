import { expect, test } from '@playwright/test';
import { checkApiUrl } from '../../web/configure.mjs';
import { suggestNext } from '../../web/public/js/promotion.js';

test('the build accepts only a plain, secure API address', () => {
  expect(checkApiUrl('https://api.example.com/')).toBe('https://api.example.com');
  expect(checkApiUrl('http://localhost:4000')).toBe('http://localhost:4000');
  for (const bad of ['', 'api.example.com', 'http://api.example.com', 'https://api.example.com/api/v1', 'https://a:b@api.example.com', 'javascript:alert(1)']) {
    expect(() => checkApiUrl(bad), bad).toThrow();
  }
});

test('the next class is suggested only when it is clear', () => {
  const make = (level, name, section = '') => ({ id: `${name}${section}`, level, name, section });
  const all = [
    make('nursery', 'Nursery 2'), make('primary', 'Primary 1'), make('primary', 'Primary 5'), make('primary', 'Primary 6'),
    make('jss', 'JSS 1', 'A'), make('jss', 'JSS 1', 'B'), make('jss', 'JSS 2', 'A'), make('jss', 'JSS 2', 'B'),
    make('ss', 'SS 3', 'Gold'), make('nursery', 'Reception'),
  ];
  const next = (name, section = '', classes = all) => suggestNext(all.find((c) => c.name === name && c.section === section), classes);
  expect(next('Nursery 2')).toBe('Primary 1');
  expect(next('Primary 5')).toBe('Primary 6');
  expect(next('JSS 1', 'B')).toBe('JSS 2B');
  expect(next('SS 3', 'Gold')).toBe('graduate');
  expect(next('Primary 6')).toBe(''); // two JSS 1 sections, so the admin decides
  expect(next('Primary 1')).toBe(''); // no Primary 2, and too early to leave
  expect(next('JSS 2', 'A')).toBe('');
  expect(next('Reception')).toBe('');
  expect(next('Primary 5', '', [make('primary', 'Primary 5')])).toBe('');
  expect(next('Primary 6', '', all.filter((c) => c.level === 'primary'))).toBe('graduate');
});
