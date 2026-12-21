// Общие мелочи интерфейса: настройки в памяти, тема, экранирование текста, всплывающее сообщение.
import { loadSettings, saveSettings } from '../db/repo';
import { DEFAULT_SETTINGS, type Settings } from '../types';

let settings: Settings = DEFAULT_SETTINGS;

export async function initSettings(): Promise<Settings> {
  settings = await loadSettings();
  applyTheme();
  return settings;
}

export const getSettings = (): Settings => settings;

export async function patchSettings(p: Partial<Settings>): Promise<Settings> {
  settings = { ...settings, ...p };
  applyTheme();
  await saveSettings(settings);
  return settings;
}

export function applyTheme(): void {
  const root = document.documentElement;
  if (settings.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function $<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error('Не найден элемент ' + sel);
  return el;
}

let toastTimer = 0;
export function toast(msg: string): void {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t!.classList.remove('show'), 3500);
}

export function go(hash: string): void {
  location.hash = hash;
}

export type Screen = (root: HTMLElement, param?: string) => void | Promise<void | (() => void)> | (() => void);
