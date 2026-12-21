import { listCards, listPhrases } from '../db/repo';
import { buildQueue, todayKey } from '../srs/scheduler';
import { unlockAudio } from '../speech/player';
import type { DirectionSetting } from '../types';
import { getSettings, go, type Screen } from './ctx';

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

  const decks = new Set(phrases.map((p) => p.deck));
  const deck = decks.has(s.deck) ? s.deck : '';
  const ids = deck ? new Set(phrases.filter((p) => p.deck === deck).map((p) => p.id)) : null;
  const created = new Map(phrases.map((p) => [p.id, p.createdAt]));
  const q = buildQueue(cards, created, { directions: directionsOf(s.direction), newLimit: newLeftToday(), phraseIds: ids });
  const total = q.due.length + q.fresh.length;
  const minutes = Math.max(1, Math.round(total * 0.4));
  const usedNew = Math.min(s.newPerDay, s.newToday.date === todayKey() ? s.newToday.count : 0);
  const pct = s.newPerDay > 0 ? Math.round((usedNew / s.newPerDay) * 100) : 0;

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
    </section>`;

  root.querySelector('#start')?.addEventListener('click', () => {
    unlockAudio(); // звук разрешается только внутри нажатия
    go('#/review');
  });
};
