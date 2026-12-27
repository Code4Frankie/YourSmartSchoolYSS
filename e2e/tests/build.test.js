import { expect, test } from '@playwright/test';
import { checkApiUrl } from '../../web/configure.mjs';

test('the build accepts only a plain, secure API address', () => {
  expect(checkApiUrl('https://api.example.com/')).toBe('https://api.example.com');
  expect(checkApiUrl('http://localhost:4000')).toBe('http://localhost:4000');
  for (const bad of ['', 'api.example.com', 'http://api.example.com', 'https://api.example.com/api/v1', 'https://a:b@api.example.com', 'javascript:alert(1)']) {
    expect(() => checkApiUrl(bad), bad).toThrow();
  }
});
