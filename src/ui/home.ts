import { listCards, listPhrases } from '../db/repo';
import { buildQueue, todayKey } from '../srs/scheduler';
import { playSide, unlockAudio } from '../speech/player';
import type { DirectionSetting, Phrase } from '../types';
import { $, esc, getSettings, go, patchSettings, type Screen } from './ctx';

export function directionsOf(d: DirectionSetting): Array<'en-ru' | 'ru-en'> {
  return d === 'both' ? ['en-ru', 'ru-en'] : [d];
}

export function newLeftToday(): number {
  const s = getSettings();
  const used = s.newToday.date === todayKey() ? s.newToday.count : 0;
  return Math.max(0, s.newPerDay - used);
}

function greeting(now = new Date()): { hello: string; icon: string } {
  const h = now.getHours();
  if (h >= 5 && h < 12) return { hello: 'Доброе утро', icon: '☀️' };
  if (h >= 12 && h < 18) return { hello: 'Добрый день', icon: '🌤️' };
  if (h >= 18 && h < 23) return { hello: 'Добрый вечер', icon: '🌙' };
  return { hello: 'Доброй ночи', icon: '✨' };
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** Одна и та же фраза в течение дня, на следующий день — другая. */
function phraseOfTheDay(phrases: Phrase[]): Phrase | null {
  if (phrases.length === 0) return null;
  const sorted = [...phrases].sort((a, b) => a.createdAt - b.createdAt);
  let h = 0;
  for (const ch of todayKey()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return sorted[h % sorted.length];
}

export const homeScreen: Screen = async (root) => {
  const [phrases, cards] = await Promise.all([listPhrases(), listCards()]);
  const s = getSettings();
  const g = greeting();

  if (phrases.length === 0) {
    root.innerHTML = `
      <section class="hero welcome rise">
        <div class="sun" aria-hidden="true">${g.icon}</div>
        <p class="hello">${g.hello}!</p>
        <h1 class="title">Давайте начнём<br>с первых фраз</h1>
        <p class="lead">Добавьте несколько фраз — по одной или целым списком. Я напомню о них в самый подходящий момент.</p>
        <button class="primary cta" data-go="#/import">Добавить списком</button>
        <button class="ghost" data-go="#/phrase/new">Добавить одну фразу</button>
      </section>
      <ol class="steps rise" style="--d:1">
        <li><span><b>Добавьте</b> фразы: английский и перевод</span></li>
        <li><span><b>Повторяйте</b> по чуть-чуть каждый день</span></li>
        <li><span><b>Слушайте</b> — приложение произнесёт каждую сторону</span></li>
      </ol>`;
    root.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go!)));
    return;
  }

  const decks = [...new Set(phrases.map((p) => p.deck))].sort();
  const deck = decks.includes(s.deck) ? s.deck : '';
  const ids = deck ? new Set(phrases.filter((p) => p.deck === deck).map((p) => p.id)) : null;
  const created = new Map(phrases.map((p) => [p.id, p.createdAt]));
  const q = buildQueue(cards, created, { directions: directionsOf(s.direction), newLimit: newLeftToday(), phraseIds: ids });
  const total = q.due.length + q.fresh.length;
  const minutes = Math.max(1, Math.round(total * 0.4));
  const usedNew = Math.min(s.newPerDay, s.newToday.date === todayKey() ? s.newToday.count : 0);
  const pct = s.newPerDay > 0 ? Math.round((usedNew / s.newPerDay) * 100) : 0;
  const pod = phraseOfTheDay(phrases)!;

  const lead =
    total === 0
      ? 'На сегодня всё. Хороший день для отдыха — или добавьте новые фразы.'
      : `${total === 1 ? 'Ждёт' : 'Ждут'} ${total} ${plural(total, 'карточка', 'карточки', 'карточек')} — примерно ${minutes} ${plural(minutes, 'минута', 'минуты', 'минут')}.`;

  root.innerHTML = `
    <section class="hero rise">
      <p class="hello"><span aria-hidden="true">${g.icon}</span> ${g.hello}!</p>
      <h1 class="title">${total === 0 ? 'Вы молодец 🎉' : 'Время для фраз'}</h1>
      <p class="lead">${lead}</p>
      ${
        total === 0
          ? ''
          : `<div class="count"><span class="num">${total}</span>
               <span class="parts">повторить ${q.due.length}<br>новых ${q.fresh.length}</span></div>`
      }
      <button class="primary cta" id="start" ${total === 0 ? 'disabled' : ''}>${total === 0 ? 'Пока отдыхаем' : '▶ Начать'}</button>
      <div class="quota" aria-label="Новых фраз сегодня">
        <div class="bar"><i style="width:${pct}%"></i></div>
        <span>Новых сегодня: ${usedNew} из ${s.newPerDay}</span>
      </div>
    </section>

    <section class="pod rise" style="--d:1">
      <div class="pod-head"><span>Фраза дня</span>
        <button class="small ghost" id="say-pod" aria-label="Послушать">🔊</button></div>
      <div class="pod-en">${esc(pod.en)}</div>
      <div class="pod-ru">${esc(pod.ru)}</div>
      ${pod.example ? `<div class="pod-ex">${esc(pod.example)}</div>` : ''}
    </section>

    <details class="tune rise" style="--d:2">
      <summary>Настроить повторение</summary>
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
      <p class="muted">Всего фраз: ${phrases.length}</p>
    </details>`;

  $<HTMLSelectElement>(root, '#dir').value = s.direction;
  $<HTMLSelectElement>(root, '#deck').value = deck;
  const tune = $<HTMLDetailsElement>(root, '.tune');
  const rerender = async () => {
    const open = tune.open;
    await homeScreen(root);
    if (open) $<HTMLDetailsElement>(root, '.tune').open = true;
  };
  $(root, '#dir').addEventListener('change', async (e) => {
    await patchSettings({ direction: (e.target as HTMLSelectElement).value as DirectionSetting });
    void rerender();
  });
  $(root, '#deck').addEventListener('change', async (e) => {
    await patchSettings({ deck: (e.target as HTMLSelectElement).value });
    void rerender();
  });
  $(root, '#say-pod').addEventListener('click', () => {
    void playSide(pod.id, 'en', pod.en, getSettings());
  });
  root.querySelector('#start')?.addEventListener('click', () => {
    unlockAudio(); // звук разрешается только внутри нажатия
    go('#/review');
  });
};
