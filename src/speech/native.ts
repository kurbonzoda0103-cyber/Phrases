// Системный синтезатор речи Android (наш плагин AndroidTts, см. native/android/). В браузере не используется.
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeVoice {
  name: string;
  lang: string;
  network: boolean;
  quality: number;
}
export interface NativeEngine {
  name: string;
  label: string;
  isDefault: boolean;
}

interface AndroidTtsApi {
  init(o: { engine: string }): Promise<{ ready: boolean; engine: string }>;
  getEngines(): Promise<{ engines: NativeEngine[] }>;
  getVoices(): Promise<{ voices: NativeVoice[] }>;
  speak(o: { text: string; lang: string; voice?: string; rate: number }): Promise<{ started: boolean }>;
  stop(): Promise<void>;
  openInstall(): Promise<void>;
  openSettings(): Promise<void>;
}

const Plugin = registerPlugin<AndroidTtsApi>('AndroidTts');

export const isNative = (): boolean => Capacitor.isNativePlatform();

let initKey: string | null = null;
let initPromise: Promise<unknown> | null = null;

/** Запустить синтезатор (один раз для выбранного движка; '' = движок по умолчанию). */
export function ensureTts(engine: string): Promise<unknown> {
  if (initPromise && initKey === engine) return initPromise;
  initKey = engine;
  initPromise = Plugin.init({ engine }).catch((e) => {
    initPromise = null;
    initKey = null;
    throw e;
  });
  return initPromise;
}

export async function nativeEngines(engine: string): Promise<NativeEngine[]> {
  await ensureTts(engine);
  return (await Plugin.getEngines()).engines;
}

export async function nativeVoices(engine: string): Promise<NativeVoice[]> {
  await ensureTts(engine);
  return (await Plugin.getVoices()).voices;
}

export async function nativeSpeak(engine: string, text: string, lang: string, voice: string, rate: number): Promise<boolean> {
  try {
    await ensureTts(engine);
    const r = await Plugin.speak({ text, lang, voice, rate });
    return r.started;
  } catch {
    return false;
  }
}

export const nativeStop = (): void => void Plugin.stop().catch(() => {});
export const nativeOpenInstall = (): Promise<void> => Plugin.openInstall();
export const nativeOpenSettings = (): Promise<void> => Plugin.openSettings();
