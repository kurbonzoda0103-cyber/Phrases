import { listCards, listPhrases } from '../db/repo';
import { buildQueue, todayKey } from '../srs/scheduler';
import { unlockAudio } from '../speech/player';
import type { DirectionSetting } from '../types';
import { $, esc, getSettings, go, patchSettings, type Screen } from './ctx';

export function directionsOf(d: DirectionSetting): Array<'en-ru' | 'ru-en'> {
  return d === 'both' ? ['en-ru', 'ru-en'] : [d];
}

export function newLeftToday(): number {
  const s = getSettings();
  const used = s.newToday.date === todayKey() ? s.newToday.count : 0;
  return Math.max(0, s.newPerDay - used);
}

export const homeScreen: Screen = async (root) => {
  const [phrases, cards] = await Promise.all([listPhrases(), listCards()]);
  const s = getSettings();
  const decks = [...new Set(phrases.map((p) => p.deck))].sort();
  const deck = decks.includes(s.deck) ? s.deck : '';
  const ids = deck ? new Set(phrases.filter((p) => p.deck === deck).map((p) => p.id)) : null;
  const created = new Map(phrases.map((p) => [p.id, p.createdAt]));
  const q = buildQueue(cards, created, { directions: directionsOf(s.direction), newLimit: newLeftToday(), phraseIds: ids });
  const total = q.due.length + q.fresh.length;

  root.innerHTML = `
    <h1>Фразы</h1>
    <div class="card center">
      ${
        phrases.length === 0
          ? `<p>Пока нет ни одной фразы.</p>
             <button class="primary" data-go="#/import">Добавить списком</button>
             <button data-go="#/phrase/new">Добавить одну фразу</button>`
          : `<div class="big">${total}</div>
             <p>${total === 0 ? 'На сегодня всё! 🎉' : 'карточек на сегодня'}</p>
             <p class="muted">повторить: ${q.due.length} · новых: ${q.fresh.length}</p>
             <button class="primary" id="start" ${total === 0 ? 'disabled' : ''}>▶ Начать</button>`
      }
    </div>
    ${
      phrases.length === 0
        ? ''
        : `<div class="card">
      <label>Направление
        <select id="dir">
          <option value="both">Оба: EN→RU и RU→EN</option>
          <option value="en-ru">EN → RU (вижу английский)</option>
          <option value="ru-en">RU → EN (вижу русский)</option>
        </select>
      </label>
      <label>Колода
        <select id="deck">
          <option value="">Все колоды</option>
          ${decks.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
        </select>
      </label>
      <p class="muted">Всего фраз: ${phrases.length}. Новых в день: ${s.newPerDay} (сегодня осталось ${newLeftToday()}).</p>
    </div>`
    }`;

  root.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go!)));
  if (phrases.length === 0) return;
  $<HTMLSelectElement>(root, '#dir').value = s.direction;
  $<HTMLSelectElement>(root, '#deck').value = deck;
  $(root, '#dir').addEventListener('change', async (e) => {
    await patchSettings({ direction: (e.target as HTMLSelectElement).value as DirectionSetting });
    void homeScreen(root);
  });
  $(root, '#deck').addEventListener('change', async (e) => {
    await patchSettings({ deck: (e.target as HTMLSelectElement).value });
    void homeScreen(root);
  });
  root.querySelector('#start')?.addEventListener('click', () => {
    unlockAudio(); // звук разрешается только внутри нажатия
    go('#/review');
  });
};
