import { deleteAudio, deleteDecks, deletePhrase, deletePhrases, getAudio, addPhrases, listCards, listPhrases, saveAudio, updatePhrase } from '../db/repo';
import { t } from '../i18n';
import { playSide, stopAll, unlockAudio } from '../speech/player';
import { hardQueue } from './home';
import { DEFAULT_DECK, type Lang, type Phrase } from '../types';
import { $, bindDeckPicker, deckPickerHtml, esc, getSettings, go, patchSettings, toast, type Screen } from './ctx';

/**
 * Режим выбора включается долгим нажатием на элемент списка: появляются галочки, нажатый элемент уже отмечен,
 * внизу панель «Отмена / Все / Удалить». В этом режиме короткое нажатие ставит или снимает галочку, а не открывает элемент.
 * Если снять последнюю галочку, режим выключается.
 */
let activeDispose: (() => void) | null = null;

function selectMode(root: HTMLElement, o: {
  items: () => HTMLElement[]; // элементы, которые можно выбрать
  key: (el: HTMLElement) => string;
  onDelete: (keys: string[]) => Promise<void>;
  askText: (n: number) => string;
  onChange?: (on: boolean) => void;
}): () => void {
  activeDispose?.(); // прежний режим выбора (если экран перерисовали) больше не нужен
  const picked = new Set<string>();
  let on = false;
  const bar = document.createElement('div');
  bar.className = 'selbar';
  bar.hidden = true;
  bar.innerHTML = '<button class="small" data-cancel>Отмена</button><button class="small" data-all>Все</button><button class="danger" data-del disabled>Удалить</button>';
  root.appendChild(bar);

  function paint(): void {
    for (const el of o.items()) {
      const sel = picked.has(o.key(el));
      el.classList.toggle('selectable', on);
      el.classList.toggle('picked', on && sel);
      el.setAttribute('aria-pressed', on ? String(sel) : 'false');
    }
    const n = picked.size;
    const del = $<HTMLButtonElement>(bar, '[data-del]');
    del.disabled = n === 0;
    del.textContent = n ? t('Удалить выбранные ({n})', { n }) : t('Удалить');
    $(bar, '[data-all]').textContent = n && n === o.items().length ? 'Снять' : 'Все';
    bar.hidden = !on;
    document.body.classList.toggle('selecting', on);
    o.onChange?.(on);
  }
  function set(v: boolean): void {
    on = v;
    if (!on) picked.clear();
    paint();
  }
  // Перехватываем нажатия на элементы раньше обычных обработчиков (открытия колоды или фразы).
  const onClick = (e: Event): void => {
      if (!on) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('.selectable');
      if (!el || !o.items().includes(el)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      const k = o.key(el);
      if (picked.has(k)) picked.delete(k);
      else picked.add(k);
      if (picked.size === 0) set(false);
      else paint();
  };
  // Долгое нажатие (~0,5 с без сдвига пальца) включает режим и сразу отмечает нажатый элемент.
  let timer = 0;
  let startX = 0, startY = 0;
  let justLongPressed = false;
  const cancelPress = (): void => window.clearTimeout(timer);
  const onDown = (e: PointerEvent): void => {
    if (on || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('.item');
    if (!el || !o.items().includes(el)) return;
    startX = e.clientX;
    startY = e.clientY;
    cancelPress();
    timer = window.setTimeout(() => {
      justLongPressed = true;
      picked.add(o.key(el));
      on = true;
      navigator.vibrate?.(15);
      paint();
    }, 500);
  };
  const onMove = (e: PointerEvent): void => {
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) cancelPress();
  };
  const onSwallow = (e: Event): void => {
    // После долгого нажатия палец поднимается — это не должно открыть элемент.
    if (justLongPressed) {
      justLongPressed = false;
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  };
  const noMenu = (e: Event): void => {
    if ((e.target as HTMLElement).closest('.item')) e.preventDefault(); // без системного меню при долгом нажатии
  };
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', cancelPress);
  root.addEventListener('pointercancel', cancelPress);
  root.addEventListener('contextmenu', noMenu);
  root.addEventListener('click', onSwallow, true);
  $(bar, '[data-cancel]').addEventListener('click', () => set(false));
  root.addEventListener('click', onClick, true);
  $(bar, '[data-all]').addEventListener('click', () => {
    const all = o.items().map(o.key);
    if (picked.size === all.length) picked.clear();
    else all.forEach((k) => picked.add(k));
    paint();
  });
  $(bar, '[data-del]').addEventListener('click', async () => {
    if (!picked.size || !confirm(o.askText(picked.size))) return;
    await o.onDelete([...picked]);
  });
  const dispose = (): void => {
    cancelPress();
    root.removeEventListener('click', onClick, true);
    root.removeEventListener('click', onSwallow, true);
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', cancelPress);
    root.removeEventListener('pointercancel', cancelPress);
    root.removeEventListener('contextmenu', noMenu);
    bar.remove();
    document.body.classList.remove('selecting');
    if (activeDispose === dispose) activeDispose = null;
  };
  activeDispose = dispose;
  return dispose;
}

const MAX_SHOWN = 300;
const ALL = '_all';
const HARD = '_hard'; // не колода, а список всех фраз с пометкой ⚡

function phraseItems(list: Phrase[]): string {
  return (
    list
      .slice(0, MAX_SHOWN)
      .map(
        (p) =>
          `<button class="item" data-id="${esc(p.id)}"><b>${esc(p.en)}</b><span>${esc(p.ru)}</span><small>${esc(p.deck)}${p.hard ? ' ⚡' : ''}${p.known ? ' ✓ ' + t('уже знаю') : ''}</small></button>`,
      )
      .join('') + (list.length > MAX_SHOWN ? `<p class="muted center">${t('Показаны первые {n}. Уточните поиск.', { n: MAX_SHOWN })}</p>` : '')
  );
}

function bindItems(box: HTMLElement): void {
  box.querySelectorAll<HTMLElement>('[data-id]').forEach((b) =>
    b.addEventListener('click', () => go('#/phrase/' + encodeURIComponent(b.dataset.id!))),
  );
}

/** Экран «Фразы»: кнопки добавления, поиск и список колод. Самих фраз здесь нет. */
export const phrasesScreen: Screen = async (root) => {
  const phrases = await listPhrases();
  const counts = new Map<string, number>();
  for (const p of phrases) counts.set(p.deck, (counts.get(p.deck) ?? 0) + 1);
  const hardCount = phrases.filter((p) => p.hard).length;
  const decks = [...counts.keys()].sort((a, b) => a.localeCompare(b, 'ru'));
  root.innerHTML = `
    <h1>Фразы</h1>
    <div class="row">
      <button class="primary" data-go="#/phrase/new">＋ Фраза</button>
      <button data-go="#/import">＋ Списком</button>
    </div>
    <input type="search" id="q" placeholder="Поиск по фразам…" autocomplete="off">
    <div id="decks" class="decks">
      <button class="item deck" data-deck="${ALL}"><b>${t('Все колоды')}</b><small>${phrases.length}</small></button>
      ${hardCount ? `<button class="item deck" data-deck="${HARD}"><b>⚡ ${t('Трудные')}</b><small>${hardCount}</small></button>` : ''}
      ${decks
        .map(
          (d) =>
            `<button class="item deck" data-deck="${esc(encodeURIComponent(d))}"><b>${esc(d)}</b><small>${counts.get(d)}</small></button>`,
        )
        .join('')}
    </div>
    <div id="found" hidden></div>`;
  root.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go!)));
  root.querySelectorAll<HTMLElement>('[data-deck]').forEach((b) =>
    b.addEventListener('click', () => go('#/deck/' + b.dataset.deck)),
  );
  const q = $<HTMLInputElement>(root, '#q');
  const decksBox = $(root, '#decks');
  let leaveSelect = (): void => {};
  if (decks.length) {
    leaveSelect = selectMode(root, {
      items: () => [...root.querySelectorAll<HTMLElement>(`.deck[data-deck]:not([data-deck="${ALL}"]):not([data-deck="${HARD}"])`)],
      key: (el) => decodeURIComponent(el.dataset.deck!),
      askText: (n) => t('Удалить колод: {n} — вместе со всеми их фразами, прогрессом и звуком? Это нельзя отменить.', { n }),
      onDelete: async (names) => {
        const n = await deleteDecks(names);
        if (names.includes(getSettings().deck)) await patchSettings({ deck: '' });
        toast(t('Удалено фраз: {n}', { n }));
        await phrasesScreen(root);
      },
      onChange: (on) => {
        q.hidden = on;
      },
    });
  }
  const found = $(root, '#found');
  // Пока поиск пустой — видны только колоды. Когда что-то введено — вместо колод показываем найденное.
  q.addEventListener('input', () => {
    const term = q.value.trim().toLowerCase();
    decksBox.hidden = !!term;
    found.hidden = !term;
    if (!term) return;
    const list = phrases
      .filter((p) => [p.en, p.ru, p.example].some((t) => t.toLowerCase().includes(term)))
      .sort((a, b) => b.createdAt - a.createdAt);
    found.innerHTML = list.length ? phraseItems(list) : '<p class="muted center">Ничего не найдено.</p>';
    bindItems(found);
  });
  return () => leaveSelect();
};

