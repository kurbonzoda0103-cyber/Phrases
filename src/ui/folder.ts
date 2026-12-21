// Экран выбора папки: при первом запуске в APK и если доступ к папке потерян.
import {
  chooseFolder,
  getFolder,
  inspectFolder,
  loadFromFolder,
  saveToFolder,
} from '../storage/folderStore';
import { initSettings, $, esc } from './ctx';

function plural(n: number): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'фраза';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'фразы';
  return 'фраз';
}

/**
 * Выбор папки и первичная синхронизация. Вызывает `onDone`, когда папка выбрана и данные согласованы.
 * Если в папке уже есть данные, спрашивает, что с ними делать.
 */
export async function pickFolderFlow(): Promise<boolean> {
  try {
    await chooseFolder();
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return false;
    throw e;
  }
  const found = await inspectFolder();
  if (found && found.phrases > 0) {
    const load = confirm(
      `В этой папке уже есть сохранённые данные: ${found.phrases} ${plural(found.phrases)}.\n\n` +
        'ОК — загрузить их в приложение (текущие данные в приложении будут заменены).\n' +
        'Отмена — оставить то, что сейчас в приложении, и записать это в папку поверх старого файла.',
    );
    if (load) {
      await loadFromFolder();
      await initSettings();
      return true;
    }
  }
  await saveToFolder();
  return true;
}

export function showFolderSetup(root: HTMLElement, reason: 'first' | 'lost'): Promise<void> {
  return new Promise((resolve) => {
    const prev = getFolder();
    root.innerHTML = `
      <section class="hero welcome rise">
        <div class="sun" aria-hidden="true">📁</div>
        <h1 class="title">${reason === 'first' ? 'Где хранить<br>ваши фразы?' : 'Нужен доступ<br>к папке'}</h1>
        <p class="lead">${
          reason === 'first'
            ? 'Выберите папку на телефоне. В неё приложение будет сохранять фразы, колоды и прогресс. Так они не пропадут, даже если приложение переустановить.'
            : `Телефон больше не разрешает приложению писать в папку${prev ? ` «${esc(prev.name)}»` : ''}. Выберите её снова (можно ту же).`
        }</p>
        <button class="primary cta" id="pick">Выбрать папку</button>
        <p class="note" id="err"></p>
      </section>
      <p class="muted center">Совет: создайте для этого отдельную папку, например «Фразы». Доступ нужен только к ней.</p>`;
    const btn = $<HTMLButtonElement>(root, '#pick');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      $(root, '#err').textContent = '';
      try {
        if (await pickFolderFlow()) return resolve();
      } catch (e) {
        $(root, '#err').textContent = 'Не получилось: ' + (e instanceof Error ? e.message : String(e));
      }
      btn.disabled = false;
    });
  });
}
