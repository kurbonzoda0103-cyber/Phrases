// Тема: как в системе, светлая или тёмная. Цвета — в style.css, здесь только выбор и его применение.
import type { Settings } from '../types';

export type ThemePref = Settings['theme'];
export type Theme = 'light' | 'dark';

/** Тот же ключ читает короткий скрипт в index.html, чтобы экран сразу открывался в нужной теме, без вспышки. */
const KEY = 'phrases.theme';
const BAR: Record<Theme, string> = { light: '#e9ebfa', dark: '#24213a' }; // верх фона: цвет строки браузера

export function resolveTheme(pref: ThemePref, systemDark: boolean): Theme {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemDark ? 'dark' : 'light';
}

const systemDark = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);
let pref: ThemePref = 'auto';
let shown: Theme | null = null;

export const currentTheme = (): Theme => shown ?? 'light';

export function applyTheme(p: ThemePref): void {
  pref = p;
  try {
    localStorage.setItem(KEY, p);
  } catch {
    /* хранилище недоступно — тема применится чуть позже, из настроек */
  }
  const next = resolveTheme(p, systemDark()?.matches ?? false);
  if (next === shown) return;
  shown = next;
  document.documentElement.dataset.theme = next;
  document.querySelector?.('meta[name="theme-color"]')?.setAttribute('content', BAR[next]);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('themechange'));
  void syncSystemBars(next);
}

/** Система переключилась (например, вечером) — следуем за ней, если выбрано «Как в системе». */
export function watchSystemTheme(): void {
  systemDark()?.addEventListener('change', () => applyTheme(pref));
}

/** В APK: значки строки состояния и навигации должны быть читаемы на фоне темы. */
async function syncSystemBars(theme: Theme): Promise<void> {
  try {
    const { Capacitor, SystemBars, SystemBarsStyle } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    // Dark — светлые значки на тёмном фоне, Light — наоборот.
    await SystemBars.setStyle({ style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  } catch {
    /* в браузере и в старых WebView это не нужно */
  }
}
