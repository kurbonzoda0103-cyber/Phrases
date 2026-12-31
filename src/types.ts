export type Lang = 'en' | 'ru';
export type Direction = 'en-ru' | 'ru-en';
export type DirectionSetting = Direction | 'both';

export interface Phrase {
  id: string;
  en: string;
  ru: string;
  example: string;
  deck: string;
  createdAt: number;
  known?: boolean; // «я это уже знаю»: в повторение не попадает, но остаётся в колоде
  hard?: boolean; // «трудная» ⚡: можно повторять отдельно от остальных
}

/** Состояние карточки FSRS в виде простых чисел (даты — миллисекунды), чтобы хранить и копировать. */
export interface FsrsData {
  due: number;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  state: number; // 0 новая, 1 учится, 2 повторение, 3 заново
  last_review: number | null;
}

/** Одна карточка = одна фраза в одном направлении. Прогресс у каждой свой. */
export interface CardRec {
  id: string; // `${phraseId}:${dir}`
  phraseId: string;
  dir: Direction;
  fsrs: FsrsData;
}

export interface AudioRec {
  key: string; // `${phraseId}:${lang}`
  phraseId: string;
  lang: Lang;
  name: string;
  type: string;
  blob: Blob;
}

export interface VoiceSetting {
  uri: string; // '' = выбрать автоматически
  rate: number;
}

/** Последний день занятий в колоде. */
export interface DeckDay {
  date: string; // ГГГГ-ММ-ДД
  k: number; // за сколько дней была норма: 1, а после пропуска — плюс по одной за каждый пропущенный день
  ids: string[]; // какие фразы в этот день были
}

export interface Settings {
  autoSpeak: boolean;
  wordsPerDay: number | null; // слов в день: повторения и новые вместе; null = ещё не выбрано, берётся из двух старых настроек
  newPerDay: number; // старая настройка (до 1.31)
  reviewsPerDay: number | null; // старая настройка (до 1.31)
  direction: DirectionSetting;
  deck: string; // '' = все колоды
  lang: 'ru' | 'en'; // язык интерфейса
  theme: 'auto' | 'light' | 'dark'; // auto — как в системе
  voices: Record<Lang, VoiceSetting>;
  ttsEngine: string; // движок синтеза речи Android ('' = по умолчанию)
  reviewDays: string[]; // дни, когда вы занимались (ГГГГ-ММ-ДД), для точек на главном экране
  deckDays: Record<string, DeckDay>; // последний день занятий каждой колоды
}

export const DEFAULT_SETTINGS: Settings = {
  autoSpeak: true,
  wordsPerDay: null,
  newPerDay: 8,
  reviewsPerDay: null,
  direction: 'both',
  deck: '',
  lang: 'ru',
  theme: 'auto',
  voices: { en: { uri: '', rate: 0.9 }, ru: { uri: '', rate: 1 } },
  ttsEngine: '',
  reviewDays: [],
  deckDays: {},
};

export const DEFAULT_DECK = 'Основная';
