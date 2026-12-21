// Работа с голосами телефона (speechSynthesis). Без интерфейса — удобно переиспользовать в приложении.

export type Lang = 'en' | 'ru';

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/** Подходит ли голос языку: en-US, en_GB, en → 'en'. Android иногда отдаёт en_US с подчёркиванием. */
export function voiceMatchesLang(voice: { lang: string }, lang: Lang): boolean {
  const l = voice.lang.toLowerCase().replace('_', '-');
  return l === lang || l.startsWith(lang + '-');
}

export function voicesFor(all: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice[] {
  return all.filter((v) => voiceMatchesLang(v, lang));
}

/**
 * Список голосов в браузерах грузится с задержкой: сначала он пустой.
 * Ждём событие voiceschanged и ещё опрашиваем несколько секунд — на части телефонов события нет.
 */
export function watchVoices(onChange: (voices: SpeechSynthesisVoice[]) => void, maxWaitMs = 8000): () => void {
  if (!speechSupported()) return () => {};
  const synth = window.speechSynthesis;
  let last = -1;
  const push = () => {
    const v = synth.getVoices();
    if (v.length !== last) {
      last = v.length;
      onChange(v);
    }
  };
  push();
  synth.addEventListener('voiceschanged', push);
  const started = Date.now();
  const timer = window.setInterval(() => {
    push();
    if (Date.now() - started > maxWaitMs) window.clearInterval(timer);
  }, 500);
  return () => {
    synth.removeEventListener('voiceschanged', push);
    window.clearInterval(timer);
  };
}

export type SpeakResult = 'started' | 'finished' | 'error' | 'silent';

export interface SpeakOptions {
  voice?: SpeechSynthesisVoice | null;
  rate?: number;
  onEvent?: (e: SpeakResult, detail?: string) => void;
}

export function stopSpeaking(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}

/** Произнести и узнать итог: true — голос заговорил, false — ошибка или тишина. */
export function speakAsync(text: string, lang: Lang, voice: SpeechSynthesisVoice | null, rate: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (!speechSupported()) return resolve(false);
    speak(text, lang, {
      voice,
      rate,
      onEvent: (e) => {
        if (e === 'started') resolve(true);
        if (e === 'error' || e === 'silent') resolve(false);
      },
    });
  });
}

/** Произнести текст. Сообщает, началась ли речь: если за 3 секунды ничего — 'silent'. */
export function speak(text: string, lang: Lang, opts: SpeakOptions = {}): void {
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = opts.voice?.lang ?? (lang === 'en' ? 'en-US' : 'ru-RU');
  if (opts.voice) u.voice = opts.voice;
  u.rate = opts.rate ?? 1;
  let started = false;
  u.onstart = () => {
    started = true;
    opts.onEvent?.('started');
  };
  u.onend = () => opts.onEvent?.('finished');
  u.onerror = (ev) => opts.onEvent?.('error', (ev as SpeechSynthesisErrorEvent).error);
  window.setTimeout(() => {
    if (!started) opts.onEvent?.('silent');
  }, 3000);
  synth.speak(u);
}
