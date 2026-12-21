// Хранение данных в папке, которую выбрал пользователь (в APK).
//
// Рабочая копия — IndexedDB (быстро). Папка — главное хранилище: после каждого изменения фраз, колод,
// прогресса и настроек в папку записывается файл phrases-data.json, а при запуске данные оттуда читаются.
// Так данные переживают переустановку приложения: достаточно снова выбрать ту же папку.
// Аудиофайлы в этот файл не входят (они остаются в хранилище приложения).
import { buildBackup, parseBackup, restoreBackup, type RestoreResult } from '../backup/backup';

export const DATA_FILE = 'phrases-data.json';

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
}

export interface MetaStore {
  get(): Meta;
  set(m: Meta): void;
}

const EMPTY: Meta = { folder: null, savedAt: null, dirty: false, lastSavedAt: null, error: null };

let backend: FolderBackend | null = null;
let metaStore: MetaStore = memoryMeta();
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();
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
  patchMeta({ dirty: true });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), DEBOUNCE_MS);
}

/** Записать в папку прямо сейчас, если есть что записывать. */
export function flush(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!backend || !getFolder() || !getMeta().dirty) return writing;
  writing = writing.then(() => saveToFolder().catch(() => {}));
  return writing;
}

export async function saveToFolder(): Promise<void> {
  const f = getFolder();
  if (!backend || !f) throw new Error('Папка не выбрана');
  const data = await buildBackup({ audio: false });
  // Метка должна быть уникальной даже при двух записях в одну миллисекунду, иначе файл можно принять за «уже загруженный».
  data.exportedAt = `${data.exportedAt}#${Math.random().toString(36).slice(2, 8)}`;
  try {
    await backend.write(f.uri, DATA_FILE, JSON.stringify(data));
    patchMeta({ savedAt: data.exportedAt, dirty: false, lastSavedAt: Date.now(), error: null });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    patchMeta({ error: msg === 'no-access' ? 'Нет доступа к папке. Выберите её заново.' : msg });
    throw e;
  }
}

/** Что лежит в папке: число фраз или null, если файла нет или он повреждён. */
export async function inspectFolder(): Promise<{ phrases: number } | null> {
  const f = getFolder();
  if (!backend || !f) return null;
  const text = await backend.read(f.uri, DATA_FILE);
  if (!text) return null;
  try {
    return { phrases: parseBackup(text).phrases.length };
  } catch {
    return null;
  }
}

/** Заменить данные приложения (фразы, колоды, прогресс, настройки) содержимым папки. Аудио не трогаем. */
export async function loadFromFolder(): Promise<RestoreResult> {
  const f = getFolder();
  if (!backend || !f) throw new Error('Папка не выбрана');
  const text = await backend.read(f.uri, DATA_FILE);
  if (!text) throw new Error('В папке нет сохранённых данных');
  const data = parseBackup(text);
  const res = await restoreBackup(data, { keepAudio: true });
  patchMeta({ savedAt: data.exportedAt, dirty: false, lastSavedAt: Date.now(), error: null });
  return res;
}

/** Системный выбор папки. Только запоминает выбор: что делать с данными в ней, решает экран. */
export async function chooseFolder(): Promise<FolderRef> {
  if (!backend) throw new Error('Выбор папки недоступен');
  const ref = await backend.pick();
  patchMeta({ folder: ref, savedAt: null, error: null });
  return ref;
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
    const text = await backend.read(f.uri, DATA_FILE);
    if (text) {
      const data = parseBackup(text);
      if (data.exportedAt !== getMeta().savedAt) await loadFromFolder();
    } else {
      await saveToFolder();
    }
  } catch (e) {
    // Файл в папке не читается — не трогаем его и продолжаем работать с тем, что есть в приложении.
    patchMeta({ error: e instanceof Error ? e.message : String(e) });
  }
  return 'ready';
}
