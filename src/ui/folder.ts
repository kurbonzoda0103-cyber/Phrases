// Экран выбора папки: при первом запуске в APK и если доступ к папке потерян.
import {
  cancelChoice,
  chooseFolder,
  getFolder,
  getMeta,
  inspectFolder,
  loadFromFolder,
  saveToFolder,
} from '../storage/folderStore';
import { t } from '../i18n';
import { initSettings, $, esc } from './ctx';

function plural(n: number): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'фраза';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'фразы';
  return 'фраз';
}

/**
 * Выбор папки и первичная синхронизация. Вызывает `onDone`, когда папка выбрана и данные согласованы.
 * Если в папке уже есть данные или файл в ней не читается, спрашивает, что делать: молча ничего не затирает.
 */
export async function pickFolderFlow(): Promise<boolean> {
  const before = getMeta();
  try {
    await chooseFolder();
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return false;
    throw e;
  }
  try {
    if (await settle()) return true;
  } catch (e) {
    cancelChoice(before);
    throw e;
  }
  cancelChoice(before);
  return false;
}

/** Согласовать данные приложения и выбранной папки. false — пользователь решил эту папку не трогать. */
async function settle(): Promise<boolean> {
  const found = await inspectFolder();
  if (found.file && found.phrases > 0) {
    const load = confirm(
      t(
        found.damaged
          ? 'Файл с данными в этой папке не читается, но есть прошлая копия: {n} {w}.\n\nОК — загрузить её в приложение (текущие данные в приложении будут заменены).\nОтмена — оставить то, что сейчас в приложении, и записать это в папку.'
          : 'В этой папке уже есть сохранённые данные: {n} {w}.\n\nОК — загрузить их в приложение (текущие данные в приложении будут заменены).\nОтмена — оставить то, что сейчас в приложении, и записать это в папку поверх старого файла.',
        { n: found.phrases, w: t(plural(found.phrases)) },
      ),
    );
    if (load) {
      await loadFromFolder(found.file);
      await initSettings();
      return true;
    }
  } else if (found.damaged) {
    const overwrite = confirm(
      t('Файл с данными в этой папке не читается, и прошлой копии нет.\n\nОК — записать поверх него то, что сейчас в приложении.\nОтмена — ничего не трогать и выбрать другую папку.'),
    );
    if (!overwrite) return false;
  }
  await saveToFolder();
  return true;
}

export function showFolderSetup(root: HTMLElement, reason: 'first' | 'lost'): Promise<void> {
  return new Promise((resolve) => {
    const prev = getFolder();
    root.innerHTML = `
      <section class="hero welcome rise">
        <div class="sun" aria-hidden="true">✦</div>
        <h1 class="title">${reason === 'first' ? 'Где хранить<br>ваши фразы?' : 'Нужен доступ<br>к папке'}</h1>
        <p class="lead">${
          reason === 'first'
            ? 'Выберите папку на телефоне. В неё приложение будет сохранять фразы, колоды и прогресс. Так они не пропадут, даже если приложение переустановить.'
            : t('Телефон больше не разрешает приложению писать в папку{p}. Выберите её снова (можно ту же).', { p: prev ? ` «${esc(prev.name)}»` : '' })
        }</p>
        <button class="primary cta" id="pick">Выбрать папку</button>
        <p class="note" id="err"></p>
      </section>
      <p class="muted center">Совет: создайте для этого отдельную папку, например «Echo». Доступ нужен только к ней.</p>`;
    const btn = $<HTMLButtonElement>(root, '#pick');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      $(root, '#err').textContent = '';
      try {
        if (await pickFolderFlow()) return resolve();
      } catch (e) {
        $(root, '#err').textContent = t('Не получилось: {m}', { m: t(e instanceof Error ? e.message : String(e)) });
      }
      btn.disabled = false;
    });
  });
}
