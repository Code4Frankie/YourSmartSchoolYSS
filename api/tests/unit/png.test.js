import { crc32, deflateSync } from 'node:zlib';
import { cleanPng } from '../../src/utils/png.js';
import { makePng } from '../helpers/png.js';

test('only the dots are kept', () => {
  const secret = Buffer.from('tEXtPlace\0Lafia <script>');
  const extra = Buffer.alloc(8 + secret.length);
  extra.writeUInt32BE(secret.length - 4, 0);
  secret.copy(extra, 4);
  extra.writeUInt32BE(crc32(secret), 4 + secret.length);
  const plain = makePng(8, 8);
  const file = Buffer.concat([plain.subarray(0, 33), extra, plain.subarray(33), Buffer.from('PK more after the end')]);
  const clean = cleanPng(file);
  expect(clean.toString('latin1')).not.toMatch(/script|Lafia|PK more/);
  expect(cleanPng(clean).equals(clean)).toBe(true);
});

test('anything else is refused, and quickly', () => {
  const bad = [
    Buffer.alloc(0), Buffer.from('GIF89a'), Buffer.from('<svg onload=alert(1)>'), makePng(8, 8).subarray(0, 40), makePng(257, 8), makePng(8, 0),
    makePng(8, 8, { data: Buffer.from('not packed') }), makePng(8, 8, { data: deflateSync(Buffer.alloc(9)) }),
    makePng(8, 8, { data: deflateSync(Buffer.alloc(80_000_000)) }), // tiny when packed
    makePng(8, 8, { data: deflateSync(Buffer.alloc(8 * 33, 9)) }), // no such line filter
    makePng(8, 8, { kind: 3 }), makePng(8, 8, { interlace: 1 }),
  ];
  for (const file of bad) expect(() => cleanPng(file)).toThrow(/could not use that picture/);
});
