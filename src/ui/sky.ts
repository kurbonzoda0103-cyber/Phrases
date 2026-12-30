// Рисование «неба» на canvas: мягкие огоньки-фразы, тонкие связи внутри колоды и медленно плывущие пятна света.
import { type Sky, type Star } from './skyModel';
import { currentTheme, type Theme } from './theme';

export interface SkyOptions {
  reduced: boolean; // пользователь отключил анимации — рисуем один спокойный кадр
  onPick: (star: Star | null) => void;
}

interface Palette {
  fresh: number[]; // новая фраза
  known: number[]; // выученная
  due: number[]; // пора повторить
  glow: number; // сила свечения вокруг огонька
  clouds: Array<{ c: number[]; a: number; x: number; y: number; r: number }>; // большие пятна света на фоне
}

const PALETTE: Record<Theme, Palette> = {
  light: {
    fresh: [176, 178, 222],
    known: [112, 106, 208],
    due: [255, 122, 104],
    glow: 0.3,
    clouds: [
      { c: [255, 222, 210], a: 0.75, x: 0.9, y: 0.1, r: 0.6 },
      { c: [196, 200, 255], a: 0.6, x: 0.08, y: 0.4, r: 0.62 },
      { c: [255, 200, 220], a: 0.5, x: 0.7, y: 0.9, r: 0.62 },
    ],
  },
  dark: {
    fresh: [134, 130, 184],
    known: [222, 216, 255],
    due: [255, 171, 143],
    glow: 0.42,
    clouds: [
      { c: [214, 120, 130], a: 0.2, x: 0.85, y: 0.12, r: 0.6 },
      { c: [104, 104, 200], a: 0.26, x: 0.08, y: 0.4, r: 0.62 },
      { c: [160, 96, 170], a: 0.2, x: 0.7, y: 0.92, r: 0.62 },
    ],
  },
};

const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** Огоньки крупнее точек: их легко разглядеть и нажать. */
const radius = (s: Star) => 2.4 + s.r * 1.5;

export function mountSky(canvas: HTMLCanvasElement, sky: Sky, opts: SkyOptions): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let w = 0,
    h = 0,
    dpr = 1;
  let raf = 0;
  let selected: Star | null = null;
  let running = true;
  const start = performance.now();

  function resize(): void {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = Math.max(1, Math.round(rect.width));
    h = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!running || opts.reduced) frame(performance.now());
  }

  // Небо медленно дрейфует: положение огоньков = их место + небольшое круговое смещение.
  const pos = (s: { x: number; y: number }, t: number, depth: number) => ({
    x: s.x * w + Math.sin(t / 9000 + s.y * 4) * 6 * depth,
    y: s.y * h + Math.cos(t / 11000 + s.x * 4) * 5 * depth,
  });

  function frame(now: number): void {
    const t = opts.reduced ? 0 : now - start;
    ctx!.clearRect(0, 0, w, h);

    const pal = PALETTE[currentTheme()];
    const spot = (x: number, y: number, r: number, c: number[], a: number) => {
      const g = ctx!.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(c, a));
      g.addColorStop(1, rgba(c, 0));
      ctx!.fillStyle = g;
      ctx!.fillRect(x - r, y - r, r * 2, r * 2);
    };

    const size = Math.max(w, h);
    pal.clouds.forEach((k, i) => {
      const x = (k.x + 0.07 * Math.sin(t / 14000 + i * 2)) * w;
      const y = (k.y + 0.05 * Math.cos(t / 17000 + i * 2)) * h;
      spot(x, y, k.r * size, k.c, k.a);
    });

    // Огоньки одной колоды — еле заметные связи.
    ctx!.lineWidth = 1;
    for (const [i, j] of sky.lines) {
      const a = sky.stars[i], b = sky.stars[j];
      const pa = pos(a, t, 1), pb = pos(b, t, 1);
      ctx!.strokeStyle = rgba(pal.known, 0.07 + Math.min(a.level, b.level) * 0.1);
      ctx!.beginPath();
      ctx!.moveTo(pa.x, pa.y);
      ctx!.lineTo(pb.x, pb.y);
      ctx!.stroke();
    }

    for (const s of sky.stars) {
      const p = pos(s, t, 1);
      const pulse = opts.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t / 1600 + s.phase);
      const base = s.due ? pal.due : mix(pal.fresh, pal.known, s.level);
      const r = radius(s) * (s.due ? 1 + 0.12 * pulse : 1);
      spot(p.x, p.y, r * (s.due ? 4 + pulse : 3.4), base, pal.glow * (s.due ? 1.2 : 0.6 + 0.6 * s.level));
      ctx!.fillStyle = rgba(base, s.due ? 0.95 : 0.7 + 0.3 * s.level);
      ctx!.beginPath();
      ctx!.arc(p.x, p.y, r, 0, 6.2832);
      ctx!.fill();
    }

    if (selected) {
      const p = pos(selected, t, 1);
      ctx!.strokeStyle = rgba(pal.known, 0.7);
      ctx!.lineWidth = 1.5;
      ctx!.beginPath();
      ctx!.arc(p.x, p.y, radius(selected) + 8 + (opts.reduced ? 0 : 1.5 * Math.sin(t / 400)), 0, 6.2832);
      ctx!.stroke();
    }
  }

  function loop(now: number): void {
    if (!running) return;
    frame(now);
    raf = requestAnimationFrame(loop);
  }

  function pick(ev: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const t = opts.reduced ? 0 : performance.now() - start;
    let best: Star | null = null;
    let bestD = 34; // палец толстый: берём огонёк в радиусе ~34 px
    for (const s of sky.stars) {
      const p = pos(s, t, 1);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    selected = best;
    opts.onPick(best);
    if (opts.reduced) frame(performance.now());
  }

  const onVisibility = () => {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(raf);
    } else if (!running && !opts.reduced) {
      running = true;
      raf = requestAnimationFrame(loop);
    }
  };

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  canvas.addEventListener('pointerup', pick);
  document.addEventListener('visibilitychange', onVisibility);
  const onTheme = () => frame(performance.now());
  window.addEventListener('themechange', onTheme);
  resize();
  if (opts.reduced) frame(performance.now());
  else raf = requestAnimationFrame(loop);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    canvas.removeEventListener('pointerup', pick);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('themechange', onTheme);
  };
}
