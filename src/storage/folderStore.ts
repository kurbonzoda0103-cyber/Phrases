// Хранение данных в папке, которую выбрал пользователь (в APK).
//
// Рабочая копия — IndexedDB (быстро). Папка — главное хранилище: после каждого изменения фраз, колод,
// прогресса и настроек в папку записывается файл phrases-data.json, а при запуске данные оттуда читаются.
// Так данные переживают переустановку приложения: достаточно снова выбрать ту же папку.
// Аудиофайлы в этот файл не входят (они остаются в хранилище приложения).
//
// Рядом лежит прошлая копия (phrases-data-prev.json): раз в день перед первой записью туда переносится прежний файл.
// Она выручает, если основной файл повредился или его по ошибке записали поверх.
import { buildBackup, parseBackup, restoreBackup, type RestoreResult } from '../backup/backup';
import { listPhrases } from '../db/repo';
import { todayKey } from '../srs/scheduler';

export const DATA_FILE = 'phrases-data.json';
export const PREV_FILE = 'phrases-data-prev.json';

export interface FolderRef {
  uri: string;
  name: string;
}

/** Как приложение общается с папкой. В APK — плагин Android, в тестах — заглушка в памяти. */
export interface FolderBackend {
  pick(): Promise<FolderRef>;
  check(uri: string): Promise<{ access: boolean; name: string }>;
  read(uri: string, name: string): Promise<string | null>;
  write(uri: string, name: string, data: string): Promise<void>;
}

export interface Meta {
  folder: FolderRef | null;
  savedAt: string | null; // метка времени последнего файла, который совпадает с локальными данными
  dirty: boolean; // есть изменения, которые ещё не попали в папку
  lastSavedAt: number | null; // когда в последний раз записали в папку (для показа в настройках)
  error: string | null;
  prevDay: string | null; // день, когда последний раз обновили прошлую копию
}

export interface MetaStore {
  get(): Meta;
  set(m: Meta): void;
}

const EMPTY: Meta = { folder: null, savedAt: null, dirty: false, lastSavedAt: null, error: null, prevDay: null };

let backend: FolderBackend | null = null;
let metaStore: MetaStore = memoryMeta();
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve(); // записи идут строго по одной
let changes = 0; // счётчик изменений: видно, менялось ли что-то, пока файл записывался
let undecided = false; // папку выбрали, но ещё не решили, что делать с данными в ней: сами ничего не пишем
const DEBOUNCE_MS = 600;
const listeners = new Set<() => void>();

export function memoryMeta(): MetaStore {
  let m: Meta = { ...EMPTY };
  return { get: () => m, set: (x) => (m = { ...x }) };
}

export function localStorageMeta(key = 'phrases.folder'): MetaStore {
  return {
    get() {
      try {
        return { ...EMPTY, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
      } catch {
        return { ...EMPTY };
      }
    },
    set(m) {
      localStorage.setItem(key, JSON.stringify(m));
    },
  };
}

/** Подключить хранение в папке. Без вызова (обычный браузер) всё это ничего не делает. */
export function configureFolderStore(b: FolderBackend | null, store: MetaStore = metaStore): void {
  backend = b;
  metaStore = store;
  if (timer) clearTimeout(timer);
  timer = null;
  undecided = false;
  if (b && typeof document !== 'undefined') {
    // Телефон может закрыть приложение в любой момент: при сворачивании записываем сразу.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush();
    });
  }
}

export const folderEnabled = (): boolean => backend !== null;
export const getMeta = (): Meta => metaStore.get();
export const getFolder = (): FolderRef | null => metaStore.get().folder;
export const onStatusChange = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const notify = () => listeners.forEach((f) => f());

function patchMeta(p: Partial<Meta>): void {
  metaStore.set({ ...metaStore.get(), ...p });
  notify();
}

/** Данные изменились: запишем в папку через короткую паузу (много изменений подряд — одна запись). */
export function markDirty(): void {
  if (!backend || !getFolder()) return;
  changes++;
  patchMeta({ dirty: true });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), DEBOUNCE_MS);
}

/** Записать в папку прямо сейчас, если есть что записывать. */
export function flush(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  writing = writing.then(async () => {
    if (!backend || !getFolder() || !getMeta().dirty || undecided) return;
    await writeData().catch(() => {}); // ошибка уже записана в meta.error
  });
  return writing;
}

/** Записать данные приложения в папку сейчас, даже если изменений не было. */
export function saveToFolder(): Promise<void> {
  const run = writing.then(() => {
    undecided = false;
    return writeData();
  });
  writing = run.catch(() => {});
  return run;
}

type FileState = { state: 'none' } | { state: 'damaged' } | { state: 'ok'; text: string; data: ReturnType<typeof parseBackup> };

async function readData(name: string): Promise<FileState> {
  const f = getFolder();
  if (!backend || !f) return { state: 'none' };
  const text = await backend.read(f.uri, name);
  if (text === null) return { state: 'none' };
  try {
    return { state: 'ok', text, data: parseBackup(text) };
  } catch {
    return { state: 'damaged' };
  }
}