/** Фразы одной колоды (или всех). Открывается нажатием на колоду. */
export const deckScreen: Screen = async (root, param) => {
  const isAll = !param || param === ALL;
  const isHard = param === HARD;
  const phrases = (await listPhrases())
    .filter((p) => (isHard ? p.hard : isAll || p.deck === param))
    .sort((a, b) => b.createdAt - a.createdAt);
  const canReview = isHard && hardQueue(phrases, await listCards()).length > 0;
  root.innerHTML = `
    <div class="topbar"><button class="small" id="back">← Колоды</button></div>
    <h1>${isAll ? t('Все колоды') : isHard ? '⚡ ' + t('Трудные') : esc(param!)} <span class="muted">(${phrases.length})</span></h1>
    ${canReview ? '<button class="primary" id="go-hard">Повторить трудные</button>' : ''}
    <div id="list">${phrases.length ? phraseItems(phrases) : '<p class="muted center">В этой колоде пока нет фраз.</p>'}</div>`;
  $(root, '#back').addEventListener('click', () => go('#/phrases'));
  root.querySelector('#go-hard')?.addEventListener('click', () => {
    unlockAudio(); // звук разрешается только внутри нажатия
    go('#/review/hard');
  });
  bindItems($(root, '#list'));
  if (!phrases.length) return;
  const leave = selectMode(root, {
    items: () => [...root.querySelectorAll<HTMLElement>('#list .item[data-id]')],
    key: (el) => el.dataset.id!,
    askText: (n) => t('Удалить фраз: {n} — вместе с прогрессом и звуком? Это нельзя отменить.', { n }),
    onDelete: async (ids) => {
      const n = await deletePhrases(ids);
      toast(t('Удалено фраз: {n}', { n }));
      // перерисовать колоду: если фраз не осталось, вернуться к списку колод
      if (n >= phrases.length) go('#/phrases');
      else await deckScreen(root, param);
    },
  });
  return () => leave();
};

