// Язык интерфейса: русский (по умолчанию) и английский.
// Исходные тексты в коде остаются русскими, они же служат ключами. Для английского здесь словарь.
// Статичный текст на экране переводится автоматически (см. startAutoTranslate): после показа экрана
// обходим текст и подписи и меняем найденное по словарю. Строки с числами и подстановками переводятся вызовом t().
export type UiLang = 'ru' | 'en';

const STORE = 'phrases.lang';
let lang: UiLang = 'ru';

export const getLang = (): UiLang => lang;

export function setLang(l: UiLang): void {
  lang = l;
  try {
    document.documentElement.lang = l;
    localStorage.setItem(STORE, l);
  } catch {
    /* не страшно */
  }
}

/** Язык, сохранённый на этом устройстве (нужен до загрузки настроек, например на экране выбора папки). */
export function loadSavedLang(): void {
  try {
    const v = localStorage.getItem(STORE);
    if (v === 'ru' || v === 'en') setLang(v);
  } catch {
    /* не страшно */
  }
}

const EN: Record<string, string> = {
  // меню и общие
  'Небо': 'Sky',
  'Фразы': 'Phrases',
  'Настройки': 'Settings',
  'Назад': 'Back',
  'Отмена': 'Cancel',
  'Все': 'All',
  'Снять': 'Clear',
  'Удалить': 'Delete',
  'Сохранить': 'Save',
  'Русский': 'Russian',
  'Английский': 'English',
  'Что-то пошло не так. Закройте и откройте приложение.': 'Something went wrong. Close and reopen the app.',
  'Не удалось открыть хранилище данных. В приватном режиме браузера приложение не работает.':
    'Could not open data storage. The app does not work in private browsing mode.',
  // главный экран
  'Добавить': 'Add',
  'Начать': 'Start',
  'Отдых': 'Rest',
  'Повторить ещё': 'Review more',
  'Я это уже знаю': 'I already know this',
  '↶ Отменить оценку': '↶ Undo grade',
  'Я это уже знаю, не повторять': 'I already know this, do not review',
  'Больше не покажу. Вернуть можно в самой фразе.': 'Will not show it again. You can bring it back on the phrase screen.',
  'уже знаю': 'known',
  'Трудные': 'Difficult',
  '⚡ Трудная': '⚡ Difficult',
  '⚡ Пометить трудной': '⚡ Mark as difficult',
  '⚡ Трудная фраза': '⚡ Difficult phrase',
  'Повторить трудные': 'Review difficult phrases',
  'Не удалось сохранить. Проверьте место на телефоне.': 'Could not save. Check free space on the phone.',
  'Или одну фразу': 'Or a single phrase',
  'Здесь пока пусто. Каждая фраза станет огоньком.': 'It is empty here for now. Every phrase will become a light.',
  'Коснитесь огонька — он произнесёт свою фразу.': 'Tap a light and it will say its phrase.',
  'На сегодня всё. Следующие слова придут завтра.': 'All done for today. The next words come tomorrow.',
  'Небо спокойно.': 'The sky is calm.',
  'Небо спокойно. Следующий огонёк загорится через {t}.': 'The sky is calm. The next light comes on in {t}.',
  'Дни, когда вы занимались, за последнюю неделю': 'Days you practised in the last week',
  // повторение
  'Снова': 'Again',
  'Трудно': 'Hard',
  'Хорошо': 'Good',
  'Легко': 'Easy',
  'Показать': 'Show',
  'Выйти': 'Exit',
  'Повторить звук': 'Play sound again',
  '🔊 Повторить': '🔊 Repeat',
  'Осталось: {n}': 'Left: {n}',
  'Небо стало ярче': 'The sky got brighter',
  'К небу': 'To the sky',
  'Оценок за сессию: {n}': 'Ratings this session: {n}',
  'Оценок за сессию: {n} (карточек: {m})': 'Ratings this session: {n} (cards: {m})',
  '🔇 Звука нет: нет вашего файла, а голос телефона не ответил. Подсказка — в «Настройках».':
    '🔇 No sound: there is no audio file and the phone voice did not respond. See a hint in Settings.',
  'Не удалось сохранить прогресс. Проверьте место на телефоне.': 'Could not save progress. Check free space on the phone.',
  // экран «Фразы»
  '＋ Фраза': '＋ Phrase',
  '＋ Списком': '＋ List',
  'Поиск по фразам…': 'Search phrases…',
  'Все колоды': 'All decks',
  'Ничего не найдено.': 'Nothing found.',
  'Показаны первые {n}. Уточните поиск.': 'Showing the first {n}. Narrow your search.',
  '← Колоды': '← Decks',
  'В этой колоде пока нет фраз.': 'There are no phrases in this deck yet.',
  'Удалить выбранные ({n})': 'Delete selected ({n})',
  'Удалить колод: {n} — вместе со всеми их фразами, прогрессом и звуком? Это нельзя отменить.':
    'Delete {n} deck(s) with all their phrases, progress and audio? This cannot be undone.',
  'Удалить фраз: {n} — вместе с прогрессом и звуком? Это нельзя отменить.':
    'Delete {n} phrase(s) with progress and audio? This cannot be undone.',
  'Удалено фраз: {n}': 'Phrases deleted: {n}',
  'Фраза не найдена.': 'Phrase not found.',
  'Новая фраза': 'New phrase',
  'Изменить фразу': 'Edit phrase',
  'Пример (необязательно)': 'Example (optional)',
  'Колода': 'Deck',
  '＋ Новая колода…': '＋ New deck…',
  'Название новой колоды': 'New deck name',
  'Свой звук': 'Your own audio',
  'MP3, M4A или WAV. Если файла нет, фразу произнесёт голос телефона.': 'MP3, M4A or WAV. If there is no file, the phone voice will read the phrase.',
  'Английская сторона': 'English side',
  'Русская сторона': 'Russian side',
  'Выбрать файл': 'Choose file',
  'Убрать': 'Remove',
  'Файла нет': 'No file',
  '{name} (будет сохранён)': '{name} (will be saved)',
  'Удалить фразу': 'Delete phrase',
  'Заполните английский и русский.': 'Fill in both English and Russian.',
  'Сохранено': 'Saved',
  'Удалено': 'Deleted',
  'Не удалось проиграть файл.': 'Could not play the file.',
  'Звука нет.': 'No sound.',
  'Удалить фразу «{en}» вместе с прогрессом и звуком? Это нельзя отменить.': 'Delete the phrase “{en}” with its progress and audio? This cannot be undone.',
  // вставка списком
  '← Назад': '← Back',
  'Вставка списком': 'Add a list',
  'Как писать': 'How to write',
  'Одна фраза — одна строка. Между английской фразой и русским переводом поставьте вертикальную черту {bar}. Сначала английский, потом русский:':
    'One phrase per line. Put a vertical bar {bar} between the English phrase and the Russian translation. English first, then Russian:',
  'Хотите добавить пример предложения — поставьте ещё одну черту и напишите его третьим: {ex}. Строки без черты приложение не сохранит и покажет, где ошибка.':
    'To add an example sentence, put one more bar and write it third: {ex}. Lines without a bar will not be saved, and the app will show where the error is.',
  'Проверить': 'Check',
  'Список пустой.': 'The list is empty.',
  'Готово к сохранению: {n}': 'Ready to save: {n}',
  'Дубли: {n}': 'Duplicates: {n}',
  'С ошибками: {n}': 'With errors: {n}',
  'Добавить и дубли тоже': 'Add duplicates too',
  'Строки с ошибками не сохраняются. Исправьте их и нажмите «Проверить» ещё раз.': 'Lines with errors are not saved. Fix them and tap “Check” again.',
  'Сохранить ({n})': 'Save ({n})',
  'дубль': 'duplicate',
  'ошибка': 'error',
  'Строка {n}: ': 'Line {n}: ',
  'Добавлено фраз: {n}': 'Phrases added: {n}',
  'нет разделителя «|»': 'no “|” separator',
  'слишком много «|» (нужно: english | русский)': 'too many “|” (expected: english | русский)',
  'пустой английский': 'English is empty',
  'пустой русский': 'Russian is empty',
  'такая фраза уже есть': 'this phrase already exists',
  // настройки
  'Озвучивать автоматически': 'Speak automatically',
  'Тема': 'Theme',
  'Как в системе': 'System',
  'Светлая': 'Light',
  'Тёмная': 'Dark',
  'Слов в день': 'Words per day',
  'Столько слов приходит за день: сначала повторения, потом новые. У каждой колоды своя норма, у «Всех колод» — такая же одна на всех. Пропустите день — на следующий придёт вдвое больше.':
    'This many words come each day: reviews first, then new ones. Each deck has its own amount; “All decks” has the same single amount for all of them. Skip a day and the next one brings twice as many.',
  'Направление повторения': 'Review direction',
  'Оба: EN→RU и RU→EN': 'Both: EN→RU and RU→EN',
  'EN → RU (вижу английский)': 'EN → RU (I see English)',
  'RU → EN (вижу русский)': 'RU → EN (I see Russian)',
  'Колода для повторения': 'Deck to review',
  'Язык интерфейса': 'Interface language',
  'Синтез речи Android': 'Android speech synthesis',
  'Движок': 'Engine',
  'Установить голосовые данные': 'Install voice data',
  'Системные настройки синтеза речи': 'System text-to-speech settings',
  'Обновить список голосов': 'Refresh voice list',
  'Голос: {l}': 'Voice: {l}',
  'Скорость:': 'Speed:',
  '🔊 Проверить': '🔊 Test',
  'Выбрать автоматически': 'Choose automatically',
  'Браузер не умеет озвучивать текст.': 'This browser cannot read text aloud.',
  'Для этого языка в выбранном движке нет голосов. Нажмите «Установить голосовые данные» или выберите другой движок.':
    'The selected engine has no voices for this language. Tap “Install voice data” or choose another engine.',
  'Голоса для этого языка нет. Android: Настройки → Язык и ввод → Синтез речи → Google → Установить голосовые данные. iPhone: Настройки → Универсальный доступ → Устный контент → Голоса.':
    'There is no voice for this language. Android: Settings → Language & input → Text-to-speech → Google → Install voice data. iPhone: Settings → Accessibility → Spoken Content → Voices.',
  'Загружаю список голосов…': 'Loading the voice list…',
  'Голосов: {n}': 'Voices: {n}',
  'Найдено движков: {a}. Голосов: {b}.': 'Engines found: {a}. Voices: {b}.',
  'Движков синтеза речи на телефоне нет. Установите «Службы распознавания речи от Google» из Google Play.':
    'No text-to-speech engines on this phone. Install “Speech Recognition & Synthesis from Google” from Google Play.',
  '{name} (по умолчанию)': '{name} (default)',
  '{name} — нужен интернет': '{name} — needs internet',
  'Не удалось получить голоса телефона: {m}': 'Could not get phone voices: {m}',
  'Звук не пошёл. Проверьте громкость и установленный голос.': 'No sound played. Check the volume and the installed voice.',
  'Хранение данных': 'Data storage',
  'Фразы, колоды и прогресс сохраняются в выбранной папке на телефоне.': 'Phrases, decks and progress are saved in the folder you chose on the phone.',
  'Папка не выбрана': 'No folder chosen',
  'Сохраняю…': 'Saving…',
  'Сохранено в {time}': 'Saved at {time}',
  'Ещё не сохранялось': 'Not saved yet',
  'Сохранить сейчас': 'Save now',
  'Выбрать другую папку': 'Choose another folder',
  'Сохранено в папку': 'Saved to the folder',
  'Не удалось сохранить. Выберите папку заново.': 'Could not save. Choose the folder again.',
  'Папка изменена': 'Folder changed',
  'Не получилось: {m}': 'Failed: {m}',
  'Версия {v}': 'Version {v}',
  'Нет доступа к папке. Выберите её заново.': 'No access to the folder. Choose it again.',
  'Папка не выбрана.': 'No folder chosen.',
  'Выбор папки недоступен': 'Folder selection is not available',
  'В папке нет сохранённых данных': 'There is no saved data in the folder',
  'Файл с данными в папке не читается.': 'The data file in the folder cannot be read.',
  'Файл с данными в этой папке не читается, но есть прошлая копия: {n} {w}.\n\nОК — загрузить её в приложение (текущие данные в приложении будут заменены).\nОтмена — оставить то, что сейчас в приложении, и записать это в папку.':
    'The data file in this folder cannot be read, but there is an earlier copy: {n} {w}.\n\nOK — load it into the app (current data in the app will be replaced).\nCancel — keep what is in the app now and write it to the folder.',
  'Файл с данными в этой папке не читается, и прошлой копии нет.\n\nОК — записать поверх него то, что сейчас в приложении.\nОтмена — ничего не трогать и выбрать другую папку.':
    'The data file in this folder cannot be read, and there is no earlier copy.\n\nOK — write what is in the app now over it.\nCancel — leave everything as is and choose another folder.',
  // выбор папки
  'Где хранить': 'Where to keep',
  'ваши фразы?': 'your phrases?',
  'Нужен доступ': 'Access needed',
  'к папке': 'to the folder',
  'Выберите папку на телефоне. В неё приложение будет сохранять фразы, колоды и прогресс. Так они не пропадут, даже если приложение переустановить.':
    'Choose a folder on the phone. The app will save your phrases, decks and progress there, so they are not lost even if you reinstall the app.',
  'Телефон больше не разрешает приложению писать в папку{p}. Выберите её снова (можно ту же).':
    'The phone no longer lets the app write to the folder{p}. Choose it again (the same one is fine).',
  'Выбрать папку': 'Choose folder',
  'Совет: создайте для этого отдельную папку, например «Echo». Доступ нужен только к ней.':
    'Tip: create a separate folder for this, for example “Echo”. Access is needed only to it.',
  'В этой папке уже есть сохранённые данные: {n} {w}.\n\nОК — загрузить их в приложение (текущие данные в приложении будут заменены).\nОтмена — оставить то, что сейчас в приложении, и записать это в папку поверх старого файла.':
    'This folder already has saved data: {n} {w}.\n\nOK — load it into the app (current data in the app will be replaced).\nCancel — keep what is in the app now and write it to the folder over the old file.',
  'фраза': 'phrase',
  'фразы': 'phrases',
  'фраз': 'phrases',
  // единицы времени
  '{n} мин': '{n} min',
  '{n} ч': '{n} h',
  '{n} дн': '{n} d',
  '{n} мес': '{n} mo',
  '{n} г': '{n} y',
};

