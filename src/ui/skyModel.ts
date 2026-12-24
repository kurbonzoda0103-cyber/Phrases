// «Небо»: каждая фраза — звезда. Яркость растёт по мере запоминания, звёзды на повторение горят тёплым светом,
// колоды соединены в созвездия. Здесь только расчёты (без рисования), чтобы их можно было проверять тестами.
import { isDue } from '../srs/scheduler';
import type { CardRec, Phrase } from '../types';

export interface Star {
  id: string;
  deck: string;
  x: number; // 0..1 по ширине неба
  y: number; // 0..1 по высоте неба
  level: number; // 0 — новая, 1 — крепко запомнена
  due: boolean; // пора повторить
  r: number; // радиус в пикселях
  phase: number; // сдвиг мерцания
}

export interface Sky {
  stars: Star[];
  lines: Array<[number, number]>; // пары индексов звёзд внутри одной колоды
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Насколько крепко запомнена фраза: 0..1 (по состоянию и «стабильности» её карточек в FSRS). */
export function phraseLevel(cards: CardRec[]): number {
  if (cards.length === 0) return 0;
  let sum = 0;
  for (const c of cards) {
    const f = c.fsrs;
    if (f.state === 0) sum += 0;
    else if (f.state === 2) sum += 0.3 + 0.7 * Math.min(1, f.stability / 40);
    else sum += 0.2; // учится или забыта и учится заново
  }
  return sum / cards.length;
}

/** Место звезды: одно и то же для одной фразы всегда; центр оставляем свободным для кнопки. */
export function starPosition(id: string): { x: number; y: number } {
  const rnd = mulberry32(hashStr(id));
  let x = 0,
    y = 0;
  for (let i = 0; i < 6; i++) {
    x = 0.04 + rnd() * 0.92;
    y = 0.05 + rnd() * 0.9;
    const dx = (x - 0.5) / 0.26;
    const dy = (y - 0.46) / 0.17;
    if (dx * dx + dy * dy > 1) break; // вне «поляны» вокруг кнопки
  }
  return { x, y };
}

const MAX_LINK = 0.3; // дальше этого расстояния звёзды в созвездие не соединяем
const MAX_LINES = 400;

/** Цепочка «ближайший сосед» внутри колоды — получается похоже на созвездие. */
export function constellation(stars: Star[], indices: number[]): Array<[number, number]> {
  const lines: Array<[number, number]> = [];
  const left = new Set(indices);
  while (left.size > 0) {
    let cur = [...left].sort((a, b) => stars[a].x - stars[b].x)[0];
    left.delete(cur);
    for (;;) {
      let best = -1;
      let bestD = MAX_LINK;
      for (const j of left) {
        const d = Math.hypot(stars[j].x - stars[cur].x, stars[j].y - stars[cur].y);
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      }
      if (best < 0) break;
      lines.push([cur, best]);
      left.delete(best);
      cur = best;
    }
  }
  return lines;
}

export function buildSky(phrases: Phrase[], cards: CardRec[], now = new Date()): Sky {
  const byPhrase = new Map<string, CardRec[]>();
  for (const c of cards) {
    const list = byPhrase.get(c.phraseId);
    if (list) list.push(c);
    else byPhrase.set(c.phraseId, [c]);
  }
  const stars: Star[] = phrases.map((p) => {
    const cs = byPhrase.get(p.id) ?? [];
    const level = p.known ? 1 : phraseLevel(cs); // «уже знаю» — самая яркая звезда
    const pos = starPosition(p.id);
    return {
      id: p.id,
      deck: p.deck,
      x: pos.x,
      y: pos.y,
      level,
      due: !p.known && cs.some((c) => isDue(c, now)),
      r: 1.1 + level * 2.1,
      phase: (hashStr(p.id + 'ph') % 6283) / 1000,
    };
  });
  const decks = new Map<string, number[]>();
  stars.forEach((s, i) => {
    const l = decks.get(s.deck);
    if (l) l.push(i);
    else decks.set(s.deck, [i]);
  });
  const lines: Array<[number, number]> = [];
  for (const idx of decks.values()) {
    if (idx.length < 2) continue;
    for (const l of constellation(stars, idx)) if (lines.length < MAX_LINES) lines.push(l);
  }
  return { stars, lines };
}

export interface DayDot {
  key: string;
  lit: boolean;
  today: boolean;
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Последние n дней (старые слева, сегодня справа): в какие из них вы занимались. */
export function lastDays(reviewDays: string[], today = new Date(), n = 7): DayDot[] {
  const set = new Set(reviewDays);
  const out: DayDot[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = dayKey(d);
    out.push({ key, lit: set.has(key), today: i === 0 });
  }
  return out;
}

/** Добавить день в список занятий (без повторов, храним последние 90). */
export function addReviewDay(days: string[], key: string): string[] {
  if (days.includes(key)) return days;
  return [...days, key].sort().slice(-90);
}

/** Через сколько миллисекунд загорится ближайшая звезда (если на сегодня повторять уже нечего). */
export function nextDueIn(cards: CardRec[], now = new Date()): number | null {
  let best: number | null = null;
  for (const c of cards) {
    if (c.fsrs.state === 0 || isDue(c, now)) continue;
    const d = c.fsrs.due - now.getTime();
    if (best === null || d < best) best = d;
  }
  return best;
}
