import { listCards, listPhrases } from '../db/repo';
import { buildQueue, daysBetween, formatInterval, isDue, isNew, todayKey, type Queue } from '../srs/scheduler';
import { playSide, unlockAudio } from '../speech/player';
import { DEFAULT_SETTINGS, type CardRec, type DirectionSetting, type Phrase, type Settings } from '../types';
import { t } from '../i18n';
import { $, ECHO_MARK, esc, getSettings, go, type Screen } from './ctx';
import { mountSky } from './sky';
import { buildSky, lastDays, nextDueIn } from './skyModel';

export function directionsOf(d: DirectionSetting): Array<'en-ru' | 'ru-en'> {
  return d === 'both' ? ['en-ru', 'ru-en'] : [d];
}

/** Слов в день: повторения и новые вместе. Пока новое число не выбрано, берём то, что стояло в двух старых настройках. */
export function wordsPerDay(): number {
  const { wordsPerDay: w, newPerDay: n, reviewsPerDay: r } = getSettings();
  if (w !== null) return w;
  const def = DEFAULT_SETTINGS.newPerDay;
  if (!r) return n || def;
  return !n || n === def ? r : Math.min(n, r);
}

/** За сколько дней сегодня норма у колоды: 1, а после пропуска — плюс по одной за каждый пропущенный день. */
function daysDue(deck: string): number | null {
  const d = getSettings().deckDays[deck];
  if (!d) return null; // колодой ещё не занимались — копить нечего
  const today = todayKey();
  return d.date === today ? d.k : Math.max(1, daysBetween(d.date, today));
}

/** Записать фразу в сегодняшний день колоды. Занимались «Всеми колодами» — день засчитан каждой из них (decks). */
export function bumpDeckDay(deck: string, phraseId: string, decks: string[] = []): Settings['deckDays'] {
  const date = todayKey();
  const out = { ...getSettings().deckDays };
  for (const d of new Set([deck, ...decks])) {
    if (out[d]?.date !== date) out[d] = { date, k: daysDue(d) ?? 1, ids: [] };
  }
  const cur = out[deck];
  if (!cur.ids.includes(phraseId)) out[deck] = { ...cur, ids: [...cur.ids, phraseId] };
  return out;
}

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

/** Фразы колоды, выбранной для повторения; «Все колоды» (или колоды больше нет) — все фразы. */
export function inScope(phrases: Phrase[]): Phrase[] {
  const { deck } = getSettings();
  const own = deck ? phrases.filter((p) => p.deck === deck) : [];
  return own.length ? own : phrases;
}

/**
 * Очередь на сегодня: выбранное число слов — и для одной колоды, и для «Всех колод» вместе (не сумма по колодам).
 * Пропущенный день добавляет ещё одну такую норму.
 */
export function todayQueue(phrases: Phrase[], cards: CardRec[], extra = false): Queue {
  const words = wordsPerDay();
  const scope = inScope(phrases).filter((p) => !p.known);
  const decks = [...new Set(scope.map((p) => p.deck))];
  const { deckDays, direction } = getSettings();
  const done = new Set(decks.flatMap((d) => (deckDays[d]?.date === todayKey() ? deckDays[d].ids : [])));
  const days = decks.map(daysDue).filter((k) => k !== null);
  const norm = words * (days.length ? Math.min(...days) : 1);
  return buildQueue(cards, new Map(phrases.map((p) => [p.id, p.createdAt])), {
    directions: directionsOf(direction),
    limit: extra ? words : Math.max(0, norm - done.size),
    aheadLimit: extra ? words : Math.max(0, words - done.size),
    done,
    extra,
    phraseDeck: new Map(scope.map((p) => [p.id, p.deck])),
    phraseIds: new Set(scope.map((p) => p.id)),
  });
}

export const HARD_LIMIT = 20;

/**
 * Занятие «Трудные»: помеченные ⚡ фразы из всех колод, не глядя на сроки, до 20 карточек за раз.
 * Первыми идут те, что дольше не повторялись, — так за несколько занятий проходит весь список.
 */
