import { describe, expect, it } from 'vitest';
import {
  buildQueue,
  formatInterval,
  fromFsrs,
  isDue,
  newFsrsData,
  previewIntervals,
  review,
  todayKey,
} from '../src/srs/scheduler';
import type { CardRec } from '../src/types';

const T0 = new Date('2026-03-10T09:00:00');
const DAY = 86400000;

describe('интервалы (ts-fsrs)', () => {
  it('новая карточка: «Снова» показывает через минуты, «Легко» — через дни', () => {
    const c = newFsrsData(T0);
    const again = review(c, 'again', T0);
    const easy = review(c, 'easy', T0);
    expect(again.due - T0.getTime()).toBeLessThan(60 * 60000);
    expect(easy.due - T0.getTime()).toBeGreaterThanOrEqual(DAY);
  });

  it('чем лучше оценка, тем позже следующий показ', () => {
    const c = newFsrsData(T0);
    const d = (g: 'again' | 'hard' | 'good' | 'easy') => review(c, g, T0).due;
    expect(d('again')).toBeLessThanOrEqual(d('hard'));
    expect(d('hard')).toBeLessThanOrEqual(d('good'));
    expect(d('good')).toBeLessThan(d('easy'));
  });

  it('повторение «Хорошо» растит интервал', () => {
    let c = review(newFsrsData(T0), 'easy', T0); // сразу в режим повторения
    expect(c.state).toBe(2);
    const first = c.due - T0.getTime();
    const t1 = new Date(c.due);
    c = review(c, 'good', t1);
    expect(c.due - t1.getTime()).toBeGreaterThan(first);
    expect(c.reps).toBe(2);
  });

  it('«Снова» на зрелой карточке считается провалом', () => {
    const c = review(newFsrsData(T0), 'easy', T0);
    const after = review(c, 'again', new Date(c.due));
    expect(after.lapses).toBe(1);
  });

  it('состояние переживает сохранение (числа ↔ даты)', () => {
    const c = review(newFsrsData(T0), 'good', T0);
    const json = JSON.parse(JSON.stringify(c));
    expect(fromFsrs(json).due.getTime()).toBe(c.due);
    expect(review(json, 'good', new Date(c.due)).reps).toBe(2);
  });

  it('review не меняет исходную карточку', () => {
    const c = newFsrsData(T0);
    const copy = JSON.stringify(c);
    review(c, 'good', T0);
    expect(JSON.stringify(c)).toBe(copy);
  });

  it('подписи интервалов', () => {
    expect(formatInterval(10 * 60000)).toBe('10 мин');
    expect(formatInterval(3 * 3600000)).toBe('3 ч');
    expect(formatInterval(3 * DAY)).toBe('3 дн');
    expect(formatInterval(60 * DAY)).toBe('2 мес');
    const p = previewIntervals(newFsrsData(T0), T0);
    expect(Object.keys(p)).toEqual(['again', 'hard', 'good', 'easy']);
  });
});

function card(id: string, dir: 'en-ru' | 'ru-en', fs = newFsrsData(T0)): CardRec {
  return { id: `${id}:${dir}`, phraseId: id, dir, fsrs: fs };
}

