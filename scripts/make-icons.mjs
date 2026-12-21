// Рисует иконки приложения (синий квадрат с белым «облачком речи») без сторонних библиотек.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BLUE = [37, 99, 235], WHITE = [255, 255, 255];
// Всё рисуем в «безопасной зоне» (центральные 70%), чтобы иконка подходила и как maskable.
function pixel(u, v) {
  const inBubble = (() => {
    const x0 = 0.24, x1 = 0.76, y0 = 0.27, y1 = 0.62, r = 0.07;
    const cx = Math.min(Math.max(u, x0 + r), x1 - r), cy = Math.min(Math.max(v, y0 + r), y1 - r);
    if (u >= x0 && u <= x1 && v >= y0 && v <= y1 && Math.hypot(u - cx, v - cy) <= r) return true;
    // хвостик: треугольник
    const ax = 0.34, ay = 0.60, bx = 0.5, by = 0.60, tx = 0.32, ty = 0.76;
    const d = (px, py, qx, qy, sx, sy) => (px - sx) * (qy - sy) - (qx - sx) * (py - sy);
    const d1 = d(u, v, ax, ay, bx, by), d2 = d(u, v, bx, by, tx, ty), d3 = d(u, v, tx, ty, ax, ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  })();
  const inLine = [0.4, 0.5].some((y) => Math.abs(v - (y + 0.0)) < 0.018 && u > 0.33 && u < (y === 0.4 ? 0.67 : 0.58));
  return inBubble && !inLine ? WHITE : inBubble ? BLUE : BLUE;
}

mkdirSync('public', { recursive: true });
writeFileSync('public/icon-192.png', png(192, pixel));
writeFileSync('public/icon-512.png', png(512, pixel));
writeFileSync('public/apple-touch-icon.png', png(180, pixel));
console.log('Иконки созданы в public/');
