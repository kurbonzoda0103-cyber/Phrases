import { addPhrases, listPhrases } from '../db/repo';
import { parseList, summarize, type ParsedRow } from '../import/parse';
import { DEFAULT_DECK } from '../types';
import { $, esc, getSettings, go, toast, type Screen } from './ctx';

const EXAMPLE = 'I am hungry | Я голоден\nCan you help me? | Ты можешь мне помочь?\nSee you tomorrow | Увидимся завтра';

export const importScreen: Screen = async (root) => {
  const existing = (await listPhrases()).map((p) => p.en);
  root.innerHTML = `
    <div class="topbar"><button class="small" id="back">← Назад</button></div>
    <h1>Вставка списком</h1>
    <div class="card howto">
      <p><b>Как писать</b></p>
      <p>Одна фраза — одна строка. Между английской фразой и русским переводом поставьте вертикальную черту <code>|</code>. Сначала английский, потом русский:</p>
      <p class="sample"><code>I am hungry | Я голоден</code></p>
      <p class="muted">Хотите добавить пример предложения — поставьте ещё одну черту и напишите его третьим: <code>I am hungry | Я голоден | I am hungry, let's eat</code>. Строки без черты приложение не сохранит и покажет, где ошибка.</p>
    </div>
    <textarea id="text" rows="8" placeholder="${esc(EXAMPLE)}" spellcheck="false"></textarea>
    <label>Колода <input id="deck" value="${esc(getSettings().deck || DEFAULT_DECK)}" autocomplete="off"></label>
    <button class="primary" id="check">Проверить</button>
    <div id="preview"></div>`;
  $(root, '#back').addEventListener('click', () => go('#/phrases'));
  const preview = $(root, '#preview');
  let rows: ParsedRow[] = [];

  $(root, '#check').addEventListener('click', () => {
    rows = parseList($<HTMLTextAreaElement>(root, '#text').value, existing);
    if (rows.length === 0) {
      preview.innerHTML = '<p class="bad">Список пустой.</p>';
      return;
    }
    const sum = summarize(rows);
    preview.innerHTML = `
      <div class="card">
        <p class="status"><span class="ok">Готово к сохранению: ${sum.ok}</span>
        ${sum.dup ? ` · <span class="warn">Дубли: ${sum.dup}</span>` : ''}
        ${sum.error ? ` · <span class="bad">С ошибками: ${sum.error}</span>` : ''}</p>
        ${sum.dup ? '<label class="check"><input type="checkbox" id="withdups"> Добавить и дубли тоже</label>' : ''}
        ${sum.error ? '<p class="muted">Строки с ошибками не сохраняются. Исправьте их и нажмите «Проверить» ещё раз.</p>' : ''}
        <button class="primary" id="save" ${sum.ok === 0 ? 'disabled' : ''}>Сохранить (${sum.ok})</button>
      </div>
      <div class="rows">
        ${rows
          .map(
            (r) => `<div class="prow ${r.status}">
              <span class="tag">${r.status === 'ok' ? '✓' : r.status === 'dup' ? 'дубль' : 'ошибка'}</span>
              ${
                r.status === 'error'
                  ? `<span>Строка ${r.line}: ${esc(r.raw)}<br><small>${esc(r.reason ?? '')}</small></span>`
                  : `<span><b>${esc(r.en)}</b> — ${esc(r.ru)}${r.example ? `<br><small>${esc(r.example)}</small>` : ''}${
                      r.reason ? `<br><small>${esc(r.reason)}</small>` : ''
                    }</span>`
              }
            </div>`,
          )
          .join('')}
      </div>`;
    const save = $<HTMLButtonElement>(preview, '#save');
    const dups = preview.querySelector<HTMLInputElement>('#withdups');
    dups?.addEventListener('change', () => {
      const n = sum.ok + (dups.checked ? sum.dup : 0);
      save.textContent = `Сохранить (${n})`;
      save.disabled = n === 0;
    });
    save.addEventListener('click', async () => {
      const take = rows.filter((r) => r.status === 'ok' || (r.status === 'dup' && dups?.checked));
      save.disabled = true;
      await addPhrases(take.map((r) => ({ en: r.en, ru: r.ru, example: r.example, deck: $<HTMLInputElement>(root, '#deck').value })));
      toast(`Добавлено фраз: ${take.length}`);
      go('#/');
    });
  });
};
