import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '../src/db/db';
import { addPhrases, deleteDecks, deletePhrases, getAudio, listCards, listPhrases, saveAudio } from '../src/db/repo';

beforeEach(async () => {
  await closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
});

describe('удаление нескольких фраз и колод', () => {
  it('удаляет выбранные фразы вместе с карточками и звуком, остальные не трогает', async () => {
    const [a, b, c] = await addPhrases([
      { en: 'One', ru: 'Один' },
      { en: 'Two', ru: 'Два' },
      { en: 'Three', ru: 'Три' },
    ]);
    await saveAudio(a.id, 'en', new File([new Uint8Array([1])], 'a.mp3', { type: 'audio/mpeg' }));
    expect(await deletePhrases([a.id, b.id])).toBe(2);
    expect((await listPhrases()).map((p) => p.id)).toEqual([c.id]);
    expect((await listCards()).every((x) => x.phraseId === c.id)).toBe(true);
    expect(await getAudio(a.id, 'en')).toBeUndefined();
  });

  it('удаляет колоды целиком', async () => {
    await addPhrases([
      { en: 'a1', ru: 'а1', deck: 'A' },
      { en: 'a2', ru: 'а2', deck: 'A' },
      { en: 'b1', ru: 'б1', deck: 'B' },
      { en: 'c1', ru: 'в1', deck: 'C' },
    ]);
    expect(await deleteDecks(['A', 'B'])).toBe(3);
    const left = await listPhrases();
    expect(left.map((p) => p.deck)).toEqual(['C']);
    expect((await listCards()).length).toBe(2); // две стороны оставшейся фразы
  });

  it('пустой выбор ничего не делает', async () => {
    await addPhrases([{ en: 'x', ru: 'икс' }]);
    expect(await deletePhrases([])).toBe(0);
    expect(await deleteDecks(['нет такой'])).toBe(0);
    expect(await listPhrases()).toHaveLength(1);
  });
});
