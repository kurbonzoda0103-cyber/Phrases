// Единая озвучка текста: в приложении Android — системный TTS (плагин), в браузере — speechSynthesis.
import type { Lang } from '../types';
import { getSettings } from '../ui/ctx';
import { isNative, nativeSpeak, nativeStop } from './native';
import { speakAsync, speechSupported, stopSpeaking, voicesFor } from './voices';

export interface SpeakParams {
  voiceId: string; // '' = выбрать автоматически
  rate: number;
}

const LANG_TAG: Record<Lang, string> = { en: 'en-US', ru: 'ru-RU' };

/** true — голос заговорил, false — не вышло. */
export async function speakText(text: string, lang: Lang, p: SpeakParams): Promise<boolean> {
  if (isNative()) return nativeSpeak(getSettings().ttsEngine, text, LANG_TAG[lang], p.voiceId, p.rate);
  if (!speechSupported()) return false;
  const list = voicesFor(window.speechSynthesis.getVoices(), lang);
  const voice = list.find((v) => v.voiceURI === p.voiceId) ?? list[0] ?? null;
  return speakAsync(text, lang, voice, p.rate);
}

export function stopSpeech(): void {
  if (isNative()) nativeStop();
  else stopSpeaking();
}
