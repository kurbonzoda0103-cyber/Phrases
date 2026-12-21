// Резервная копия одним файлом: фразы, прогресс (карточки), аудио и настройки.
import { getAll, replaceAll } from '../db/db';
import { DEFAULT_SETTINGS, type AudioRec, type CardRec, type Lang, type Phrase, type Settings } from '../types';

export const BACKUP_FORMAT = 'phrases-backup';
export const BACKUP_VERSION = 1;

export interface BackupAudio {
  key: string;
  phraseId: string;
  lang: Lang;
  name: string;
  type: string;
  data: string; // base64
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  phrases: Phrase[];
  cards: CardRec[];
  audio: BackupAudio[];
  settings: Settings | null;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

export function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function buildBackup(opts: { audio?: boolean } = {}): Promise<BackupFile> {
  const withAudio = opts.audio !== false;
  const [phrases, cards, audio, settingsRows] = await Promise.all([
    getAll<Phrase>('phrases'),
    getAll<CardRec>('cards'),
    withAudio ? getAll<AudioRec>('audio') : Promise.resolve([] as AudioRec[]),
    getAll<{ key: string; value: Settings }>('settings'),
  ]);
  const backupAudio: BackupAudio[] = [];
  for (const a of audio) {
    backupAudio.push({
      key: a.key,
      phraseId: a.phraseId,
      lang: a.lang,
      name: a.name,
      type: a.type,
      data: await blobToBase64(a.blob),
    });
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    phrases,
    cards,
    audio: backupAudio,
    settings: settingsRows.find((r) => r.key === 'main')?.value ?? null,
  };
}

export class BackupError extends Error {}

/** Проверить файл и вернуть данные. Бросает понятную ошибку по-русски. */
export function parseBackup(text: string): BackupFile {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('Это не файл резервной копии (не удалось прочитать).');
  }
  if (!data || data.format !== BACKUP_FORMAT) throw new BackupError('Это не файл резервной копии приложения.');
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new BackupError('Копия сделана более новой версией приложения. Обновите приложение.');
  }
  if (!Array.isArray(data.phrases) || !Array.isArray(data.cards) || !Array.isArray(data.audio)) {
    throw new BackupError('Файл повреждён: не хватает данных.');
  }
  const ids = new Set<string>();
  for (const p of data.phrases) {
    if (!p || typeof p.id !== 'string' || typeof p.en !== 'string' || typeof p.ru !== 'string') {
      throw new BackupError('Файл повреждён: некорректная фраза.');
    }
    ids.add(p.id);
  }
  for (const c of data.cards) {
    if (!c || typeof c.id !== 'string' || !ids.has(c.phraseId) || !c.fsrs) {
      throw new BackupError('Файл повреждён: некорректная карточка.');
    }
  }
  for (const a of data.audio) {
    if (!a || typeof a.key !== 'string' || !ids.has(a.phraseId) || typeof a.data !== 'string') {
      throw new BackupError('Файл повреждён: некорректное аудио.');
    }
  }
  return data as BackupFile;
}

export interface RestoreResult {
  phrases: number;
  cards: number;
  audio: number;
}

/** Заменить все данные содержимым копии (одной транзакцией: либо всё, либо ничего). */
export async function restoreBackup(file: BackupFile, opts: { keepAudio?: boolean } = {}): Promise<RestoreResult> {
  const audio: AudioRec[] = file.audio.map((a) => ({
    key: a.key,
    phraseId: a.phraseId,
    lang: a.lang,
    name: a.name,
    type: a.type,
    blob: base64ToBlob(a.data, a.type),
  }));
  const settings = file.settings
    ? [{ key: 'main', value: { ...DEFAULT_SETTINGS, ...file.settings } }]
    : [];
  if (opts.keepAudio) await replaceAll({ phrases: file.phrases, cards: file.cards, settings });
  else await replaceAll({ phrases: file.phrases, cards: file.cards, audio, settings });
  return { phrases: file.phrases.length, cards: file.cards.length, audio: audio.length };
}

export function backupFileName(now = new Date()): string {
  return `phrases-backup-${now.toISOString().slice(0, 10)}.json`;
}
