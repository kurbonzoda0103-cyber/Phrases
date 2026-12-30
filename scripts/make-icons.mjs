// Рисует иконки приложения Echo без сторонних библиотек: мягкий яркий переход цвета и три круга —
// фраза и её затихающее эхо. Запуск: node scripts/make-icons.mjs
// Создаёт: public/* (сайт, значок на экране домой, favicon) и native/android/icons/* (все размеры для APK,
// включая адаптивную иконку Android: передний слой; фон — такой же переход цвета в apk.yml).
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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** px: Uint8ClampedArray RGBA (не premultiplied), size x size. */
function encodePng(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(px.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Те же три цвета — в echo_icon_bg.xml (.github/workflows/apk.yml).
const PEACH = [255, 186, 140];
const ROSE = [255, 104, 138];
const VIOLET = [164, 134, 255];
const WHITE = [255, 252, 250];
// Круги слева направо: [сдвиг центра, непрозрачность]
const CIRCLES = [[0.115, 0.3], [0, 0.5], [-0.115, 1]];
const R = 0.175;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * Цвет точки (u, v в 0..1) в виде [r,g,b,a] (a 0..1, не premultiplied).
 * zoom: во сколько раз увеличить рисунок вокруг центра (для иконок без запаса по краям).
 * bg: рисовать ли фон (false — прозрачный слой для адаптивной иконки).
 */
function sample(u, v, { zoom, bg }) {
  const x = (u - 0.5) / zoom;
  const y = (v - 0.5) / zoom;
  // слои складываем от нижнего к верхнему; premultiplied-накопление
  let cr = 0, cg = 0, cb = 0, A = 0;
  const over = (c, a) => {
    if (a <= 0) return;
    const na = a + A * (1 - a);
    cr = (c[0] * a + cr * A * (1 - a)) / na;
    cg = (c[1] * a + cg * A * (1 - a)) / na;
    cb = (c[2] * a + cb * A * (1 - a)) / na;
    A = na;
  };

  if (bg) {
    const d = clamp01((u + v) / 2);
    over(mix(mix(PEACH, ROSE, d), mix(ROSE, VIOLET, d), d), 1); // плавно, без видимой границы посередине
  }
  for (const [dx, a] of CIRCLES) if (Math.hypot(x - dx, y) <= R) over(WHITE, a);
  return [cr, cg, cb, A];
}

const SS = 5; // сглаживание: 5×5 точек на пиксель
function render(size, opts, mask = 'none') {
  const px = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let pxx = 0; pxx < size; pxx++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (pxx + (sx + 0.5) / SS) / size;
          const v = (py + (sy + 0.5) / SS) / size;
          let m = 1;
          if (mask === 'round') m = Math.hypot(u - 0.5, v - 0.5) <= 0.5 ? 1 : 0;
          else if (mask === 'squircle') {
            const rad = 0.22;
            const cx = Math.min(Math.max(u, rad), 1 - rad), cy = Math.min(Math.max(v, rad), 1 - rad);
            m = Math.hypot(u - cx, v - cy) <= rad ? 1 : 0;
          }
          if (!m) continue;
          const [sr, sg, sb, sa] = sample(u, v, opts);
          r += sr * sa;
          g += sg * sa;
          b += sb * sa;
          a += sa;
        }
      }
      const o = (py * size + pxx) * 4;
      if (a > 0) {
        px[o] = r / a;
        px[o + 1] = g / a;
        px[o + 2] = b / a;
      }
      px[o + 3] = (a / (SS * SS)) * 255;
    }
  }
  return encodePng(size, px);
}

const write = (path, buf) => writeFileSync(path, buf);

// ---- сайт и экран «домой»: рисунок на всю площадь, содержимое внутри безопасной зоны (годится и как maskable)
mkdirSync('public', { recursive: true });
const full = { zoom: 1, bg: true };
write('public/icon-512.png', render(512, full));
write('public/icon-192.png', render(192, full));
write('public/apple-touch-icon.png', render(180, full));
write('public/favicon-48.png', render(48, { zoom: 1.2, bg: true }, 'squircle'));

writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffba8c"/><stop offset=".25" stop-color="#f69390"/><stop offset=".5" stop-color="#ea84a7"/><stop offset=".75" stop-color="#cc82cf"/><stop offset="1" stop-color="#a486ff"/></linearGradient></defs>
<rect width="100" height="100" rx="22" fill="url(#b)"/>
<g fill="#fffcfa"><circle cx="63.8" cy="50" r="21" opacity=".3"/><circle cx="50" cy="50" r="21" opacity=".5"/><circle cx="36.2" cy="50" r="21"/></g>
</svg>
`,
);

// ---- Android: старые иконки (со скруглением), круглые и передний слой адаптивной иконки
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(DENS)) {
  const dir = `native/android/icons/mipmap-${d}`;
  mkdirSync(dir, { recursive: true });
  const legacy = Math.round(48 * k);
  const layer = Math.round(108 * k);
  write(`${dir}/ic_launcher.png`, render(legacy, { zoom: 1, bg: true }, 'squircle'));
  write(`${dir}/ic_launcher_round.png`, render(legacy, { zoom: 1, bg: true }, 'round'));
  // Адаптивный слой 108dp: видна середина (~66%), рисунок держим внутри неё, фон — echo_icon_bg.xml
  write(`${dir}/ic_launcher_foreground.png`, render(layer, { zoom: 0.7, bg: false }));
}
console.log('Иконки созданы: public/ и native/android/icons/');
