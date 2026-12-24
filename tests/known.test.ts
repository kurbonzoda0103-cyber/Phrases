import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { cardsFor } from '../src/db/repo';
import { parseBackup } from '../src/backup/backup';
import { review } from '../src/srs/scheduler';
import { todayQueue } from '../src/ui/home';
import { buildSky } from '../src/ui/skyModel';
import type { Phrase } from '../src/types';

vi.mock('../src/speech/player', () => ({ playSide: vi.fn(), unlockAudio: vi.fn(), stopAll: vi.fn() })); // звука в тестах нет

const phrase = (id: string, known?: boolean): Phrase => ({ id, en: id, ru: id, example: '', deck: 'A', createdAt: Date.now(), known });

it('«уже знаю»: фразы нет ни в новых, ни в повторениях, ни в «Повторить ещё»', () => {
  const ps = [phrase('a', true), phrase('b')];
  const fresh = ps.flatMap((p) => cardsFor(p.id));
  expect(new Set(todayQueue(ps, fresh).fresh.map((c) => c.phraseId))).toEqual(new Set(['b']));

  const old = new Date(Date.now() - 30 * 86400000);
  const due = fresh.map((c) => ({ ...c, fsrs: review(c.fsrs, 'easy', old) }));
  expect(new Set(todayQueue(ps, due).due.map((c) => c.phraseId))).toEqual(new Set(['b']));
  expect(buildSky(ps, due).stars.map((s) => s.due)).toEqual([false, true]);

  const later = fresh.map((c) => ({ ...c, fsrs: review(c.fsrs, 'easy', new Date()) }));
  expect(new Set(todayQueue(ps, later, true).due.map((c) => c.phraseId))).toEqual(new Set(['b']));
  // отметку сняли — фраза снова приходит, прогресс прежний
  expect(todayQueue([phrase('a')], due.filter((c) => c.phraseId === 'a')).due).toHaveLength(2);
});

it('отметка сохраняется в файле данных', () => {
  const file = { format: 'phrases-backup', version: 1, exportedAt: '', phrases: [phrase('a', true)], cards: [], audio: [], settings: null };
  expect(parseBackup(JSON.stringify(file)).phrases[0].known).toBe(true);
});
