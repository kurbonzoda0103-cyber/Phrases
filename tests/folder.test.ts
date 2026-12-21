import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '../src/db/db';
import { addPhrases, getAudio, listCards, listPhrases, saveAudio, saveCards } from '../src/db/repo';
import { review } from '../src/srs/scheduler';
import {
  DATA_FILE,
  chooseFolder,
  configureFolderStore,
  flush,
  getMeta,
  inspectFolder,
  loadFromFolder,
  markDirty,
  memoryMeta,
  saveToFolder,
  startupSync,
  type FolderBackend,
} from '../src/storage/folderStore';

/** «Папка на телефоне» в памяти. */
function fakeFolder(opts: { access?: boolean } = {}) {
  const files = new Map<string, string>();
  let access = opts.access ?? true;
  const backend: FolderBackend = {
    pick: async () => ({ uri: 'content://tree/Frazy', name: 'Фразы' }),
    check: async () => ({ access, name: 'Фразы' }),
    read: async (_u, name) => files.get(name) ?? null,
    write: async (_u, name, data) => {
      if (!access) throw new Error('no-access');
      files.set(name, data);
    },
  };
  return { backend, files, setAccess: (v: boolean) => (access = v) };
}

async function freshApp() {
  await closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
}

beforeEach(async () => {
  await freshApp();
  configureFolderStore(null, memoryMeta());
});

