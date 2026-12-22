import { addPhrases, listPhrases } from '../db/repo';
import { parseList, summarize, type ParsedRow } from '../import/parse';
import { t } from '../i18n';
import { DEFAULT_DECK } from '../types';
import { $, bindDeckPicker, deckPickerHtml, esc, getSettings, go, toast, type Screen } from './ctx';

const EXAMPLE = 'I am hungry | Я голоден\nCan you help me? | Ты можешь мне помочь?\nSee you tomorrow | Увидимся завтра';

export const importScreen: Screen = async (root) => {
  const all = await listPhrases();
  const existing = all.map((p) => p.en);
  const existingDecks = [...new Set(all.map((p) => p.deck))];
  root.innerHTML = `
    <div class="topbar"><button class="small" id="back">← Назад</button></div>
    <h1>Вставка списком</h1>
    <div class="card howto">
      <p><b>Как писать</b></p>
      <p>${t('Одна фраза — одна строка. Между английской фразой и русским переводом поставьте вертикальную черту {bar}. Сначала английский, потом русский:', { bar: '<code>|</code>' })}</p>
      <p class="sample"><code>I am hungry | Я голоден</code></p>
      <p class="muted">${t('Хотите добавить пример предложения — поставьте ещё одну черту и напишите его третьим: {ex}. Строки без черты приложение не сохранит и покажет, где ошибка.', { ex: "<code>I am hungry | Я голоден | I am hungry, let's eat</code>" })}</p>
    </div>
    <textarea id="text" rows="8" placeholder="${esc(EXAMPLE)}" spellcheck="false"></textarea>
    ${deckPickerHtml([DEFAULT_DECK, ...existingDecks], getSettings().deck || DEFAULT_DECK)}
    <button class="primary" id="check">Проверить</button>
    <div id="preview"></div>`;
  const pickedDeck = bindDeckPicker(root);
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
        <p class="status"><span class="ok">${t('Готово к сохранению: {n}', { n: sum.ok })}</span>
        ${sum.dup ? ` · <span class="warn">${t('Дубли: {n}', { n: sum.dup })}</span>` : ''}
        ${sum.error ? ` · <span class="bad">${t('С ошибками: {n}', { n: sum.error })}</span>` : ''}</p>
        ${sum.dup ? '<label class="check"><input type="checkbox" id="withdups"> Добавить и дубли тоже</label>' : ''}
        ${sum.error ? '<p class="muted">Строки с ошибками не сохраняются. Исправьте их и нажмите «Проверить» ещё раз.</p>' : ''}
        <button class="primary" id="save" ${sum.ok === 0 ? 'disabled' : ''}>${t('Сохранить ({n})', { n: sum.ok })}</button>
      </div>
      <div class="rows">
        ${rows
          .map(
            (r) => `<div class="prow ${r.status}">
              <span class="tag">${r.status === 'ok' ? '✓' : r.status === 'dup' ? t('дубль') : t('ошибка')}</span>
              ${
                r.status === 'error'
                  ? `<span>${t('Строка {n}: ', { n: r.line })}${esc(r.raw)}<br><small>${esc(r.reason ?? '')}</small></span>`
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
      save.textContent = t('Сохранить ({n})', { n });
      save.disabled = n === 0;
    });
    save.addEventListener('click', async () => {
      const take = rows.filter((r) => r.status === 'ok' || (r.status === 'dup' && dups?.checked));
      save.disabled = true;
      await addPhrases(take.map((r) => ({ en: r.en, ru: r.ru, example: r.example, deck: pickedDeck() })));
      toast(t('Добавлено фраз: {n}', { n: take.length }));
      go('#/');
    });
  });
};
