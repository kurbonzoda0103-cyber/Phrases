import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardsFor } from '../src/db/repo';
import { newFsrsData, review } from '../src/srs/scheduler';
import { DEFAULT_SETTINGS, type CardRec, type Phrase } from '../src/types';
import { getSettings, patchSettings } from '../src/ui/ctx';
import { bumpDeckToday, reviewsPerDay, todayQueue } from '../src/ui/home';

vi.mock('../src/speech/player', () => ({ playSide: vi.fn(), unlockAudio: vi.fn(), stopAll: vi.fn() })); // звука в тестах нет
vi.stubGlobal('document', { documentElement: { dataset: {} } });

const DAY = 86400000;
const phrases = Array.from(
  { length: 20 },
  (_, i): Phrase => ({ id: 'p' + i, en: 'e' + i, ru: 'r' + i, example: '', deck: 'A', createdAt: Date.now() - 5 * DAY + i }),
);
const names = (cs: CardRec[]) => new Set(cs.map((c) => c.phraseId));

beforeEach(() => patchSettings({ ...DEFAULT_SETTINGS }));

describe('дневные лимиты', () => {
  it('«8 новых фраз» — это 8 фраз в обе стороны, а не 8 карточек', () => {
    const q = todayQueue(phrases, phrases.flatMap((p) => cardsFor(p.id)));
    expect(names(q.fresh).size).toBe(8);
    expect(q.fresh).toHaveLength(16);
  });

  it('вторая сторона начатой фразы доступна и новой фразой не считается', async () => {
    const cards = phrases.flatMap((p) => cardsFor(p.id));
    for (let i = 0; i < 8; i++) {
      await patchSettings({ deckToday: bumpDeckToday('A', true, 'p' + i) });
      cards[i * 2] = { ...cards[i * 2], fsrs: review(newFsrsData(), 'easy', new Date()) };
    }
    const left = todayQueue(phrases, cards).fresh;
    expect(left).toHaveLength(8); // только вторые стороны тех же восьми фраз
    expect([...names(left)].sort()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']);
    await patchSettings({ deckToday: bumpDeckToday('A', true, 'p0') });
    expect(getSettings().deckToday.decks.A.n).toBe(8);
  });

  it('прошли все новые фразы (4 фразы = 8 карточек) — карточки наперёд сами не предлагаются', async () => {
    const few = phrases.slice(0, 4);
    const cards = few.flatMap((p) => cardsFor(p.id)).map((c) => ({ ...c, fsrs: review(c.fsrs, 'easy', new Date()) }));
    for (const p of few) await patchSettings({ deckToday: bumpDeckToday('A', true, p.id) });
    expect(todayQueue(few, cards)).toEqual({ due: [], fresh: [] });
    expect(todayQueue(few, cards, true).due.length).toBeGreaterThan(0); // а по «Повторить ещё» — есть
  });

  it('ноль новых фраз не отключает повторения', async () => {
    const past = new Date(Date.now() - 60 * DAY);
    const cards = phrases.flatMap((p) => cardsFor(p.id)).map((c) => ({ ...c, fsrs: review(c.fsrs, 'easy', past) }));
    await patchSettings({ newPerDay: 0 });
    expect(todayQueue(phrases, cards).due).toHaveLength(40);
    expect(todayQueue(phrases, phrases.flatMap((p) => cardsFor(p.id))).fresh).toHaveLength(0);
    expect(reviewsPerDay()).toBe(80);
    await patchSettings({ reviewsPerDay: 5 });
    expect(todayQueue(phrases, cards).due).toHaveLength(5); // свой лимит по-прежнему главнее
  });
});
