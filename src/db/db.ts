// Тонкая обёртка над IndexedDB. Все данные пользователя живут только здесь.
//
// ВАЖНО про обновления: схема меняется ТОЛЬКО через миграции (повышаем DB_VERSION и
// дописываем блок `if (old < N)`). Старые блоки не трогаем и ничего не удаляем —
// так обновление приложения не стирает данные.

const DB_NAME = 'phrases-db';
const DB_VERSION = 1;

export type StoreName = 'phrases' | 'cards' | 'audio' | 'settings';

let dbPromise: Promise<IDBDatabase> | null = null;

function migrate(db: IDBDatabase, old: number): void {
  if (old < 1) {
    db.createObjectStore('phrases', { keyPath: 'id' });
    const cards = db.createObjectStore('cards', { keyPath: 'id' });
    cards.createIndex('phraseId', 'phraseId');
    const audio = db.createObjectStore('audio', { keyPath: 'key' });
    audio.createIndex('phraseId', 'phraseId');
    db.createObjectStore('settings', { keyPath: 'key' });
  }
  // if (old < 2) { ...будущие изменения сюда... }
}

export function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (ev) => migrate(req.result, ev.oldVersion);
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

/** Для тестов: закрыть соединение и забыть его. */
export async function closeDb(): Promise<void> {
  if (dbPromise) {
    (await dbPromise).close();
    dbPromise = null;
  }
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  return wrap(db.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>);
}

export async function get<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await openDb();
  return wrap(db.transaction(store).objectStore(store).get(key) as IDBRequest<T | undefined>);
}

export async function putMany(store: StoreName, items: unknown[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const it of items) os.put(it);
  await done(tx);
}

export async function remove(store: StoreName, key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
}

/** Удалить все записи индекса (например, все карточки фразы). */
export async function removeByIndex(store: StoreName, index: string, value: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  const req = os.index(index).openKeyCursor(IDBKeyRange.only(value));
  req.onsuccess = () => {
    const cur = req.result;
    if (cur) {
      os.delete(cur.primaryKey);
      cur.continue();
    }
  };
  await done(tx);
}

/** Заменить ВСЁ содержимое указанных хранилищ одной транзакцией (всё или ничего). */
export async function replaceAll(data: Partial<Record<StoreName, unknown[]>>): Promise<void> {
  const db = await openDb();
  const names = Object.keys(data) as StoreName[];
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) {
    const os = tx.objectStore(n);
    os.clear();
    for (const it of data[n]!) os.put(it);
  }
  await done(tx);
}
