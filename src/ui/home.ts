import { listCards, listPhrases } from '../db/repo';
import { buildQueue, formatInterval, todayKey } from '../srs/scheduler';
import { playSide, unlockAudio } from '../speech/player';
import type { DirectionSetting, Phrase } from '../types';
import { $, esc, getSettings, go, type Screen } from './ctx';
import { mountSky } from './sky';
import { buildSky, lastDays, nextDueIn } from './skyModel';

export function directionsOf(d: DirectionSetting): Array<'en-ru' | 'ru-en'> {
  return d === 'both' ? ['en-ru', 'ru-en'] : [d];
}

export function newLeftToday(): number {
  const s = getSettings();
  const used = s.newToday.date === todayKey() ? s.newToday.count : 0;
  return Math.max(0, s.newPerDay - used);
}

const HINT_KEY = 'phrases.skyHint';
const HINT_TIMES = 3;

function takeHint(): boolean {
  try {
    const n = Number(localStorage.getItem(HINT_KEY) ?? 0);
    if (n >= HINT_TIMES) return false;
    localStorage.setItem(HINT_KEY, String(n + 1));
    return true;
  } catch {
    return false;
  }
}

/**
 * Главный экран — ваше небо. Каждая фраза — звезда: чем лучше выучена, тем она ярче; те, что пора повторить,
 * горят тёплым светом; колоды складываются в созвездия. Коснитесь звезды — услышите фразу.
 * Светящийся шар в центре начинает повторение.
 */
export const homeScreen: Screen = async (root) => {
  const [phrases, cards] = await Promise.all([listPhrases(), listCards()]);
  const s = getSettings();
  const empty = phrases.length === 0;

  const deckIds = s.deck ? new Set(phrases.filter((p) => p.deck === s.deck).map((p) => p.id)) : null;
  const created = new Map(phrases.map((p) => [p.id, p.createdAt]));
  const q = buildQueue(cards, created, {
    directions: directionsOf(s.direction),
    newLimit: newLeftToday(),
    phraseIds: deckIds && deckIds.size ? deckIds : null,
  });
  const ready = q.due.length + q.fresh.length > 0;
  const wait = nextDueIn(cards);

  const note = empty
    ? 'Здесь пока темно. Каждая фраза станет звездой.'
    : ready
      ? takeHint()
        ? 'Коснитесь звезды — она произнесёт свою фразу.'
        : ''
      : wait !== null
        ? `Небо спокойно. Следующая звезда загорится через ${formatInterval(wait)}.`
        : 'Небо спокойно.';

  const dots = lastDays(s.reviewDays)
    .map((d) => `<i class="${d.lit ? 'lit' : ''}${d.today ? ' today' : ''}"></i>`)
    .join('');

  root.innerHTML = `
    <canvas class="sky" aria-hidden="true"></canvas>
    <div class="home-ui">
      <header class="home-top">
        <span class="mark">Фразы</span>
        ${empty ? '' : `<div class="days" role="img" aria-label="Дни, когда вы занимались, за последнюю неделю">${dots}</div>`}
      </header>
      <div class="home-mid">
        <button class="orb${ready || empty ? '' : ' calm'}" id="orb"${!ready && !empty ? ' disabled' : ''}>
          <span class="orb-label">${empty ? 'Добавить' : ready ? 'Начать' : 'Отдых'}</span>
        </button>
        <p class="orb-note">${esc(note)}</p>
        ${empty ? '<button class="linkish" id="one">Или одну фразу</button>' : ''}
      </div>
      <aside class="peek" id="peek" hidden aria-live="polite"></aside>
    </div>`;

  const byId = new Map<string, Phrase>(phrases.map((p) => [p.id, p]));
  const peek = $(root, '#peek');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stop = mountSky($<HTMLCanvasElement>(root, '.sky'), buildSky(phrases, cards), {
    reduced,
    onPick: (star) => {
      const p = star ? byId.get(star.id) : null;
      if (!p) {
        peek.hidden = true;
        return;
      }
      peek.innerHTML = `<div class="peek-en">${esc(p.en)}</div><div class="peek-ru">${esc(p.ru)}</div>${
        p.example ? `<div class="peek-ex">${esc(p.example)}</div>` : ''
      }`;
      peek.hidden = false;
      peek.classList.remove('pop');
      void peek.offsetWidth; // перезапуск анимации появления
      peek.classList.add('pop');
      unlockAudio();
      void playSide(p.id, 'en', p.en, getSettings());
    },
  });

  $(root, '#orb').addEventListener('click', () => {
    if (empty) return go('#/import');
    unlockAudio(); // звук разрешается только внутри нажатия
    go('#/review');
  });
  root.querySelector('#one')?.addEventListener('click', () => go('#/phrase/new'));
  return stop;
};
