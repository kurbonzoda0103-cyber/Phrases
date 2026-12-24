import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { cardsFor } from '../src/db/repo';
import { review } from '../src/srs/scheduler';
import { hardQueue, HARD_LIMIT, todayQueue } from '../src/ui/home';
import type { Phrase } from '../src/types';

vi.mock('../src/speech/player', () => ({ playSide: vi.fn(), unlockAudio: vi.fn(), stopAll: vi.fn() })); // звука в тестах нет

const phrase = (id: string, o: Partial<Phrase> = {}): Phrase => ({ id, en: id, ru: id, example: '', deck: 'A', createdAt: Date.now(), ...o });
const reviewed = (id: string, daysAgo: number) =>
  cardsFor(id).map((c) => ({ ...c, fsrs: review(c.fsrs, 'easy', new Date(Date.now() - daysAgo * 86400000)) }));

it('трудные: из всех колод, не глядя на срок, без «уже знаю»', () => {
  const ps = [phrase('a', { hard: true }), phrase('b', { hard: true, deck: 'B' }), phrase('c'), phrase('d', { hard: true, known: true })];
  const cards = ps.flatMap((p) => reviewed(p.id, 0)); // срок у всех ещё не подошёл
  expect(new Set(hardQueue(ps, cards).map((c) => c.phraseId))).toEqual(new Set(['a', 'b']));
});

it('трудные: не больше 20 за раз, первыми давно не повторённые', () => {
  const ps = Array.from({ length: 15 }, (_, i) => phrase('p' + i, { hard: true }));
  const cards = ps.flatMap((p, i) => reviewed(p.id, i));
  const q = hardQueue(ps, cards);
  expect(q).toHaveLength(HARD_LIMIT);
  expect(q[0].phraseId).toBe('p14');
  expect(q.some((c) => c.phraseId === 'p0')).toBe(false);
});

it('пометка не меняет обычное повторение', () => {
  const cards = cardsFor('a');
  expect(todayQueue([phrase('a', { hard: true })], cards).fresh).toHaveLength(2);
});