export function hardQueue(phrases: Phrase[], cards: CardRec[]): CardRec[] {
  const ids = new Set(phrases.filter((p) => p.hard && !p.known).map((p) => p.id));
  const dirs = directionsOf(getSettings().direction);
  return cards
    .filter((c) => ids.has(c.phraseId) && dirs.includes(c.dir))
    .sort((a, b) => (a.fsrs.last_review ?? 0) - (b.fsrs.last_review ?? 0))
    .slice(0, HARD_LIMIT);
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
 * Главный экран — ваше небо. Каждая фраза — огонёк: чем лучше выучена, тем он ярче; те, что пора повторить,
 * горят тёплым светом; огоньки одной колоды соединены. Коснитесь огонька — услышите фразу.
 * Светящийся шар в центре начинает повторение.
 */
export const homeScreen: Screen = async (root) => {
  const [phrases, cards] = await Promise.all([listPhrases(), listCards()]);
  const s = getSettings();
  const empty = phrases.length === 0;

  const q = todayQueue(phrases, cards);
  const ready = q.due.length + q.fresh.length > 0;
  const shown = inScope(phrases); // на небе — огоньки той же колоды, что и в повторении
  const active = new Set(shown.filter((p) => !p.known).map((p) => p.id));
  const wait = nextDueIn(cards.filter((c) => active.has(c.phraseId)));
  const more = !empty && !ready ? todayQueue(phrases, cards, true) : null;
  const canMore = !!more && more.due.length + more.fresh.length > 0;

  const waiting = cards.some((c) => active.has(c.phraseId) && (isNew(c) || isDue(c))); // норма пройдена, а слова ещё есть
  const calmNote = (w: number | null): string =>
    waiting ? 'На сегодня всё. Следующие слова придут завтра.' : w !== null ? t('Небо спокойно. Следующий огонёк загорится через {t}.', { t: formatInterval(w) }) : 'Небо спокойно.';
  const note = empty
    ? 'Здесь пока пусто. Каждая фраза станет огоньком.'
    : ready
      ? takeHint()
        ? 'Коснитесь огонька — он произнесёт свою фразу.'
        : ''
      : calmNote(wait);

  const dots = lastDays(s.reviewDays)
    .map((d) => `<i class="${d.lit ? 'lit' : ''}${d.today ? ' today' : ''}"></i>`)
    .join('');

  root.innerHTML = `
    <canvas class="sky" aria-hidden="true"></canvas>
    <div class="home-ui">
      <header class="home-top">
        <span class="mark">${ECHO_MARK}Echo</span>
        ${empty ? '' : `<div class="days" role="img" aria-label="Дни, когда вы занимались, за последнюю неделю">${dots}</div>`}
      </header>
      <div class="home-mid">
        <button class="orb${ready || empty ? '' : ' calm'}" id="orb"${!ready && !empty ? ' disabled' : ''}>
          <span class="orb-label">${empty ? 'Добавить' : ready ? 'Начать' : 'Отдых'}</span>
        </button>
        <p class="orb-note">${esc(note)}</p>
        ${empty ? '<button class="linkish" id="one">Или одну фразу</button>' : ''}
        ${canMore ? '<button class="linkish" id="more">Повторить ещё</button>' : ''}
      </div>
      <aside class="peek" id="peek" hidden aria-live="polite"></aside>
    </div>`;

  const byId = new Map<string, Phrase>(phrases.map((p) => [p.id, p]));
  const peek = $(root, '#peek');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stop = mountSky($<HTMLCanvasElement>(root, '.sky'), buildSky(shown, cards), {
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

  // Экран может быть открыт часами: наступил новый день или подошёл срок — показываем свежее состояние.
  const stateOf = (x: Queue) => `${todayKey()}|${x.due.length}|${x.fresh.length}`;
  const shownState = stateOf(q);
  const refresh = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (stateOf(todayQueue(phrases, cards)) !== shownState) window.dispatchEvent(new Event('rerender'));
    else if (!ready && !empty) $(root, '.orb-note').textContent = calmNote(nextDueIn(cards.filter((c) => active.has(c.phraseId))));
  };
  const tick = window.setInterval(refresh, 30000);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    window.clearInterval(tick);
    document.removeEventListener('visibilitychange', refresh);
    stop();
  };
};
