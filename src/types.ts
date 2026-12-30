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

/** Что сделано в колоде за день. */
export interface DeckToday {
  n: number; // начато новых фраз
  r: number; // повторений (карточек)
  ids?: string[]; // какие фразы начаты: вторая сторона той же фразы новой уже не считается
}

export interface Settings {
  autoSpeak: boolean;
  newPerDay: number;
  reviewsPerDay: number | null; // максимум повторений в день; null = автоматически, в 10 раз больше новых
  direction: DirectionSetting;
  deck: string; // '' = все колоды
  lang: 'ru' | 'en'; // язык интерфейса
  theme: 'auto' | 'light' | 'dark'; // больше не используется: приложение только в тёмной теме
  voices: Record<Lang, VoiceSetting>;
  ttsEngine: string; // движок синтеза речи Android ('' = по умолчанию)
  reviewDays: string[]; // дни, когда вы занимались (ГГГГ-ММ-ДД), для точек на главном экране
  newToday: { date: string; count: number };
  reviewsToday: { date: string; count: number }; // сколько повторений уже сделано сегодня
  deckToday: { date: string; decks: Record<string, DeckToday> }; // то же по каждой колоде: лимиты у всех колод одинаковые и свои
}

export const DEFAULT_SETTINGS: Settings = {
  autoSpeak: true,
  newPerDay: 8,
  reviewsPerDay: null,
  direction: 'both',
  deck: '',
  lang: 'ru',
  theme: 'auto',
  voices: { en: { uri: '', rate: 0.9 }, ru: { uri: '', rate: 1 } },
  ttsEngine: '',
  reviewDays: [],
  newToday: { date: '', count: 0 },
  reviewsToday: { date: '', count: 0 },
  deckToday: { date: '', decks: {} },
};

export const DEFAULT_DECK = 'Основная';
