import { listCards, listPhrases } from '../db/repo';
import { buildQueue, formatInterval, todayKey, type Queue } from '../srs/scheduler';
import { playSide, unlockAudio } from '../speech/player';
import { DEFAULT_SETTINGS, type CardRec, type DeckToday, type DirectionSetting, type Phrase, type Settings } from '../types';
import { t } from '../i18n';
import { $, ECHO_MARK, esc, getSettings, go, type Screen } from './ctx';
import { mountSky } from './sky';
import { buildSky, lastDays, nextDueIn } from './skyModel';

export function directionsOf(d: DirectionSetting): Array<'en-ru' | 'ru-en'> {
  return d === 'both' ? ['en-ru', 'ru-en'] : [d];
}

/** Дневной максимум повторений: свой или, по умолчанию, в 10 раз больше «новых в день». Ноль новых повторения не отключает. */
export function reviewsPerDay(): number {
  const s = getSettings();
  return s.reviewsPerDay ?? (s.newPerDay || DEFAULT_SETTINGS.newPerDay) * 10;
}

/** Сколько новых фраз (n) и повторений (r) уже сделано сегодня в колоде. */
function usedToday(deck: string): DeckToday {
  const d = getSettings().deckToday;
  return d.date === todayKey() ? (d.decks[deck] ?? { n: 0, r: 0 }) : { n: 0, r: 0 };
}

/** Записать оценку в дневной счётчик колоды (новая карточка или повторение). Две стороны новой фразы — одна фраза. */
export function bumpDeckToday(deck: string, wasNew: boolean, phraseId: string): Settings['deckToday'] {
  const k = todayKey();
  const cur = getSettings().deckToday;
  const decks = cur.date === k ? { ...cur.decks } : {};
  const u = decks[deck] ?? { n: 0, r: 0 };
  const ids = u.ids ?? [];
  if (!wasNew) decks[deck] = { ...u, r: u.r + 1 };
  else if (!ids.includes(phraseId)) decks[deck] = { n: u.n + 1, r: u.r, ids: [...ids, phraseId] };
  return { date: k, decks };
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
 * Очередь на сегодня. Каждая колода считается отдельно по одним и тем же правилам и со своими дневными лимитами;
 * режим «Все колоды» — просто сумма очередей всех колод, поэтому колоды ведут себя одинаково.
 */
export function todayQueue(phrases: Phrase[], cards: CardRec[], extra = false): Queue {
  const s = getSettings();
  const scope = inScope(phrases);
  const created = new Map(phrases.map((p) => [p.id, p.createdAt]));
  const byDeck = new Map<string, Set<string>>();
  for (const p of scope) {
    if (p.known) continue;
    const set = byDeck.get(p.deck);
    if (set) set.add(p.id);
    else byDeck.set(p.deck, new Set([p.id]));
  }
  const out: Queue = { due: [], fresh: [] };
  for (const [deck, ids] of byDeck) {
    const u = usedToday(deck);
    const revLeft = Math.max(0, reviewsPerDay() - u.r);
    const doneToday = u.n * directionsOf(s.direction).length + u.r; // карточек: у новой фразы их одна или две
    const q = buildQueue(cards, created, {
      directions: directionsOf(s.direction),
      newLimit: Math.max(0, s.newPerDay - u.n),
      startedToday: new Set(u.ids),
      reviewLimit: extra ? undefined : revLeft,
      reviewsPerDay: extra ? undefined : reviewsPerDay(),
      aheadLimit: extra ? Math.max(10, s.newPerDay) : Math.min(Math.max(0, s.newPerDay - doneToday), revLeft),
      phraseIds: ids,
    });
    out.due.push(...q.due);
    out.fresh.push(...q.fresh);
  }
  out.due.sort((a, b) => a.fsrs.due - b.fsrs.due);
  return out;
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
  const canMore = !empty && !ready && todayQueue(phrases, cards, true).due.length > 0;

  const calmNote = (w: number | null): string =>
    w !== null ? t('Небо спокойно. Следующий огонёк загорится через {t}.', { t: formatInterval(w) }) : 'Небо спокойно.';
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
