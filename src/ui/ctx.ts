// Общие мелочи интерфейса: настройки в памяти, тема, экранирование текста, всплывающее сообщение.
import { loadSettings, saveSettings } from '../db/repo';
import { setLang, t } from '../i18n';
import { DEFAULT_SETTINGS, type Settings } from '../types';
import { applyTheme } from './theme';

let settings: Settings = DEFAULT_SETTINGS;

export async function initSettings(): Promise<Settings> {
  settings = await loadSettings();
  setLang(settings.lang);
  applyTheme(settings.theme);
  return settings;
}

export const getSettings = (): Settings => settings;

export async function patchSettings(p: Partial<Settings>): Promise<Settings> {
  settings = { ...settings, ...p };
  if (p.lang) setLang(p.lang);
  applyTheme(settings.theme);
  await saveSettings(settings);
  return settings;
}

/** Знак Echo: круг и его затихающие отражения. */
export const ECHO_MARK =
  '<svg class="echo" viewBox="0 0 64 40" aria-hidden="true"><circle cx="44" cy="20" r="18" opacity=".28"/><circle cx="32" cy="20" r="18" opacity=".5"/><circle cx="20" cy="20" r="18"/></svg>';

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

const NEW_DECK = '__new__';

/** Выбор колоды списком: существующие колоды + пункт «Новая колода…», при выборе которого появляется поле для названия. */
export function deckPickerHtml(decks: string[], current: string): string {
  const list = [...new Set([...decks, current].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
  return `<label>${t('Колода')}
      <select id="deck-sel" data-user>
        ${list.map((d) => `<option value="${esc(d)}"${d === current ? ' selected' : ''}>${esc(d)}</option>`).join('')}
        <option value="${NEW_DECK}">${t('＋ Новая колода…')}</option>
      </select>
    </label>
    <input id="deck-new" placeholder="${t('Название новой колоды')}" autocomplete="off" hidden>`;
}

/** Подключить выбор колоды (после вставки deckPickerHtml в страницу). Возвращает функцию «какая колода выбрана». */
export function bindDeckPicker(root: ParentNode): () => string {
  const sel = $<HTMLSelectElement>(root, '#deck-sel');
  const inp = $<HTMLInputElement>(root, '#deck-new');
  sel.addEventListener('change', () => {
    const isNew = sel.value === NEW_DECK;
    inp.hidden = !isNew;
    if (isNew) inp.focus();
  });
  return () => (sel.value === NEW_DECK ? inp.value.trim() : sel.value);
}
