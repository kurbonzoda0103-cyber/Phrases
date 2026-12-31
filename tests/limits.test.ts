import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardsFor } from '../src/db/repo';
import { newFsrsData, review } from '../src/srs/scheduler';
import { DEFAULT_SETTINGS, type CardRec, type Phrase } from '../src/types';
import { patchSettings } from '../src/ui/ctx';
import { bumpDeckDay, todayQueue, wordsPerDay } from '../src/ui/home';

vi.mock('../src/speech/player', () => ({ playSide: vi.fn(), unlockAudio: vi.fn(), stopAll: vi.fn() })); // звука в тестах нет
vi.stubGlobal('document', { documentElement: { dataset: {} } });

const DAY = 86400000;
const NOW = new Date('2026-12-31T10:00:00');
const make = (deck: string, n: number): Phrase[] =>
  Array.from({ length: n }, (_, i) => ({ id: deck + i, en: 'e' + i, ru: 'r' + i, example: '', deck, createdAt: NOW.getTime() - 90 * DAY + i }));
const A = make('A', 50);
const B = make('B', 50);
const all = [...A, ...B];
/** Обе стороны каждой фразы, оценённые «Легко» столько дней назад. */
const reviewed = (ps: Phrase[], daysAgo: number): CardRec[] =>
  ps.flatMap((p) => cardsFor(p.id)).map((c) => ({ ...c, fsrs: review(newFsrsData(NOW), 'easy', new Date(NOW.getTime() - daysAgo * DAY)) }));
const list = (ps: Phrase[], cards: CardRec[], extra = false): CardRec[] => {
  const q = todayQueue(ps, cards, extra);
  return [...q.due, ...q.fresh];
};
const names = (cs: CardRec[]) => new Set(cs.map((c) => c.phraseId));

/** Пройти всю сегодняшнюю очередь, как на экране повторения. */
async function study(ps: Phrase[], cards: CardRec[], scope: string[], g: 'good' | 'easy' = 'easy'): Promise<number> {
  const todo = list(ps, cards);
  for (const c of todo) {
    cards[cards.findIndex((x) => x.id === c.id)] = { ...c, fsrs: review(c.fsrs, g, new Date()) };
    await patchSettings({ deckDays: bumpDeckDay(ps.find((p) => p.id === c.phraseId)!.deck, c.phraseId, scope) });
  }
  return todo.length;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  await patchSettings({ ...DEFAULT_SETTINGS, wordsPerDay: 12 });
});
afterEach(() => vi.useRealTimers());

describe('слов в день', () => {
  it('накопилось 100 фраз в обе стороны, выбрано 12 — приходит ровно 12 разных слов', async () => {
    const cards = reviewed(all, 60);
    for (const deck of ['A', 'B', '']) {
      await patchSettings({ deck });
      const q = list(all, cards);
      expect(q).toHaveLength(12);
      expect(names(q).size).toBe(12);
    }
  });

  it('прошёл 12 в одной колоде — в ней на сегодня всё, в другой свои 12', async () => {
    const cards = reviewed(all, 60);
    await patchSettings({ deck: 'A' });
    expect(await study(all, cards, ['A'])).toBe(12);
    expect(list(all, cards)).toHaveLength(0);
    await patchSettings({ deck: 'B' });
    expect(await study(all, cards, ['B'])).toBe(12);
    expect(list(all, cards)).toHaveLength(0);
    await patchSettings({ deck: '' });
    expect(list(all, cards)).toHaveLength(0);
  });

  it('каждый день по 12 — и через две недели приходит 12', async () => {
    const cards = reviewed(A, 60);
    await patchSettings({ deck: 'A' });
    for (let d = 0; d < 14; d++) {
      vi.setSystemTime(NOW.getTime() + d * DAY);
      expect(await study(A, cards, ['A'])).toBe(12);
    }
  });

  it('пропустил день — 24, позанимался — снова 12; так же во «Всех колодах»', async () => {
    for (const deck of ['A', '']) {
      vi.setSystemTime(NOW);
      const cards = reviewed(all, 60);
      const scope = deck ? [deck] : ['A', 'B'];
      await patchSettings({ deck, deckDays: {} });
      expect(await study(all, cards, scope)).toBe(12);
      vi.setSystemTime(NOW.getTime() + 2 * DAY);
      expect(await study(all, cards, scope)).toBe(24);
      vi.setSystemTime(NOW.getTime() + 3 * DAY);
      expect(list(all, cards)).toHaveLength(12);
    }
  });

  it('вышел посередине — остаток на сегодня не растёт', async () => {
    const cards = reviewed(A, 60);
    for (let i = 0; i < 5; i++) await patchSettings({ deckDays: bumpDeckDay('A', 'A' + i, ['A']) });
    expect(list(A, cards)).toHaveLength(7);
  });

  it('много фраз добавлено сегодня — всё равно 12', () => {
    const today = A.map((p) => ({ ...p, createdAt: NOW.getTime() }));
    expect(list(today, today.flatMap((p) => cardsFor(p.id)))).toHaveLength(12);
  });

  it('срок ни у чего не подошёл — 12 ближайших наперёд; после пропуска наперёд лишнего не берём', async () => {
    const cards = reviewed(A, 0);
    expect(list(A, cards)).toHaveLength(12);
    await patchSettings({ deckDays: { A: { date: '2026-12-28', k: 1, ids: [] } } });
    expect(list(A, cards)).toHaveLength(12);
  });

  it('норма пройдена — «Повторить ещё» даёт следующие 12, сегодняшние в последнюю очередь', async () => {
    const cards = reviewed(A, 60);
    await patchSettings({ deck: 'A' });
    const first = names(list(A, cards));
    await study(A, cards, ['A']);
    const more = list(A, cards, true);
    expect(more).toHaveLength(12);
    expect(more.some((c) => first.has(c.phraseId))).toBe(false);
  });

  it('«Снова» и закрыл занятие — слово вернётся сегодня же', async () => {
    const cards = reviewed(A, 60);
    await patchSettings({ deck: 'A' });
    const c = list(A, cards)[0];
    await study(A, cards, ['A']);
    cards[cards.findIndex((x) => x.id === c.id)] = { ...c, fsrs: review(c.fsrs, 'again', new Date()) };
    vi.setSystemTime(NOW.getTime() + 3600000);
    expect(list(A, cards).map((x) => x.id)).toEqual([c.id]);
  });

  it('число из старых настроек подхватывается само', async () => {
    const from = async (newPerDay: number, reviewsPerDay: number | null) => {
      await patchSettings({ wordsPerDay: null, newPerDay, reviewsPerDay });
      return wordsPerDay();
    };
    expect(await from(12, null)).toBe(12);
    expect(await from(8, 12)).toBe(12);
    expect(await from(12, 100)).toBe(12);
    expect(await from(0, null)).toBe(8);
    expect(await from(8, null)).toBe(8);
  });
});
