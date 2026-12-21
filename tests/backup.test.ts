import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '../src/db/db';
import { addPhrases, getAudio, listCards, listPhrases, loadSettings, saveAudio, saveCards, saveSettings } from '../src/db/repo';
import { BackupError, buildBackup, parseBackup, restoreBackup } from '../src/backup/backup';
import { review } from '../src/srs/scheduler';

beforeEach(async () => {
  await closeDb();
  (globalThis as any).indexedDB = new IDBFactory(); // чистая база для каждого теста
});

async function fill() {
  const [a, b] = await addPhrases([
    { en: 'Hello', ru: 'Привет', example: 'Hello, Anna!', deck: 'Тест' },
    { en: 'Thanks', ru: 'Спасибо' },
  ]);
  const cards = await listCards();
  const c = cards.find((x) => x.id === `${a.id}:en-ru`)!;
  c.fsrs = review(c.fsrs, 'good', new Date('2026-03-10T09:00:00'));
  await saveCards([c]);
  const bytes = new Uint8Array([1, 2, 3, 250, 251, 252, 0, 255]);
  await saveAudio(a.id, 'en', new File([bytes], 'hello.mp3', { type: 'audio/mpeg' }));
  const s = await loadSettings();
  await saveSettings({ ...s, newPerDay: 5, direction: 'ru-en' });
  return { a, b, progressed: c };
}

describe('резервная копия', () => {
  it('экспорт → очистка → импорт возвращает фразы, прогресс, аудио и настройки', async () => {
    const { a, progressed } = await fill();
    const json = JSON.stringify(await buildBackup());

    // «Новый телефон»: пустая база
    await closeDb();
    (globalThis as any).indexedDB = new IDBFactory();
    expect(await listPhrases()).toHaveLength(0);

    const res = await restoreBackup(parseBackup(json));
    expect(res).toEqual({ phrases: 2, cards: 4, audio: 1 });

    const phrases = await listPhrases();
    expect(phrases.find((p) => p.id === a.id)).toMatchObject({ en: 'Hello', ru: 'Привет', example: 'Hello, Anna!', deck: 'Тест' });

    const restored = (await listCards()).find((c) => c.id === progressed.id)!;
    expect(restored.fsrs).toEqual(progressed.fsrs); // прогресс на месте

    const audio = await getAudio(a.id, 'en');
    expect(audio?.name).toBe('hello.mp3');
    expect(audio?.type).toBe('audio/mpeg');
    expect(Array.from(new Uint8Array(await audio!.blob.arrayBuffer()))).toEqual([1, 2, 3, 250, 251, 252, 0, 255]);

    const s = await loadSettings();
    expect(s.newPerDay).toBe(5);
    expect(s.direction).toBe('ru-en');
  });

  it('импорт заменяет текущие данные', async () => {
    await fill();
    const json = JSON.stringify(await buildBackup());
    await addPhrases([{ en: 'Extra', ru: 'Лишнее' }]);
    expect(await listPhrases()).toHaveLength(3);
    await restoreBackup(parseBackup(json));
    expect(await listPhrases()).toHaveLength(2);
  });

  it('удаление фразы убирает её карточки и аудио', async () => {
    const { a } = await fill();
    const { deletePhrase } = await import('../src/db/repo');
    await deletePhrase(a.id);
    expect((await listCards()).every((c) => c.phraseId !== a.id)).toBe(true);
    expect(await getAudio(a.id, 'en')).toBeUndefined();
  });

  it('плохие файлы отклоняются понятной ошибкой и ничего не портят', async () => {
    await fill();
    expect(() => parseBackup('не json')).toThrow(BackupError);
    expect(() => parseBackup('{"format":"other"}')).toThrow(/не файл резервной копии/);
    expect(() => parseBackup(JSON.stringify({ format: 'phrases-backup', version: 99, phrases: [], cards: [], audio: [] }))).toThrow(/новой версией/);
    const bad = await buildBackup();
    bad.cards[0].phraseId = 'нет-такой';
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/повреждён/);
    expect(await listPhrases()).toHaveLength(2);
  });
});
