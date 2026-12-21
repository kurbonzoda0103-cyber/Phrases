import { deleteAudio, deletePhrase, getAudio, addPhrases, listPhrases, saveAudio, updatePhrase } from '../db/repo';
import { playSide, stopAll } from '../speech/player';
import { DEFAULT_DECK, type Lang, type Phrase } from '../types';
import { $, esc, getSettings, go, toast, type Screen } from './ctx';

const MAX_SHOWN = 300;
const ALL = '_all';

function phraseItems(list: Phrase[]): string {
  return (
    list
      .slice(0, MAX_SHOWN)
      .map(
        (p) =>
          `<button class="item" data-id="${esc(p.id)}"><b>${esc(p.en)}</b><span>${esc(p.ru)}</span><small>${esc(p.deck)}</small></button>`,
      )
      .join('') + (list.length > MAX_SHOWN ? `<p class="muted center">Показаны первые ${MAX_SHOWN}. Уточните поиск.</p>` : '')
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
  const decks = [...counts.keys()].sort((a, b) => a.localeCompare(b, 'ru'));
  root.innerHTML = `
    <h1>Фразы</h1>
    <div class="row">
      <button class="primary" data-go="#/phrase/new">＋ Фраза</button>
      <button data-go="#/import">＋ Списком</button>
    </div>
    <input type="search" id="q" placeholder="Поиск по фразам…" autocomplete="off">
    <div id="decks" class="decks">
      <button class="item deck" data-deck="${ALL}"><b>Все колоды</b><small>${phrases.length}</small></button>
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
};

/** Фразы одной колоды (или всех). Открывается нажатием на колоду. */
export const deckScreen: Screen = async (root, param) => {
  const isAll = !param || param === ALL;
  const phrases = (await listPhrases())
    .filter((p) => isAll || p.deck === param)
    .sort((a, b) => b.createdAt - a.createdAt);
  root.innerHTML = `
    <div class="topbar"><button class="small" id="back">← Колоды</button></div>
    <h1>${isAll ? 'Все колоды' : esc(param!)} <span class="muted">(${phrases.length})</span></h1>
    <div id="list">${phrases.length ? phraseItems(phrases) : '<p class="muted center">В этой колоде пока нет фраз.</p>'}</div>`;
  $(root, '#back').addEventListener('click', () => go('#/phrases'));
  bindItems($(root, '#list'));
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
      <label>Колода <input id="deck" value="${esc(p.deck)}" list="decks" autocomplete="off"></label>
      <datalist id="decks">${decks.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>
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

  function refreshAudio(): void {
    for (const l of ['en', 'ru'] as Lang[]) {
      const box = $(root, `[data-lang="${l}"]`);
      const pd = pending[l];
      const name = pd === 'remove' ? '' : pd ? pd.name + ' (будет сохранён)' : stored[l];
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
    const data = { en, ru, example: field('example').value, deck: field('deck').value };
    const id = existing ? existing.id : (await addPhrases([data]))[0].id;
    if (existing) await updatePhrase({ ...existing, ...data });
    for (const l of ['en', 'ru'] as Lang[]) {
      const pd = pending[l];
      if (pd === 'remove') await deleteAudio(id, l);
      else if (pd) await saveAudio(id, l, pd);
    }
    toast('Сохранено');
    go('#/phrases');
  });
  root.querySelector('#delete')?.addEventListener('click', async () => {
    if (!confirm(`Удалить фразу «${p.en}» вместе с прогрессом и звуком? Это нельзя отменить.`)) return;
    await deletePhrase(p.id);
    toast('Удалено');
    go('#/phrases');
  });
  return () => stopAll();
};

