// Воспроизведение стороны карточки. Порядок: свой файл → голос телефона → сообщение «звука нет».
import { getAudio } from '../db/repo';
import type { Lang, Settings } from '../types';
import { speakAsync, speechSupported, stopSpeaking, voicesFor } from './voices';

// Один общий <audio>: его «разблокировка» кнопкой «Начать» действует на все следующие файлы.
const el = new Audio();
let currentUrl: string | null = null;
// 0.1 секунды тишины (WAV), чтобы разблокировать звук внутри нажатия.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=';

/** Вызывать прямо из обработчика нажатия («Начать»): браузер разрешает звук только после нажатия. */
export function unlockAudio(): void {
  try {
    el.src = SILENCE;
    void el.play().catch(() => {});
    if (speechSupported()) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
  } catch {
    /* не страшно */
  }
}

export function stopAll(): void {
  el.pause();
  stopSpeaking();
}

export type PlayResult = 'file' | 'voice' | 'none' | 'skipped';
let seq = 0;

function playFile(blob: Blob): Promise<boolean> {
  return new Promise((resolve) => {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = URL.createObjectURL(blob);
    el.onerror = () => resolve(false);
    el.src = currentUrl;
    el.play().then(() => resolve(true), () => resolve(false));
  });
}

export function pickVoice(lang: Lang, settings: Settings): SpeechSynthesisVoice | null {
  if (!speechSupported()) return null;
  const list = voicesFor(window.speechSynthesis.getVoices(), lang);
  return list.find((v) => v.voiceURI === settings.voices[lang].uri) ?? list[0] ?? null;
}

export async function playSide(phraseId: string, lang: Lang, text: string, settings: Settings): Promise<PlayResult> {
  stopAll();
  const mine = ++seq;
  try {
    const rec = await getAudio(phraseId, lang);
    if (mine !== seq) return 'skipped';
    if (rec && (await playFile(rec.blob))) return 'file';
  } catch {
    /* идём дальше к голосу */
  }
  if (mine !== seq) return 'skipped';
  if (await speakAsync(text, lang, pickVoice(lang, settings), settings.voices[lang].rate)) return 'voice';
  return mine === seq ? 'none' : 'skipped';
}