/** Перевести строку; в {скобках} подставляются значения. Для русского ключ возвращается как есть. */
export function t(ru: string, vars?: Record<string, string | number>): string {
  let s = lang === 'en' ? (EN[ru] ?? ru) : ru;
  if (vars) for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}

// ---------- автоперевод готового экрана ----------

// Тексты пользователя (фразы, названия колод) не трогаем: даже если совпадут со словарём.
const SKIP = '.item, .peek, .flash .text, .flash .example, .prow, textarea, input, code, script, style, [data-user]';
const ATTRS = ['placeholder', 'aria-label', 'title'];

function translateText(node: Text): void {
  const raw = node.nodeValue ?? '';
  const key = raw.replace(/\s+/g, ' ').trim();
  if (!key) return;
  const en = EN[key];
  if (en === undefined) return;
  const lead = raw.match(/^\s*/)![0];
  const trail = raw.match(/\s*$/)![0];
  node.nodeValue = lead + en + trail;
}

function skipped(el: Element | null): boolean {
  return !!el && !!el.closest(SKIP);
}

/** Перевести поддерево (если выбран английский). */
export function translateTree(root: Node): void {
  if (lang !== 'en') return;
  if (root.nodeType === Node.TEXT_NODE) {
    if (!skipped(root.parentElement)) translateText(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (skipped(el)) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  for (const tx of texts) if (!skipped(tx.parentElement)) translateText(tx);
  const withAttr = [el, ...el.querySelectorAll('[placeholder],[aria-label],[title]')];
  for (const e of withAttr) {
    if (skipped(e)) continue;
    for (const a of ATTRS) {
      const v = e.getAttribute(a);
      if (v && EN[v] !== undefined) e.setAttribute(a, EN[v]);
    }
  }
}

let observer: MutationObserver | null = null;

/** Следить за страницей: всё, что нарисовано или изменено, переводится по словарю. */
export function startAutoTranslate(): void {
  if (observer) return;
  observer = new MutationObserver((records) => {
    if (lang !== 'en') return;
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach((n) => translateTree(n));
      else if (r.type === 'characterData') translateTree(r.target);
      else if (r.type === 'attributes') translateTree(r.target);
    }
    observer?.takeRecords(); // собственные правки не разбираем повторно
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });
  translateTree(document.body);
}
