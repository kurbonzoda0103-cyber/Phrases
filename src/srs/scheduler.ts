import { t } from '../i18n';
// Интервалы считает готовая библиотека ts-fsrs. Здесь только тонкая обёртка.
import { createEmptyCard, fsrs, Rating, State, type Card, type Grade as FsrsGrade } from 'ts-fsrs';
import type { CardRec, FsrsData } from '../types';

export type Grade = 'again' | 'hard' | 'good' | 'easy';
export const GRADES: Grade[] = ['again', 'hard', 'good', 'easy'];

const RATING: Record<Grade, FsrsGrade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

// Без «размытия» интервалов: предсказуемо и легко тестировать.
const scheduler = fsrs({ enable_fuzz: false });

export function toFsrs(c: Card): FsrsData {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduled_days: c.scheduled_days,
    reps: c.reps,
    lapses: c.lapses,
    learning_steps: c.learning_steps,
    state: c.state,
    last_review: c.last_review ? c.last_review.getTime() : null,
  };
}

export function fromFsrs(d: FsrsData): Card {
  return {
    due: new Date(d.due),
    stability: d.stability,
    difficulty: d.difficulty,
    scheduled_days: d.scheduled_days,
    reps: d.reps,
    lapses: d.lapses,
    learning_steps: d.learning_steps,
    state: d.state as State,
    last_review: d.last_review === null ? undefined : new Date(d.last_review),
  };
}

export function newFsrsData(now = new Date()): FsrsData {
  return toFsrs(createEmptyCard(now));
}

export function isNew(c: { fsrs: FsrsData }): boolean {
  return c.fsrs.state === State.New;
}

/** Оценить карточку; возвращает новое состояние (исходная карточка не меняется). */
export function review(card: FsrsData, grade: Grade, now = new Date()): FsrsData {
  return toFsrs(scheduler.next(fromFsrs(card), now, RATING[grade]).card);
}

/** Через сколько будет следующий показ, для подписи на кнопках: «10 мин», «3 дн». */
export function previewIntervals(card: FsrsData, now = new Date()): Record<Grade, string> {
  const out = {} as Record<Grade, string>;
  for (const g of GRADES) out[g] = formatInterval(review(card, g, now).due - now.getTime());
  return out;
}

export function formatInterval(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return t('{n} мин', { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return t('{n} ч', { n: h });
  const d = Math.round(h / 24);
  if (d < 30) return t('{n} дн', { n: d });
  const mo = Math.round(d / 30);
  if (mo < 12) return t('{n} мес', { n: mo });
  return t('{n} г', { n: Math.round((d / 365) * 10) / 10 });
}

function endOfDay(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - 1;
}

/** Карточка пора к показу: учебные — по времени, «взрослые» — если срок сегодня. */
export function isDue(c: CardRec, now = new Date()): boolean {
  const s = c.fsrs.state;
  if (s === State.New) return false;
  const limit = s === State.Review ? endOfDay(now) : now.getTime();
  return c.fsrs.due <= limit;
}

export function todayKey(now = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

export interface QueueOptions {
  directions: Array<'en-ru' | 'ru-en'>;
  limit: number; // сколько слов (фраз) показать: повторения и новые вместе
  aheadLimit?: number; // если слов на сегодня меньше — до скольких добрать «наперёд» (ближайшие по сроку)
  done?: Set<string>; // фразы, которые сегодня уже были
  extra?: boolean; // «Повторить ещё»: сегодняшние фразы тоже можно, но в последнюю очередь
  phraseDeck?: Map<string, string>; // колода каждой фразы: чтобы ни одна колода не оставалась без очереди
  phraseIds?: Set<string> | null; // фильтр по колоде
  now?: Date;
  random?: () => number;
}

export interface Queue {
  due: CardRec[];
  fresh: CardRec[];
}

/** Поочерёдно по одной карточке из каждой колоды (порядок внутри колоды сохраняется). */
function interleave(cards: CardRec[], deckOf?: Map<string, string>): CardRec[] {
  if (!deckOf) return cards;
  const groups = new Map<string, CardRec[]>();
  for (const c of cards) {
    const d = deckOf.get(c.phraseId) ?? '';
    const g = groups.get(d);
    if (g) g.push(c);
    else groups.set(d, [c]);
  }
  if (groups.size < 2) return cards;
  const lists = [...groups.values()];
  const out: CardRec[] = [];
  for (let i = 0; out.length < cards.length; i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/** Сколько дней от одного ключа дня (ГГГГ-ММ-ДД) до другого. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000) || 0;
}

/**
 * Собрать очередь на сегодня: не больше limit слов — сначала повторения (самые просроченные первыми), потом новые,
 * потом «наперёд». Слово за день приходит одной стороной: вторая сторона — в другой день.
 * Сверх limit идут только слова, которые сегодня уже были и ещё не запомнились («Снова», а занятие закрыли).
 */
export function buildQueue(cards: CardRec[], phraseCreated: Map<string, number>, o: QueueOptions): Queue {
  const now = o.now ?? new Date();
  const rnd = o.random ?? Math.random;
  const isDone = (c: CardRec): boolean => !!o.done?.has(c.phraseId);
  const created = (c: CardRec): number => phraseCreated.get(c.phraseId) ?? 0;
  const byDue = (a: CardRec, b: CardRec): number => a.fsrs.due - b.fsrs.due;
  const own = cards.filter((c) => o.directions.includes(c.dir) && (!o.phraseIds || o.phraseIds.has(c.phraseId)));

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const again = own
    .filter((c) => isDone(c) && c.fsrs.state !== State.Review && (c.fsrs.last_review ?? 0) >= startOfToday && isDue(c, now))
    .sort(byDue);
  const used = new Set(again.map((c) => c.phraseId));
  const pool = own.filter((c) => o.extra || !isDone(c));
  let picked = 0;
  /** Взять из списка по одной карточке на фразу, пока слов не станет max. */
  const take = (list: CardRec[], max: number): CardRec[] => {
    const out: CardRec[] = [];
    for (const c of [...list.filter((x) => !isDone(x)), ...list.filter(isDone)]) {
      if (picked >= max) break;
      if (used.has(c.phraseId)) continue;
      used.add(c.phraseId);
      picked++;
      out.push(c);
    }
    return out;
  };

  const due = take(pool.filter((c) => isDue(c, now)).sort(byDue), o.limit);
  // Из новых первыми — добавленные сегодня, дальше по порядку добавления.
  const old = (c: CardRec): number => (created(c) >= startOfToday ? 0 : 1);
  const news = pool.filter(isNew).sort((a, b) => old(a) - old(b) || created(a) - created(b));
  const fresh = take(interleave(news, o.phraseDeck), o.limit);
  for (let i = fresh.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
  }
  const later = pool.filter((c) => !isNew(c) && !isDue(c, now)).sort(byDue);
  const ahead = take(interleave(later, o.phraseDeck), Math.min(o.limit, o.aheadLimit ?? 0));
  return { due: [...again, ...due, ...ahead], fresh };
}