/** Раз в день перенести прежний файл в прошлую копию. Повреждённым или пустым файлом хорошую копию не заменяем. */
async function keepPrevious(uri: string): Promise<void> {
  if (getMeta().prevDay === todayKey()) return;
  try {
    const cur = await readData(DATA_FILE);
    if (cur.state !== 'ok' || !cur.data.phrases.length) return;
    await backend!.write(uri, PREV_FILE, cur.text);
    patchMeta({ prevDay: todayKey() });
  } catch {
    /* копия не удалась — сами данные всё равно записываем */
  }
}

async function writeData(): Promise<void> {
  const f = getFolder();
  if (!backend || !f) throw new Error('Папка не выбрана');
  await keepPrevious(f.uri);
  const before = changes;
  const data = await buildBackup({ audio: false });
  // Метка должна быть уникальной даже при двух записях в одну миллисекунду, иначе файл можно принять за «уже загруженный».
  data.exportedAt = `${data.exportedAt}#${Math.random().toString(36).slice(2, 8)}`;
  try {
    await backend.write(f.uri, DATA_FILE, JSON.stringify(data));
    // Пока файл записывался, данные могли измениться: тогда нужна ещё одна запись.
    const again = changes !== before;
    patchMeta({ savedAt: data.exportedAt, dirty: again, lastSavedAt: Date.now(), error: null });
    if (again && !timer) timer = setTimeout(() => void flush(), DEBOUNCE_MS);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    patchMeta({ error: msg === 'no-access' ? 'Нет доступа к папке. Выберите её заново.' : msg });
    throw e;
  }
}

export interface FolderContent {
  phrases: number; // сколько фраз можно загрузить
  file: string | null; // из какого файла (основной или прошлая копия); null — загружать нечего
  damaged: boolean; // основной файл есть, но не читается
}

/** Что лежит в папке. Если основной файл не читается или пропал, смотрим прошлую копию. */
export async function inspectFolder(): Promise<FolderContent> {
  const main = await readData(DATA_FILE);
  if (main.state === 'ok') return { phrases: main.data.phrases.length, file: DATA_FILE, damaged: false };
  const damaged = main.state === 'damaged';
  const prev = await readData(PREV_FILE);
  if (prev.state === 'ok') return { phrases: prev.data.phrases.length, file: PREV_FILE, damaged };
  return { phrases: 0, file: null, damaged };
}

/** Заменить данные приложения (фразы, колоды, прогресс, настройки) содержимым папки. Аудио не трогаем. */
export async function loadFromFolder(file = DATA_FILE): Promise<RestoreResult> {
  const f = getFolder();
  if (!backend || !f) throw new Error('Папка не выбрана');
  await writing;
  const text = await backend.read(f.uri, file);
  if (!text) throw new Error('В папке нет сохранённых данных');
  const data = parseBackup(text);
  const res = await restoreBackup(data, { keepAudio: true });
  undecided = false;
  if (timer) clearTimeout(timer);
  timer = null;
  patchMeta({ savedAt: data.exportedAt, dirty: false, lastSavedAt: Date.now(), error: null });
  if (file !== DATA_FILE) {
    markDirty(); // взяли прошлую копию — восстанавливаем основной файл
    await flush();
  }
  return res;
}

/** Системный выбор папки. Только запоминает выбор: что делать с данными в ней, решает экран. */
export async function chooseFolder(): Promise<FolderRef> {
  if (!backend) throw new Error('Выбор папки недоступен');
  const ref = await backend.pick();
  await writing; // дописываем в прежнюю папку, прежде чем перейти к новой
  undecided = true;
  patchMeta({ folder: ref, savedAt: null, error: null, prevDay: null });
  return ref;
}

/** Передумали: вернуть папку, которая была до выбора. */
export function cancelChoice(before: Meta): void {
  undecided = false;
  const dirty = before.dirty || getMeta().dirty;
  patchMeta({ ...before, dirty });
  if (dirty) markDirty(); // то, что ждало решения, дописываем в прежнюю папку
}

export type StartupState = 'disabled' | 'need-folder' | 'lost-access' | 'ready';

/** Вызывается при запуске приложения, до показа экранов. */
export async function startupSync(): Promise<StartupState> {
  if (!backend) return 'disabled';
  const f = getFolder();
  if (!f) return 'need-folder';
  let access = false;
  try {
    access = (await backend.check(f.uri)).access;
  } catch {
    access = false;
  }
  if (!access) return 'lost-access';
  try {
    if (getMeta().dirty) {
      await saveToFolder(); // в приложении есть то, что не успело попасть в папку
      return 'ready';
    }
    const main = await readData(DATA_FILE);
    if (main.state === 'ok') {
      if (main.data.exportedAt !== getMeta().savedAt) await loadFromFolder();
      return 'ready';
    }
    // Основного файла нет или он не читается. Если и в приложении пусто — берём прошлую копию.
    if ((await listPhrases()).length === 0) {
      const found = await inspectFolder();
      if (found.file && found.phrases > 0) {
        await loadFromFolder(found.file);
        return 'ready';
      }
    }
    if (main.state === 'none') await saveToFolder();
    else patchMeta({ error: 'Файл с данными в папке не читается.' });
  } catch (e) {
    // Файл в папке не читается — не трогаем его и продолжаем работать с тем, что есть в приложении.
    patchMeta({ error: e instanceof Error ? e.message : String(e) });
  }
  return 'ready';
}
