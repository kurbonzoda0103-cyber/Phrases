// Рисует иконки приложения Echo без сторонних библиотек: тёмно-синее небо, янтарная звезда и расходящиеся
// кольца — как эхо. Запуск: node scripts/make-icons.mjs
// Создаёт: public/* (сайт, значок на экране домой, favicon) и native/android/icons/* (все размеры для APK,
// включая адаптивную иконку Android: передний слой + фон задаётся цветом).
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

const AMBER = [255, 179, 92];
const HOT = [255, 241, 214];
const MOON = [214, 224, 255];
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
  const r = Math.hypot(x, y);
  // слои складываем от нижнего к верхнему; premultiplied-накопление
  let R = 0, G = 0, B = 0, A = 0;
  const over = (c, a) => {
    if (a <= 0) return;
    const na = a + A * (1 - a);
    R = (c[0] * a + R * A * (1 - a)) / na;
    G = (c[1] * a + G * A * (1 - a)) / na;
    B = (c[2] * a + B * A * (1 - a)) / na;
    A = na;
  };

  if (bg) {
    const d = Math.hypot(u - 0.5, v - 0.46);
    over(mix([24, 36, 70], [7, 10, 20], clamp01(d / 0.75)), 1);
    // три тихие звёздочки для глубины
    for (const [sx, sy, sr] of [[0.2, 0.22, 0.006], [0.8, 0.3, 0.005], [0.72, 0.82, 0.006], [0.27, 0.76, 0.004]]) {
      const dd = Math.hypot(u - sx, v - sy);
      over(MOON, clamp01(1 - dd / sr) * 0.55);
    }
  }

  // эхо: кольца расходятся от звезды и гаснут
  const rings = [
    [0.165, 0.013, 0.85],
    [0.235, 0.012, 0.5],
    [0.305, 0.011, 0.26],
  ];
  for (const [rr, w, a] of rings) {
    const edge = Math.abs(r - rr);
    const soft = clamp01(1 - (edge - w / 2) / 0.006); // мягкий край для сглаживания
    over(AMBER, soft * a);
  }

  // свечение звезды
  over(AMBER, Math.exp(-Math.pow(r / 0.085, 2)) * 0.55);

  // звезда: вогнутый четырёхлучевой «блик» |x|^p + |y|^p <= R^p
  const p = 0.62;
  const R0 = 0.115;
  const val = Math.pow(Math.abs(x), p) + Math.pow(Math.abs(y), p);
  const lim = Math.pow(R0, p);
  const edge = (lim - val) / lim; // >0 внутри
  const inside = clamp01(edge / 0.06 + 0.5);
  if (inside > 0) {
    const core = clamp01(1 - r / 0.075);
    over(mix(AMBER, HOT, Math.pow(core, 0.7)), inside);
  }
  return [R, G, B, A];
}

const SS = 3; // сглаживание: 3×3 точек на пиксель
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
const full = { zoom: 1.45, bg: true };
write('public/icon-512.png', render(512, full));
write('public/icon-192.png', render(192, full));
write('public/apple-touch-icon.png', render(180, full));
write('public/favicon-48.png', render(48, { zoom: 1.7, bg: true }, 'squircle'));

writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<defs><radialGradient id="b" cx="50%" cy="46%" r="75%"><stop offset="0" stop-color="#182446"/><stop offset="1" stop-color="#070a14"/></radialGradient>
<radialGradient id="s" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff1d6"/><stop offset="1" stop-color="#ffb35c"/></radialGradient></defs>
<rect width="100" height="100" rx="22" fill="url(#b)"/>
<g fill="none" stroke="#ffb35c" stroke-width="2.6"><circle cx="50" cy="50" r="24" opacity=".85"/><circle cx="50" cy="50" r="34" opacity=".5"/><circle cx="50" cy="50" r="44" opacity=".25"/></g>
<path d="M50 29 Q52.5 47.5 71 50 Q52.5 52.5 50 71 Q47.5 52.5 29 50 Q47.5 47.5 50 29Z" fill="url(#s)"/>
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
  write(`${dir}/ic_launcher.png`, render(legacy, { zoom: 1.45, bg: true }, 'squircle'));
  write(`${dir}/ic_launcher_round.png`, render(legacy, { zoom: 1.45, bg: true }, 'round'));
  // Адаптивный слой 108dp: видна середина (~66%), рисунок держим внутри неё, фон — цвет из ic_launcher_background.xml
  write(`${dir}/ic_launcher_foreground.png`, render(layer, { zoom: 1.0, bg: false }));
}
console.log('Иконки созданы: public/ и native/android/icons/');
