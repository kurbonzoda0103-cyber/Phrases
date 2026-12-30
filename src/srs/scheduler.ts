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
  newLimit: number; // сколько новых фраз ещё можно начать сегодня (обе стороны фразы — это одна фраза)
  startedToday?: Set<string>; // фразы, уже начатые сегодня: их вторая сторона лимит не расходует
  reviewLimit?: number; // сколько повторений ещё можно показать сегодня (по умолчанию без ограничения)
  reviewsPerDay?: number; // дневной максимум повторений: если накопилось столько же или больше — новые не добавляем
  aheadLimit?: number; // если на сегодня пусто — сколько карточек взять «наперёд» (ближайшие по сроку)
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

/** Собрать очередь на сегодня: сначала повторения (по сроку), потом новые (перемешаны). */
export function buildQueue(cards: CardRec[], phraseCreated: Map<string, number>, o: QueueOptions): Queue {
  const now = o.now ?? new Date();
  const rnd = o.random ?? Math.random;
  const ok = (c: CardRec) =>
    o.directions.includes(c.dir) && (!o.phraseIds || o.phraseIds.has(c.phraseId));
  const dueAll = cards.filter((c) => ok(c) && isDue(c, now)).sort((a, b) => a.fsrs.due - b.fsrs.due); // самые просроченные первыми
  const due = o.reviewLimit === undefined ? dueAll : dueAll.slice(0, Math.max(0, o.reviewLimit));
  // Накопилось повторений на весь дневной максимум или больше — сначала разбираем их, новые не добавляем.
  const blocked = o.reviewsPerDay !== undefined && dueAll.length >= o.reviewsPerDay;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const newCards = blocked
    ? []
    : interleave(
        cards
          .filter((c) => ok(c) && isNew(c))
          .sort((a, b) => (phraseCreated.get(a.phraseId) ?? 0) - (phraseCreated.get(b.phraseId) ?? 0)),
        o.phraseDeck,
      );
  // Фразы, добавленные сегодня, доступны сегодня всегда — даже если дневной лимит новых уже выбран.
  const allowed = new Set<string>();
  for (const { phraseId } of newCards) {
    if (allowed.size >= o.newLimit) break;
    if (!o.startedToday?.has(phraseId)) allowed.add(phraseId);
  }
  const fresh = newCards.filter(
    ({ phraseId: id }) => allowed.has(id) || o.startedToday?.has(id) || (phraseCreated.get(id) ?? 0) >= startOfToday,
  );
  for (let i = fresh.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
  }
  // На сегодня ничего нет — берём наперёд те, что скоро придут по сроку, чтобы занятие было каждый день.
  if (due.length + fresh.length === 0 && (o.aheadLimit ?? 0) > 0) {
    const ahead = interleave(
      cards.filter((c) => ok(c) && !isNew(c) && !isDue(c, now)).sort((a, b) => a.fsrs.due - b.fsrs.due),
      o.phraseDeck,
    ).slice(0, o.aheadLimit);
    due.push(...ahead);
  }
  return { due, fresh };
}
