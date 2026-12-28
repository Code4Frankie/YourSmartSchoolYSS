import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { badRequest } from './errors.js';

const START = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const MOST_SIDE = 256;
const refuse = () => badRequest('We could not use that picture. Choose a PNG or JPEG picture.', 'BAD_PICTURE');

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/**
 * Reads a small PNG and writes a new one from its dots alone. Whatever else
 * the file held (a hidden program, the place a photo was taken, text) is gone.
 * Only the plain kind that browsers make is accepted.
 */
export function cleanPng(file) {
  try {
    if (!file.subarray(0, 8).equals(START)) throw refuse();
    let head = null;
    const parts = [];
    for (let at = 8; at < file.length;) {
      const length = file.readUInt32BE(at);
      const type = file.toString('latin1', at + 4, at + 8);
      const data = file.subarray(at + 8, at + 8 + length);
      if (data.length !== length) throw refuse();
      if (type === 'IHDR') head = data;
      if (type === 'IDAT') parts.push(data);
      if (type === 'IEND') break;
      at += length + 12;
    }
    const [width, height] = [head.readUInt32BE(0), head.readUInt32BE(4)];
    const channels = { 2: 3, 6: 4 }[head[9]];
    if (!width || !height || width > MOST_SIDE || height > MOST_SIDE || head[8] !== 8 || !channels || head[10] || head[11] || head[12]) throw refuse();
    const line = width * channels + 1;
    const dots = inflateSync(Buffer.concat(parts), { maxOutputLength: line * height });
    if (dots.length !== line * height) throw refuse();
    for (let y = 0; y < height; y += 1) if (dots[y * line] > 4) throw refuse();
    return Buffer.concat([START, chunk('IHDR', head.subarray(0, 13)), chunk('IDAT', deflateSync(dots, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  } catch {
    throw refuse();
  }
}
