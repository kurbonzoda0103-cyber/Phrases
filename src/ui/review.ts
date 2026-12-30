import { listCards, listPhrases, saveCards, updatePhrase } from '../db/repo';
import { t } from '../i18n';
import { addReviewDay } from './skyModel';
import { isNew, previewIntervals, review, todayKey, GRADES, type Grade } from '../srs/scheduler';
import { playSide, stopAll } from '../speech/player';
import type { CardRec, Lang, Phrase, Settings } from '../types';
import { $, esc, getSettings, go, patchSettings, toast, type Screen } from './ctx';
import { bumpDeckToday, hardQueue, takeExtra, todayQueue } from './home';

const GRADE_LABEL: Record<Grade, string> = { again: 'Снова', hard: 'Трудно', good: 'Хорошо', easy: 'Легко' };
const SOON_MS = 20 * 60000; // карточки, которые вернутся в течение 20 минут, остаются в этой сессии

export const reviewScreen: Screen = async (root, param) => {
  const hardOnly = param === 'hard'; // занятие только по трудным фразам
  const [phrases, cards] = await Promise.all([listPhrases(), listCards()]);
  const byId = new Map<string, Phrase>(phrases.map((p) => [p.id, p]));
  const q = todayQueue(phrases, cards, takeExtra());
  const queue: CardRec[] = hardOnly ? hardQueue(phrases, cards) : [...q.due, ...q.fresh];
  const total = queue.length;
  let done = 0;
  let alive = true;
  let busy = false; // идёт сохранение: второе нажатие не считается
  // Всё, что было до последней оценки, — чтобы её можно было отменить.
  let last: { card: CardRec; queue: CardRec[]; counters: Partial<Settings> } | null = null;

  const undoHtml = () => (last ? '<button class="small" id="undo">↶ Отменить оценку</button>' : '');
  const bindUndo = () => root.querySelector('#undo')?.addEventListener('click', () => void undo());

  const sides = (c: CardRec) => {
    const p = byId.get(c.phraseId)!;
    const frontLang: Lang = c.dir === 'en-ru' ? 'en' : 'ru';
    const backLang: Lang = frontLang === 'en' ? 'ru' : 'en';
    return { p, frontLang, backLang, front: p[frontLang], back: p[backLang] };
  };

  async function speakSide(c: CardRec, which: 'front' | 'back', note: HTMLElement): Promise<void> {
    const { p, frontLang, backLang, front, back } = sides(c);
    note.textContent = '';
    const lang = which === 'front' ? frontLang : backLang;
    const r = await playSide(p.id, lang, which === 'front' ? front : back, getSettings());
    if (r === 'none' && alive) {
      note.textContent = '🔇 Звука нет: нет вашего файла, а голос телефона не ответил. Подсказка — в «Настройках».';
    }
  }

  function showCard(): void {
    if (!alive) return;
    const c = queue[0];
    if (!c) return showDone();
    const { front, frontLang } = sides(c);
    root.innerHTML = `
      <div class="topbar"><button class="small" id="exit" aria-label="Выйти">✕</button>
        ${undoHtml()}<span class="muted">${t('Осталось: {n}', { n: queue.length })}</span></div>
      <div class="card flash">
        <div class="lang">${frontLang === 'en' ? 'English' : 'Русский'}</div>
        <div class="text">${esc(front)}</div>
        <button class="small" id="say-front" aria-label="Повторить звук">🔊 Повторить</button>
        <p class="note" id="note-front"></p>
      </div>
      <button class="primary" id="show">Показать</button>`;
    $(root, '#exit').addEventListener('click', exit);
    bindUndo();
    $(root, '#say-front').addEventListener('click', () => void speakSide(c, 'front', $(root, '#note-front')));
    $(root, '#show').addEventListener('click', () => showAnswer(c));
    if (getSettings().autoSpeak) void speakSide(c, 'front', $(root, '#note-front'));
  }

  function showAnswer(c: CardRec): void {
    const { p, front, frontLang, back, backLang } = sides(c);
    const iv = previewIntervals(c.fsrs);
    root.innerHTML = `
      <div class="topbar"><button class="small" id="exit" aria-label="Выйти">✕</button>
        ${undoHtml()}<span class="muted">${t('Осталось: {n}', { n: queue.length })}</span></div>
      <div class="card flash">
        <div class="lang">${frontLang === 'en' ? 'English' : 'Русский'}</div>
        <div class="text dim">${esc(front)}</div>
        <button class="small" id="say-front">🔊</button>
        <hr>
        <div class="lang">${backLang === 'en' ? 'English' : 'Русский'}</div>
        <div class="text">${esc(back)}</div>
        ${p.example ? `<p class="example">${esc(p.example)}</p>` : ''}
        <button class="small" id="say-back" aria-label="Повторить звук">🔊 Повторить</button>
        <p class="note" id="note-back"></p>
      </div>
      <div class="grades">
        ${GRADES.map((g) => `<button class="grade ${g}" data-g="${g}">${GRADE_LABEL[g]}<small>${iv[g]}</small></button>`).join('')}
      </div>
      <div class="marks">
        <button class="linkish" id="hard" aria-pressed="false"></button>
        <button class="linkish" id="known">Я это уже знаю</button>
      </div>`;
    const hardBtn = $(root, '#hard');
    const paintHard = (): void => {
      hardBtn.textContent = p.hard ? '⚡ Трудная' : '⚡ Пометить трудной';
      hardBtn.setAttribute('aria-pressed', String(!!p.hard));
    };
    paintHard();
    hardBtn.addEventListener('click', async () => {
      p.hard = !p.hard;
      paintHard();
      try {
        await updatePhrase(p);
      } catch {
        p.hard = !p.hard;
        paintHard();
        toast('Не удалось сохранить. Проверьте место на телефоне.');
      }
    });
    $(root, '#exit').addEventListener('click', exit);
    bindUndo();
    const noteB = $(root, '#note-back');
    $(root, '#known').addEventListener('click', () => void markKnown(p));
    $(root, '#say-front').addEventListener('click', () => void speakSide(c, 'front', noteB));
    $(root, '#say-back').addEventListener('click', () => void speakSide(c, 'back', noteB));
    root.querySelectorAll<HTMLElement>('[data-g]').forEach((b) =>
      b.addEventListener('click', () => void rate(c, b.dataset.g as Grade)),
    );
    if (getSettings().autoSpeak) void speakSide(c, 'back', noteB);
  }

  async function rate(c: CardRec, g: Grade): Promise<void> {
    if (busy || queue[0] !== c) return; // уже оценена (двойное нажатие)
    busy = true;
    stopAll();
    const { newToday, reviewsToday, deckToday, reviewDays } = getSettings();
    last = { card: c, queue: [...queue], counters: { newToday, reviewsToday, deckToday, reviewDays } };
    const wasNew = isNew(c);
    const now = new Date();
    const updated: CardRec = { ...c, fsrs: review(c.fsrs, g, now) };
    queue.shift();
    done++;
    if (updated.fsrs.due - now.getTime() < SOON_MS) queue.push(updated);
    try {
      await saveCards([updated]);
      const cur = getSettings();
      const st = cur.newToday;
      const count = (st.date === todayKey() ? st.count : 0) + (wasNew ? 1 : 0);
      const rv = cur.reviewsToday;
      const extra = hardOnly && !wasNew; // повторение трудных не расходует дневной лимит
      await patchSettings({
        newToday: wasNew ? { date: todayKey(), count } : st,
        reviewsToday: wasNew || extra ? rv : { date: todayKey(), count: (rv.date === todayKey() ? rv.count : 0) + 1 },
        deckToday: extra ? cur.deckToday : bumpDeckToday(byId.get(c.phraseId)?.deck ?? '', wasNew, c.phraseId),
        reviewDays: addReviewDay(getSettings().reviewDays, todayKey()),
      });
    } catch {
      toast('Не удалось сохранить прогресс. Проверьте место на телефоне.');
    }
    busy = false;
    showCard();
  }

  /** Отменить последнюю оценку: карточка, очередь и дневные счётчики возвращаются, ответ снова на экране. */
  async function undo(): Promise<void> {
    if (busy || !last) return;
    busy = true;
    stopAll();
    const back = last;
    try {
      await saveCards([back.card]);
      await patchSettings(back.counters);
      last = null;
      queue.splice(0, queue.length, ...back.queue);
      done--;
    } catch {
      toast('Не удалось сохранить прогресс. Проверьте место на телефоне.');
      return;
    } finally {
      busy = false;
    }
    if (alive) showAnswer(back.card);
  }

  /** Фраза больше не приходит на повторение (в обе стороны), но остаётся в колоде вместе с прогрессом. */
  async function markKnown(p: Phrase): Promise<void> {
    if (busy) return;
    busy = true;
    stopAll();
    try {
      await updatePhrase({ ...p, known: true });
    } catch {
      toast('Не удалось сохранить прогресс. Проверьте место на телефоне.');
      return;
    } finally {
      busy = false;
    }
    last = null;
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].phraseId === p.id) queue.splice(i, 1);
    toast('Больше не покажу. Вернуть можно в самой фразе.');
    showCard();
  }

  function showDone(): void {
    root.innerHTML = `
      <div class="card center">
        <div class="big done-star" aria-hidden="true">✦</div>
        <h2>Небо стало ярче</h2>
        <p class="muted">${total ? t('Оценок за сессию: {n} (карточек: {m})', { n: done, m: total }) : t('Оценок за сессию: {n}', { n: done })}</p>
        <button class="primary" id="home">К небу</button>
        ${undoHtml()}
      </div>`;
    $(root, '#home').addEventListener('click', () => go('#/'));
    bindUndo();
  }

  function exit(): void {
    go(hardOnly ? '#/deck/_hard' : '#/');
  }

  showCard();
  return () => {
    alive = false;
    stopAll();
  };
};