describe('хранение данных в папке', () => {
  it('без папки (обычный браузер) ничего не делает', async () => {
    expect(await startupSync()).toBe('disabled');
    await addPhrases([{ en: 'Hi', ru: 'Привет' }]); // markDirty не падает
  });

  it('первый запуск просит выбрать папку', async () => {
    configureFolderStore(fakeFolder().backend, memoryMeta());
    expect(await startupSync()).toBe('need-folder');
  });

  it('после выбора папки данные записываются в файл phrases-data.json', async () => {
    const f = fakeFolder();
    configureFolderStore(f.backend, memoryMeta());
    await addPhrases([{ en: 'Hello', ru: 'Привет', deck: 'Тест' }]);
    await chooseFolder();
    expect(await inspectFolder()).toBeNull(); // в новой папке пусто
    await saveToFolder();
    const saved = JSON.parse(f.files.get(DATA_FILE)!);
    expect(saved.phrases).toHaveLength(1);
    expect(saved.phrases[0]).toMatchObject({ en: 'Hello', ru: 'Привет', deck: 'Тест' });
    expect(saved.audio).toEqual([]); // аудио в этот файл не входит
    expect(await startupSync()).toBe('ready');
  });

  it('каждое изменение попадает в папку (фразы, прогресс)', async () => {
    const f = fakeFolder();
    configureFolderStore(f.backend, memoryMeta());
    await chooseFolder();
    await saveToFolder();

    const [p] = await addPhrases([{ en: 'Thanks', ru: 'Спасибо' }]);
    expect(getMeta().dirty).toBe(true);
    await flush();
    expect(getMeta().dirty).toBe(false);
    expect(JSON.parse(f.files.get(DATA_FILE)!).phrases).toHaveLength(1);

    const card = (await listCards()).find((c) => c.id === `${p.id}:en-ru`)!;
    card.fsrs = review(card.fsrs, 'good', new Date('2026-03-10T09:00:00'));
    await saveCards([card]);
    await flush();
    const savedCard = JSON.parse(f.files.get(DATA_FILE)!).cards.find((c: any) => c.id === card.id);
    expect(savedCard.fsrs).toEqual(card.fsrs);
  });

  it('после переустановки: выбрали ту же папку — фразы и прогресс на месте, аудио не затронуто', async () => {
    const f = fakeFolder();
    configureFolderStore(f.backend, memoryMeta());
    const [p] = await addPhrases([{ en: 'See you', ru: 'Увидимся' }, { en: 'Bye', ru: 'Пока' }]);
    const card = (await listCards()).find((c) => c.id === `${p.id}:ru-en`)!;
    card.fsrs = review(card.fsrs, 'easy', new Date('2026-03-10T09:00:00'));
    await saveCards([card]);
    await chooseFolder();
    await saveToFolder();

    // «Новый телефон»: пустая база и пустые метаданные, но та же папка
    await freshApp();
    configureFolderStore(f.backend, memoryMeta());
    expect(await listPhrases()).toHaveLength(0);
    await saveAudio('чужая', 'en', new File([new Uint8Array([1, 2, 3])], 'a.mp3', { type: 'audio/mpeg' }));

    await chooseFolder();
    expect(await inspectFolder()).toEqual({ phrases: 2 });
    await loadFromFolder();

    expect(await listPhrases()).toHaveLength(2);
    expect((await listCards()).find((c) => c.id === card.id)!.fsrs).toEqual(card.fsrs);
    expect(await getAudio('чужая', 'en')).toBeDefined(); // аудио не стёрто
    expect(await startupSync()).toBe('ready');
  });

  it('при запуске подтягивает изменения из папки, если файл новее', async () => {
    const f = fakeFolder();
    const meta = memoryMeta();
    configureFolderStore(f.backend, meta);
    await addPhrases([{ en: 'One', ru: 'Один' }]);
    await chooseFolder();
    await saveToFolder();
    const older = f.files.get(DATA_FILE)!;

    await addPhrases([{ en: 'Two', ru: 'Два' }]);
    await flush();
    expect(await listPhrases()).toHaveLength(2);

    // кто-то подложил в папку более старую версию файла: приложение берёт то, что в папке
    f.files.set(DATA_FILE, older);
    expect(await startupSync()).toBe('ready');
    expect(await listPhrases()).toHaveLength(1);
  });

  it('несохранённые изменения не теряются при запуске', async () => {
    const f = fakeFolder();
    configureFolderStore(f.backend, memoryMeta());
    await chooseFolder();
    await saveToFolder();
    await addPhrases([{ en: 'Late', ru: 'Поздно' }]); // dirty, но запись не успела (приложение закрыли)
    expect(getMeta().dirty).toBe(true);
    expect(await startupSync()).toBe('ready');
    expect(JSON.parse(f.files.get(DATA_FILE)!).phrases).toHaveLength(1);
    expect(await listPhrases()).toHaveLength(1);
  });

  it('потеряли доступ к папке — просим выбрать снова, данные в приложении целы', async () => {
    const f = fakeFolder();
    configureFolderStore(f.backend, memoryMeta());
    await addPhrases([{ en: 'Keep', ru: 'Оставить' }]);
    await chooseFolder();
    await saveToFolder();
    f.setAccess(false);
    expect(await startupSync()).toBe('lost-access');
    expect(await listPhrases()).toHaveLength(1);
    await addPhrases([{ en: 'More', ru: 'Ещё' }]);
    await flush(); // запись не удалась, но приложение не падает
    expect(getMeta().error).toContain('Нет доступа');
    expect(getMeta().dirty).toBe(true);
  });

  it('повреждённый файл в папке не стирает данные приложения', async () => {
    const f = fakeFolder();
    configureFolderStore(f.backend, memoryMeta());
    await addPhrases([{ en: 'Safe', ru: 'Безопасно' }]);
    await chooseFolder();
    f.files.set(DATA_FILE, '{ это не json');
    expect(await inspectFolder()).toBeNull();
    expect(await startupSync()).toBe('ready');
    expect(await listPhrases()).toHaveLength(1);
    expect(f.files.get(DATA_FILE)).toBe('{ это не json'); // чужой файл не трогаем
  });

  it('две записи подряд (в одну миллисекунду) получают разные метки', async () => {
    const f = fakeFolder();
    configureFolderStore(f.backend, memoryMeta());
    await chooseFolder();
    await saveToFolder();
    const a = JSON.parse(f.files.get(DATA_FILE)!).exportedAt;
    await saveToFolder();
    const b = JSON.parse(f.files.get(DATA_FILE)!).exportedAt;
    expect(a).not.toBe(b);
  });

  it('markDirty без выбранной папки ничего не планирует', () => {
    configureFolderStore(fakeFolder().backend, memoryMeta());
    markDirty();
    expect(getMeta().dirty).toBe(false);
  });
});
