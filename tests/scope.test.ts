import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { patchSettings } from '../src/ui/ctx';
import { inScope } from '../src/ui/home';
import type { Phrase } from '../src/types';

vi.mock('../src/speech/player', () => ({ playSide: vi.fn(), unlockAudio: vi.fn(), stopAll: vi.fn() })); // звука в тестах нет

vi.stubGlobal('document', { documentElement: { dataset: {} } }); // страницы в тестах тоже нет

const phrase = (id: string, deck: string): Phrase => ({ id, en: id, ru: id, example: '', deck, createdAt: 0 });

it('небо: все колоды — все фразы, одна колода — только её, удалённая колода — снова все', async () => {
  const ps = [phrase('a', 'English'), phrase('b', 'Cyber'), phrase('c', 'Cyber')];
  const ids = () => inScope(ps).map((p) => p.id);
  expect(ids()).toEqual(['a', 'b', 'c']);
  await patchSettings({ deck: 'Cyber' });
  expect(ids()).toEqual(['b', 'c']);
  await patchSettings({ deck: 'Нет такой' });
  expect(ids()).toEqual(['a', 'b', 'c']);
});
