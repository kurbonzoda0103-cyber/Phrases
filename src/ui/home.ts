import { listCards, listPhrases } from '../db/repo';
import { buildQueue, formatInterval, todayKey, type Queue } from '../srs/scheduler';
import { playSide, unlockAudio } from '../speech/player';
import type { CardRec, DirectionSetting, Phrase } from '../types';
import { t } from '../i18n';
import { $, esc, getSettings, go, type Screen } from './ctx';
import { mountSky } from './sky';
import { buildSky, lastDays, nextDueIn } from './skyModel';

export function directionsOf(d: DirectionSetting): Array<'en-ru' | 'ru-en'> {
  return d === 'both' ? ['en-ru', 'ru-en'] : [d];
}

/** Дневной максимум повторений: свой или, по умолчанию, в 10 раз больше «новых в день». */
export function reviewsPerDay(): number {
  const s = getSettings();
  return s.reviewsPerDay ?? s.newPerDay * 10;
}

export function reviewsLeftToday(): number {
  const s = getSettings();
  const used = s.reviewsToday.date === todayKey() ? s.reviewsToday.count : 0;
  return Math.max(0, reviewsPerDay() - used);
}

/** Очередь на сегодня с учётом обоих лимитов (одна и та же для главного экрана и повторения). */
let extraNext = false;
/** Нажали «Повторить ещё»: следующее повторение берёт ближайшие карточки наперёд, не глядя на дневные лимиты. */
export function requestExtra(): void {
  extraNext = true;
}
export function takeExtra(): boolean {
  const v = extraNext;
  extraNext = false;
  return v;
}

export function todayQueue(phrases: Phrase[], cards: CardRec[], extra = false): Queue {
  const s = getSettings();
  const ids = s.deck ? new Set(phrases.filter((p) => p.deck === s.deck).map((p) => p.id)) : null;
  return buildQueue(cards, new Map(phrases.map((p) => [p.id, p.createdAt])), {
    directions: directionsOf(s.direction),
    newLimit: newLeftToday(),
    reviewLimit: extra ? undefined : reviewsLeftToday(),
    reviewsPerDay: extra ? undefined : reviewsPerDay(),
    aheadLimit: extra ? Math.max(10, s.newPerDay) : aheadLeftToday(),
    phraseDeck: new Map(phrases.map((p) => [p.id, p.deck])),
    phraseIds: ids && ids.size ? ids : null,
  });
}

/** Сколько карточек можно взять «наперёд», если повторять нечего: в сумме за день не больше «новых в день». */
export function aheadLeftToday(): number {
  const s = getSettings();
  const k = todayKey();
  const done = (s.newToday.date === k ? s.newToday.count : 0) + (s.reviewsToday.date === k ? s.reviewsToday.count : 0);
  return Math.min(Math.max(0, s.newPerDay - done), reviewsLeftToday());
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

  const q = todayQueue(phrases, cards);
  const ready = q.due.length + q.fresh.length > 0;
  const wait = nextDueIn(cards);

  const note = empty
    ? 'Здесь пока темно. Каждая фраза станет звездой.'
    : ready
      ? takeHint()
        ? 'Коснитесь звезды — она произнесёт свою фразу.'
        : ''
      : reviewsLeftToday() === 0
        ? 'На сегодня достаточно: дневной лимит повторений выполнен.'
        : wait !== null
        ? t('Небо спокойно. Следующая звезда загорится через {t}.', { t: formatInterval(wait) })
        : 'Небо спокойно.';

  const dots = lastDays(s.reviewDays)
    .map((d) => `<i class="${d.lit ? 'lit' : ''}${d.today ? ' today' : ''}"></i>`)
    .join('');

  root.innerHTML = `
    <canvas class="sky" aria-hidden="true"></canvas>
    <div class="home-ui">
      <header class="home-top">
        <span class="mark">Echo</span>
        ${empty ? '' : `<div class="days" role="img" aria-label="Дни, когда вы занимались, за последнюю неделю">${dots}</div>`}
      </header>
      <div class="home-mid">
        <button class="orb${ready || empty ? '' : ' calm'}" id="orb"${!ready && !empty ? ' disabled' : ''}>
          <span class="orb-label">${empty ? 'Добавить' : ready ? 'Начать' : 'Отдых'}</span>
        </button>
        <p class="orb-note">${esc(note)}</p>
        ${empty ? '<button class="linkish" id="one">Или одну фразу</button>' : ''}
        ${!empty && !ready ? '<button class="linkish" id="more">Повторить ещё</button>' : ''}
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
  root.querySelector('#more')?.addEventListener('click', () => {
    unlockAudio();
    requestExtra();
    go('#/review');
  });
  root.querySelector('#one')?.addEventListener('click', () => go('#/phrase/new'));
  return stop;
};
