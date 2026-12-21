// Рисование «неба» на canvas: звёзды-фразы, созвездия колод, мерцание, редкая падающая звезда.
import { mulberry32, type Sky, type Star } from './skyModel';

export interface SkyOptions {
  reduced: boolean; // пользователь отключил анимации — рисуем один спокойный кадр
  onPick: (star: Star | null) => void;
}

const MOON = [232, 236, 255];
const FRESH = [120, 132, 178];
const EMBER = [255, 179, 92];

const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

interface Dust {
  x: number;
  y: number;
  r: number;
  a: number;
  ph: number;
}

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

  // Фоновая звёздная пыль: просто для глубины, к фразам отношения не имеет.
  const rnd = mulberry32(20261221);
  const dust: Dust[] = Array.from({ length: 90 }, () => ({
    x: rnd(),
    y: rnd(),
    r: 0.3 + rnd() * 0.7,
    a: 0.12 + rnd() * 0.35,
    ph: rnd() * 6.28,
  }));

  // Падающая звезда: раз в 15–30 секунд, быстро и тихо.
  let meteor: { x: number; y: number; vx: number; vy: number; t: number } | null = null;
  let nextMeteor = 9000 + rnd() * 9000;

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

  // Небо медленно дрейфует: положение звёзд = их место + небольшое круговое смещение.
  const pos = (s: { x: number; y: number }, t: number, depth: number) => ({
    x: s.x * w + Math.sin(t / 9000 + s.y * 4) * 6 * depth,
    y: s.y * h + Math.cos(t / 11000 + s.x * 4) * 5 * depth,
  });

  function frame(now: number): void {
    const t = opts.reduced ? 0 : now - start;
    ctx!.clearRect(0, 0, w, h);

    for (const d of dust) {
      const tw = opts.reduced ? 1 : 0.65 + 0.35 * Math.sin(t / 1400 + d.ph);
      ctx!.fillStyle = rgba(MOON, d.a * tw);
      const p = pos(d, t, 0.4);
      ctx!.beginPath();
      ctx!.arc(p.x, p.y, d.r, 0, 6.2832);
      ctx!.fill();
    }

    // Созвездия — еле заметные линии.
    ctx!.lineWidth = 0.6;
    for (const [i, j] of sky.lines) {
      const a = sky.stars[i], b = sky.stars[j];
      const pa = pos(a, t, 1), pb = pos(b, t, 1);
      const glow = Math.min(a.level, b.level);
      ctx!.strokeStyle = rgba(MOON, 0.05 + glow * 0.12);
      ctx!.beginPath();
      ctx!.moveTo(pa.x, pa.y);
      ctx!.lineTo(pb.x, pb.y);
      ctx!.stroke();
    }

    for (const s of sky.stars) {
      const p = pos(s, t, 1);
      const pulse = opts.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t / 900 + s.phase);
      const base = s.due ? EMBER : mix(FRESH, MOON, s.level);
      const bright = s.due ? 0.75 + 0.25 * pulse : 0.55 + 0.45 * s.level + 0.1 * pulse;
      const glowR = s.r * (s.due ? 7 + 2 * pulse : 5 + s.level * 3);
      const g = ctx!.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
      g.addColorStop(0, rgba(base, 0.55 * bright));
      g.addColorStop(1, rgba(base, 0));
      ctx!.fillStyle = g;
      ctx!.beginPath();
      ctx!.arc(p.x, p.y, glowR, 0, 6.2832);
      ctx!.fill();
      ctx!.fillStyle = rgba(base, Math.min(1, bright + 0.15));
      ctx!.beginPath();
      ctx!.arc(p.x, p.y, s.r * (s.due ? 1 + 0.15 * pulse : 1), 0, 6.2832);
      ctx!.fill();
    }

    if (selected) {
      const p = pos(selected, t, 1);
      ctx!.strokeStyle = rgba(MOON, 0.7);
      ctx!.lineWidth = 1;
      ctx!.beginPath();
      ctx!.arc(p.x, p.y, selected.r + 9 + (opts.reduced ? 0 : 1.5 * Math.sin(t / 400)), 0, 6.2832);
      ctx!.stroke();
    }

    if (!opts.reduced) {
      if (!meteor && t > nextMeteor) {
        const fromLeft = rnd() > 0.5;
        meteor = { x: fromLeft ? rnd() * w * 0.5 : w * (0.5 + rnd() * 0.5), y: rnd() * h * 0.35, vx: (fromLeft ? 1 : -1) * (5 + rnd() * 3), vy: 2.2 + rnd() * 1.6, t: 0 };
        nextMeteor = t + 15000 + rnd() * 15000;
      }
      if (meteor) {
        meteor.t += 1;
        meteor.x += meteor.vx;
        meteor.y += meteor.vy;
        const life = 1 - meteor.t / 55;
        if (life <= 0) meteor = null;
        else {
          const g = ctx!.createLinearGradient(meteor.x, meteor.y, meteor.x - meteor.vx * 9, meteor.y - meteor.vy * 9);
          g.addColorStop(0, rgba(MOON, 0.9 * life));
          g.addColorStop(1, rgba(MOON, 0));
          ctx!.strokeStyle = g;
          ctx!.lineWidth = 1.4;
          ctx!.beginPath();
          ctx!.moveTo(meteor.x, meteor.y);
          ctx!.lineTo(meteor.x - meteor.vx * 9, meteor.y - meteor.vy * 9);
          ctx!.stroke();
        }
      }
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
    let bestD = 34; // палец толстый: берём звезду в радиусе ~34 px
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
  resize();
  if (opts.reduced) frame(performance.now());
  else raf = requestAnimationFrame(loop);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    canvas.removeEventListener('pointerup', pick);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
