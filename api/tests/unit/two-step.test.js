import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { codeAt, findStep, seal, toBase32, unseal } from '../../src/utils/twoStep.js';

test('codes match the examples in RFC 6238', () => {
  const secret = Buffer.from('12345678901234567890');
  for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) {
    expect(codeAt(secret, Math.floor(seconds / 30))).toBe(code);
  }
  expect(toBase32(secret)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  const now = 1111111109_000;
  expect(findStep(secret, '081804', now + 30_000)).toBe(37037036);
  expect(findStep(secret, '081804', now + 90_000)).toBeNull();
});

test('a secret opens only for its own account and with the same JWT_SECRET', () => {
  const env = { jwtSecret: 'a'.repeat(32) };
  const sealed = seal(env, 'ada', Buffer.from('secret'));
  expect(sealed).not.toContain(Buffer.from('secret').toString('base64'));
  expect(String(unseal(env, 'ada', sealed))).toBe('secret');
  expect(unseal(env, 'bola', sealed)).toBeNull();
  expect(unseal({ jwtSecret: 'b'.repeat(32) }, 'ada', sealed)).toBeNull();
  expect(unseal(env, 'ada', '')).toBeNull();
});

test('the QR code can be read by a camera', () => {
  const qr = qrcode(0, 'M');
  const address = `otpauth://totp/YSS:someone%40school.test?secret=${'A'.repeat(32)}&issuer=YSS`;
  qr.addData(address);
  qr.make();
  const [n, scale] = [qr.getModuleCount() + 8, 4];
  const dots = new Uint8ClampedArray((n * scale) ** 2 * 4).fill(255);
  for (let y = 0; y < n * scale; y += 1) {
    for (let x = 0; x < n * scale; x += 1) {
      const [r, c] = [Math.floor(y / scale) - 4, Math.floor(x / scale) - 4];
      if (r >= 0 && c >= 0 && r < n - 8 && c < n - 8 && qr.isDark(r, c)) dots.fill(0, (y * n * scale + x) * 4, (y * n * scale + x) * 4 + 3);
    }
  }
  expect(jsQR(dots, n * scale, n * scale).data).toBe(address);
});
