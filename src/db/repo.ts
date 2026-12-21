// Операции с фразами, карточками, аудио и настройками.
import { get, getAll, putMany, remove, removeByIndex } from './db';
import { markDirty } from '../storage/folderStore';
import { newFsrsData } from '../srs/scheduler';
import {
  DEFAULT_DECK,
  DEFAULT_SETTINGS,
  type AudioRec,
  type CardRec,
  type Direction,
  type Lang,
  type Phrase,
  type Settings,
} from '../types';

export function uid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // На http-адресах (не localhost) randomUUID недоступен — запасной вариант.
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export const DIRECTIONS: Direction[] = ['en-ru', 'ru-en'];

export function cardsFor(phraseId: string, now = new Date()): CardRec[] {
  return DIRECTIONS.map((dir) => ({ id: `${phraseId}:${dir}`, phraseId, dir, fsrs: newFsrsData(now) }));
}

export interface PhraseInput {
  en: string;
  ru: string;
  example?: string;
  deck?: string;
}

export async function addPhrases(items: PhraseInput[], now = Date.now()): Promise<Phrase[]> {
  const phrases: Phrase[] = items.map((it, i) => ({
    id: uid(),
    en: it.en.trim(),
    ru: it.ru.trim(),
    example: (it.example ?? '').trim(),
    deck: (it.deck ?? '').trim() || DEFAULT_DECK,
    createdAt: now + i, // порядок добавления сохраняется
  }));
  await putMany('phrases', phrases);
  await putMany('cards', phrases.flatMap((p) => cardsFor(p.id, new Date(now))));
  markDirty();
  return phrases;
}

export async function updatePhrase(p: Phrase): Promise<void> {
  await putMany('phrases', [{ ...p, en: p.en.trim(), ru: p.ru.trim(), example: p.example.trim(), deck: p.deck.trim() || DEFAULT_DECK }]);
  markDirty();
}

export async function deletePhrase(id: string): Promise<void> {
  await remove('phrases', id);
  await removeByIndex('cards', 'phraseId', id);
  await removeByIndex('audio', 'phraseId', id);
  markDirty();
}

/** Удалить сразу несколько фраз (вместе с прогрессом и звуком). Возвращает, сколько удалено. */
export async function deletePhrases(ids: string[]): Promise<number> {
  for (const id of ids) {
    await remove('phrases', id);
    await removeByIndex('cards', 'phraseId', id);
    await removeByIndex('audio', 'phraseId', id);
  }
  if (ids.length) markDirty();
  return ids.length;
}

/** Удалить колоды целиком: все их фразы, прогресс и звук. Возвращает, сколько фраз удалено. */
export async function deleteDecks(decks: string[]): Promise<number> {
  const set = new Set(decks);
  const ids = (await getAll<Phrase>('phrases')).filter((p) => set.has(p.deck)).map((p) => p.id);
  return deletePhrases(ids);
}

export const listPhrases = () => getAll<Phrase>('phrases');
export const listCards = () => getAll<CardRec>('cards');
export const saveCards = async (cards: CardRec[]) => {
  await putMany('cards', cards);
  markDirty();
};

// ---- аудио ----
export const audioKey = (phraseId: string, lang: Lang) => `${phraseId}:${lang}`;
export const getAudio = (phraseId: string, lang: Lang) => get<AudioRec>('audio', audioKey(phraseId, lang));
export const saveAudio = (phraseId: string, lang: Lang, file: File) =>
  putMany('audio', [
    { key: audioKey(phraseId, lang), phraseId, lang, name: file.name, type: file.type, blob: file } satisfies AudioRec,
  ]);
export const deleteAudio = (phraseId: string, lang: Lang) => remove('audio', audioKey(phraseId, lang));

// ---- настройки ----
export async function loadSettings(): Promise<Settings> {
  const rec = await get<{ key: string; value: Partial<Settings> }>('settings', 'main');
  const v = rec?.value ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...v,
    voices: {
      en: { ...DEFAULT_SETTINGS.voices.en, ...v.voices?.en },
      ru: { ...DEFAULT_SETTINGS.voices.ru, ...v.voices?.ru },
    },
  };
}

export const saveSettings = async (s: Settings) => {
  await putMany('settings', [{ key: 'main', value: s }]);
  markDirty();
};