type Pending = Record<Lang, File | 'remove' | null>;

export const editScreen: Screen = async (root, param) => {
  const isNewPhrase = !param || param === 'new';
  const all = await listPhrases();
  const existing = isNewPhrase ? undefined : all.find((p) => p.id === param);
  if (!isNewPhrase && !existing) {
    root.innerHTML = '<p>Фраза не найдена.</p><button data-go="#/phrases">Назад</button>';
    $(root, '[data-go]').addEventListener('click', () => go('#/phrases'));
    return;
  }
  const decks = [...new Set([DEFAULT_DECK, ...all.map((p) => p.deck)])].sort();
  const p: Phrase = existing ?? { id: '', en: '', ru: '', example: '', deck: getSettings().deck || DEFAULT_DECK, createdAt: 0 };
  const pending: Pending = { en: null, ru: null };
  const stored: Record<Lang, string> = { en: '', ru: '' };
  for (const l of ['en', 'ru'] as Lang[]) {
    if (existing) stored[l] = (await getAudio(existing.id, l))?.name ?? '';
  }

  root.innerHTML = `
    <div class="topbar"><button class="small" id="back">← Назад</button></div>
    <h1>${isNewPhrase ? 'Новая фраза' : 'Изменить фразу'}</h1>
    <div class="card">
      <label>Английский <input id="en" value="${esc(p.en)}" autocapitalize="sentences" autocomplete="off"></label>
      <label>Русский <input id="ru" value="${esc(p.ru)}" autocomplete="off"></label>
      <label>Пример (необязательно) <input id="example" value="${esc(p.example)}" autocomplete="off"></label>
      ${deckPickerHtml(decks, p.deck)}
      <label class="check"><input type="checkbox" id="hard" ${p.hard ? 'checked' : ''}> ⚡ Трудная фраза</label>
      ${isNewPhrase ? '' : `<label class="check"><input type="checkbox" id="known" ${p.known ? 'checked' : ''}> Я это уже знаю, не повторять</label>`}
    </div>
    <div class="card">
      <h2>Свой звук</h2>
      <p class="muted">MP3, M4A или WAV. Если файла нет, фразу произнесёт голос телефона.</p>
      ${(['en', 'ru'] as Lang[])
        .map(
          (l) => `<div class="audio" data-lang="${l}">
        <b>${l === 'en' ? 'Английская сторона' : 'Русская сторона'}</b>
        <div class="muted" data-name>—</div>
        <div class="row">
          <button class="small" data-act="pick">Выбрать файл</button>
          <button class="small" data-act="play">▶</button>
          <button class="small" data-act="del">Убрать</button>
        </div>
        <input type="file" accept="audio/*,.mp3,.m4a,.wav" hidden>
      </div>`,
        )
        .join('')}
    </div>
    <p id="err" class="bad"></p>
    <button class="primary" id="save">Сохранить</button>
    ${isNewPhrase ? '' : '<button class="danger" id="delete">Удалить фразу</button>'}`;

  const field = (id: string) => $<HTMLInputElement>(root, '#' + id);
  const pickedDeck = bindDeckPicker(root);

  function refreshAudio(): void {
    for (const l of ['en', 'ru'] as Lang[]) {
      const box = $(root, `[data-lang="${l}"]`);
      const pd = pending[l];
      const name = pd === 'remove' ? '' : pd ? t('{name} (будет сохранён)', { name: pd.name }) : stored[l];
      $(box, '[data-name]').textContent = name || 'Файла нет';
      $<HTMLButtonElement>(box, '[data-act="play"]').disabled = !name || pd === 'remove';
      $<HTMLButtonElement>(box, '[data-act="del"]').disabled = !name;
    }
  }
  for (const l of ['en', 'ru'] as Lang[]) {
    const box = $(root, `[data-lang="${l}"]`);
    const input = $<HTMLInputElement>(box, 'input[type=file]');
    $(box, '[data-act="pick"]').addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      if (input.files?.[0]) pending[l] = input.files[0];
      refreshAudio();
    });
    $(box, '[data-act="del"]').addEventListener('click', () => {
      pending[l] = pending[l] instanceof File && !stored[l] ? null : 'remove';
      if (pending[l] === null) input.value = '';
      refreshAudio();
    });
    $(box, '[data-act="play"]').addEventListener('click', async () => {
      const pd = pending[l];
      if (pd instanceof File) {
        const a = new Audio(URL.createObjectURL(pd));
        void a.play().catch(() => toast('Не удалось проиграть файл.'));
      } else if (existing) {
        const r = await playSide(existing.id, l, existing[l], getSettings());
        if (r === 'none') toast('Звука нет.');
      }
    });
  }
  refreshAudio();

  $(root, '#back').addEventListener('click', () => go('#/phrases'));
  $(root, '#save').addEventListener('click', async () => {
    const en = field('en').value.trim();
    const ru = field('ru').value.trim();
    if (!en || !ru) {
      $(root, '#err').textContent = 'Заполните английский и русский.';
      return;
    }
    const data = { en, ru, example: field('example').value, deck: pickedDeck() };
    const hard = field('hard').checked;
    const saved = existing ?? (await addPhrases([data]))[0];
    const id = saved.id;
    if (existing) await updatePhrase({ ...existing, ...data, hard, known: field('known').checked });
    else if (hard) await updatePhrase({ ...saved, hard });
    for (const l of ['en', 'ru'] as Lang[]) {
      const pd = pending[l];
      if (pd === 'remove') await deleteAudio(id, l);
      else if (pd) await saveAudio(id, l, pd);
    }
    toast('Сохранено');
    go('#/phrases');
  });
  root.querySelector('#delete')?.addEventListener('click', async () => {
    if (!confirm(t('Удалить фразу «{en}» вместе с прогрессом и звуком? Это нельзя отменить.', { en: p.en }))) return;
    await deletePhrase(p.id);
    toast('Удалено');
    go('#/phrases');
  });
  return () => stopAll();
};