describe('очередь на день', () => {
  const created = new Map(Array.from({ length: 12 }, (_, i) => [`p${i}`, i]));
  const news = Array.from({ length: 12 }, (_, i) => card(`p${i}`, 'en-ru'));

  it('лимит новых фраз', () => {
    const q = buildQueue(news, created, { directions: ['en-ru'], newLimit: 8, now: T0, random: () => 0.5 });
    expect(q.fresh).toHaveLength(8);
    expect(q.due).toHaveLength(0);
  });

  it('берёт самые старые новые фразы', () => {
    const q = buildQueue(news, created, { directions: ['en-ru'], newLimit: 3, now: T0 });
    expect(q.fresh.map((c) => c.phraseId).sort()).toEqual(['p0', 'p1', 'p2']);
  });

  it('фразы, добавленные сегодня, доступны сегодня сверх лимита новых', () => {
    const t0 = T0.getTime();
    const mk = new Map<string, number>([['old', t0 - 3 * DAY], ['n1', t0 - 1000], ['n2', t0 - 500]]);
    const cs = [card('old', 'en-ru'), card('n1', 'en-ru'), card('n2', 'en-ru')];
    const q = buildQueue(cs, mk, { directions: ['en-ru'], newLimit: 0, now: T0 });
    expect(q.fresh.map((c) => c.phraseId).sort()).toEqual(['n1', 'n2']);
  });

  it('если на сегодня пусто — берутся ближайшие по сроку наперёд', () => {
    const base = review(newFsrsData(T0), 'easy', T0);
    const mk = (id: string, days: number) => card(id, 'en-ru', { ...base, due: T0.getTime() + days * DAY });
    const cs = [mk('a', 7), mk('b', 3), mk('c', 9)];
    const q = buildQueue(cs, created, { directions: ['en-ru'], newLimit: 0, aheadLimit: 2, now: T0 });
    expect(q.due.map((c) => c.phraseId)).toEqual(['b', 'a']);
    const none = buildQueue(cs, created, { directions: ['en-ru'], newLimit: 0, aheadLimit: 0, now: T0 });
    expect(none.due).toHaveLength(0);
  });

  it('колоды чередуются: ни одна не остаётся без очереди', () => {
    const mk = new Map<string, number>([['e1', 1], ['e2', 2], ['e3', 3], ['c1', 4], ['c2', 5]]);
    const deck = new Map<string, string>([['e1', 'English'], ['e2', 'English'], ['e3', 'English'], ['c1', 'Cyber'], ['c2', 'Cyber']]);
    const cs = ['e1', 'e2', 'e3', 'c1', 'c2'].map((id) => card(id, 'en-ru'));
    const q = buildQueue(cs, mk, { directions: ['en-ru'], newLimit: 2, phraseDeck: deck, now: new Date('2026-03-12T09:00:00'), random: () => 0.9 });
    expect(q.fresh.map((c) => deck.get(c.phraseId)).sort()).toEqual(['Cyber', 'English']);
  });

  it('направления учитываются, прогресс у каждого свой', () => {
    const both = [card('p0', 'en-ru'), card('p0', 'ru-en')];
    const onlyRu = buildQueue(both, created, { directions: ['ru-en'], newLimit: 8, now: T0 });
    expect(onlyRu.fresh.map((c) => c.dir)).toEqual(['ru-en']);
    const reviewed = review(newFsrsData(T0), 'good', T0);
    const mixed = [card('p0', 'en-ru', reviewed), card('p0', 'ru-en')];
    const q = buildQueue(mixed, created, { directions: ['en-ru', 'ru-en'], newLimit: 8, now: new Date(reviewed.due) });
    expect(q.due.map((c) => c.dir)).toEqual(['en-ru']);
    expect(q.fresh.map((c) => c.dir)).toEqual(['ru-en']);
  });

  it('карточка в режиме повторения с сроком «сегодня» уже на сегодня; завтрашняя — нет', () => {
    const base = review(newFsrsData(T0), 'easy', T0);
    const today: CardRec = card('p0', 'en-ru', { ...base, due: new Date('2026-03-10T23:00:00').getTime() });
    const tomorrow: CardRec = card('p1', 'en-ru', { ...base, due: new Date('2026-03-11T08:00:00').getTime() });
    expect(isDue(today, T0)).toBe(true);
    expect(isDue(tomorrow, T0)).toBe(false);
  });

  it('фильтр по колоде', () => {
    const q = buildQueue(news, created, { directions: ['en-ru'], newLimit: 99, phraseIds: new Set(['p1']), now: T0 });
    expect(q.fresh.map((c) => c.phraseId)).toEqual(['p1']);
  });

  it('ключ дня', () => {
    expect(todayKey(new Date('2026-03-05T23:59:00'))).toBe('2026-03-05');
  });
});

describe('лимит повторений в день', () => {
  const mk = (id: string, due: number, state: number): CardRec => ({
    id,
    phraseId: id,
    dir: 'en-ru',
    fsrs: { ...newFsrsData(T0), state, due },
  });
  const created = (ids: string[]) => new Map(ids.map((i) => [i, 1]));
  const base = { directions: ['en-ru' as const], newLimit: 5, now: T0 };

  it('показывает не больше лимита, самые просроченные первыми', () => {
    const cards = [mk('c', T0.getTime() - 1 * DAY, 2), mk('a', T0.getTime() - 5 * DAY, 2), mk('b', T0.getTime() - 3 * DAY, 2)];
    const q = buildQueue(cards, created(['a', 'b', 'c']), { ...base, reviewLimit: 2 });
    expect(q.due.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('накопилось столько же, сколько лимит, или больше — новых нет', () => {
    const dues = Array.from({ length: 10 }, (_, i) => mk('d' + i, T0.getTime() - DAY, 2));
    const fresh = [mk('n1', 0, 0), mk('n2', 0, 0)];
    const ids = [...dues, ...fresh].map((c) => c.id);
    const at = buildQueue([...dues, ...fresh], created(ids), { ...base, reviewsPerDay: 10, reviewLimit: 10 });
    expect(at.fresh).toHaveLength(0);
    const below = buildQueue([...dues.slice(0, 9), ...fresh], created(ids), { ...base, reviewsPerDay: 10, reviewLimit: 10 });
    expect(below.fresh).toHaveLength(2);
  });

  it('без лимитов работает как раньше', () => {
    const cards = [mk('a', T0.getTime() - DAY, 2), mk('n', 0, 0)];
    const q = buildQueue(cards, created(['a', 'n']), base);
    expect(q.due).toHaveLength(1);
    expect(q.fresh).toHaveLength(1);
  });
});
