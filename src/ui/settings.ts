import { backupFileName, buildBackup, parseBackup, restoreBackup, BackupError } from '../backup/backup';
import { isNative, nativeEngines, nativeOpenInstall, nativeOpenSettings, nativeVoices } from '../speech/native';
import { speakText } from '../speech/tts';
import { speechSupported, voiceMatchesLang, watchVoices } from '../speech/voices';
import { stopAll } from '../speech/player';
import { listPhrases } from '../db/repo';
import type { DirectionSetting, Lang, Settings } from '../types';
import { $, esc, getSettings, initSettings, patchSettings, toast, type Screen } from './ctx';

const SAMPLE: Record<Lang, string> = { en: 'Hello! How are you today?', ru: 'Привет! Как у тебя дела?' };
const NAME: Record<Lang, string> = { en: 'Английский', ru: 'Русский' };

export const settingsScreen: Screen = (root) => {
  const s = getSettings();
  root.innerHTML = `
    <h1>Настройки</h1>
    <div class="card">
      <label class="check"><input type="checkbox" id="auto" ${s.autoSpeak ? 'checked' : ''}> Озвучивать автоматически</label>
      <label>Новых фраз в день <input type="number" id="newPerDay" min="0" max="200" inputmode="numeric" value="${s.newPerDay}"></label>
      <label>Направление повторения
        <select id="dir">
          <option value="both">Оба: EN→RU и RU→EN</option>
          <option value="en-ru">EN → RU (вижу английский)</option>
          <option value="ru-en">RU → EN (вижу русский)</option>
        </select>
      </label>
      <label>Колода для повторения
        <select id="deck"><option value="">Все колоды</option></select>
      </label>
      <label>Тема
        <select id="theme">
          <option value="auto">Как в телефоне</option>
          <option value="light">Светлая</option>
          <option value="dark">Тёмная</option>
        </select>
      </label>
    </div>
    <div class="card" id="engine-card" hidden>
      <h2>Синтез речи Android</h2>
      <label>Движок
        <select id="engine"></select>
      </label>
      <p class="muted" id="engine-help"></p>
      <button id="tts-install">Установить голосовые данные</button>
      <button id="tts-settings">Системные настройки синтеза речи</button>
      <button id="tts-refresh">Обновить список голосов</button>
    </div>
    ${(['en', 'ru'] as Lang[])
      .map(
        (l) => `<div class="card" data-lang="${l}">
      <h2>Голос: ${NAME[l]}</h2>
      <select data-voice></select>
      <label>Скорость: <span data-rate-text></span>
        <input type="range" data-rate min="0.5" max="1.5" step="0.1" value="${s.voices[l].rate}"></label>
      <button data-test>🔊 Проверить</button>
      <p class="muted" data-help></p>
    </div>`,
      )
      .join('')}
    <div class="card">
      <h2>Резервная копия</h2>
      <p class="muted">Один файл: фразы, прогресс и аудио. Храните его у себя — в приложение и на сайт он не попадает.</p>
      <button id="export">⬇ Сохранить копию в файл</button>
      <button id="import">⬆ Загрузить копию из файла</button>
      <input type="file" id="file" accept=".json,application/json" hidden>
      <p id="bk-msg" class="status"></p>
    </div>
    <p class="muted center" id="storage"></p>`;

  $<HTMLSelectElement>(root, '#theme').value = s.theme;
  $<HTMLSelectElement>(root, '#dir').value = s.direction;
  $(root, '#dir').addEventListener('change', (e) =>
    void patchSettings({ direction: (e.target as HTMLSelectElement).value as DirectionSetting }),
  );
  void listPhrases().then((all) => {
    const deckSel = $<HTMLSelectElement>(root, '#deck');
    const names = [...new Set(all.map((p) => p.deck))].sort((a, b) => a.localeCompare(b, 'ru'));
    deckSel.innerHTML =
      '<option value="">Все колоды</option>' + names.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    deckSel.value = names.includes(s.deck) ? s.deck : '';
    deckSel.addEventListener('change', () => void patchSettings({ deck: deckSel.value }));
  });
  $(root, '#auto').addEventListener('change', (e) => void patchSettings({ autoSpeak: (e.target as HTMLInputElement).checked }));
  $(root, '#newPerDay').addEventListener('change', (e) => {
    const n = Math.max(0, Math.min(200, Math.floor(Number((e.target as HTMLInputElement).value) || 0)));
    void patchSettings({ newPerDay: n });
  });
  $(root, '#theme').addEventListener('change', (e) =>
    void patchSettings({ theme: (e.target as HTMLSelectElement).value as Settings['theme'] }),
  );

  // ---- голоса ----
  interface VoiceItem {
    id: string;
    label: string;
    lang: string;
  }
  let items: VoiceItem[] = [];
  let loadError = '';
  const native = isNative();

  function drawVoices(): void {
    for (const l of ['en', 'ru'] as Lang[]) {
      const box = $(root, `[data-lang="${l}"]`);
      const sel = $<HTMLSelectElement>(box, '[data-voice]');
      const list = items.filter((v) => voiceMatchesLang(v, l)).sort((a, b) => a.label.localeCompare(b.label));
      sel.innerHTML =
        `<option value="">Выбрать автоматически</option>` +
        list.map((v) => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('');
      const cur = getSettings().voices[l].uri;
      sel.value = list.some((v) => v.id === cur) ? cur : '';
      $(box, '[data-help]').textContent = loadError
        ? loadError
        : !native && !speechSupported()
          ? 'Браузер не умеет озвучивать текст.'
          : items.length && !list.length
            ? native
              ? 'Для этого языка в выбранном движке нет голосов. Нажмите «Установить голосовые данные» или выберите другой движок.'
              : 'Голоса для этого языка нет. Android: Настройки → Язык и ввод → Синтез речи → Google → Установить голосовые данные. iPhone: Настройки → Универсальный доступ → Устный контент → Голоса.'
            : native && !items.length
              ? 'Загружаю список голосов…'
              : `Голосов: ${list.length}`;
    }
  }

  let stopWatch = () => {};
  async function loadNative(): Promise<void> {
    try {
      const engine = getSettings().ttsEngine;
      const [engines, voices] = await Promise.all([nativeEngines(engine), nativeVoices(engine)]);
      const sel = $<HTMLSelectElement>(root, '#engine');
      sel.innerHTML = engines
        .map((e) => `<option value="${esc(e.name)}">${esc(e.label)}${e.isDefault ? ' (по умолчанию)' : ''}</option>`)
        .join('');
      sel.value = engine && engines.some((e) => e.name === engine) ? engine : engines.find((e) => e.isDefault)?.name ?? '';
      $(root, '#engine-help').textContent = engines.length
        ? `Найдено движков: ${engines.length}. Голосов: ${voices.length}.`
        : 'Движков синтеза речи на телефоне нет. Установите «Службы распознавания речи от Google» из Google Play.';
      items = voices.map((v) => ({
        id: v.name,
        label: `${v.name} (${v.lang})${v.network ? ' — нужен интернет' : ''}`,
        lang: v.lang,
      }));
      loadError = '';
    } catch (e) {
      items = [];
      loadError = 'Не удалось получить голоса телефона: ' + (e instanceof Error ? e.message : String(e));
      $(root, '#engine-help').textContent = loadError;
    }
    drawVoices();
  }

  if (native) {
    $(root, '#engine-card').hidden = false;
    $(root, '#engine').addEventListener('change', async (e) => {
      await patchSettings({ ttsEngine: (e.target as HTMLSelectElement).value });
      await loadNative();
    });
    $(root, '#tts-install').addEventListener('click', () => void nativeOpenInstall().catch((e) => toast(String(e.message ?? e))));
    $(root, '#tts-settings').addEventListener('click', () => void nativeOpenSettings().catch((e) => toast(String(e.message ?? e))));
    $(root, '#tts-refresh').addEventListener('click', () => void loadNative());
    void loadNative();
  } else {
    stopWatch = watchVoices((v) => {
      items = v.map((x) => ({ id: x.voiceURI, label: `${x.name} (${x.lang})`, lang: x.lang }));
      drawVoices();
    });
  }

  for (const l of ['en', 'ru'] as Lang[]) {
    const box = $(root, `[data-lang="${l}"]`);
    const rate = $<HTMLInputElement>(box, '[data-rate]');
    const rateText = $(box, '[data-rate-text]');
    const showRate = () => (rateText.textContent = Number(rate.value).toFixed(1) + '×');
    showRate();
    const setVoice = (patch: Partial<Settings['voices'][Lang]>) => {
      const cur = getSettings().voices;
      void patchSettings({ voices: { ...cur, [l]: { ...cur[l], ...patch } } });
    };
    $(box, '[data-voice]').addEventListener('change', (e) => setVoice({ uri: (e.target as HTMLSelectElement).value }));
    rate.addEventListener('input', showRate);
    rate.addEventListener('change', () => setVoice({ rate: Number(rate.value) }));
    $(box, '[data-test]').addEventListener('click', async () => {
      const ok = await speakText(SAMPLE[l], l, {
        voiceId: $<HTMLSelectElement>(box, '[data-voice]').value,
        rate: Number(rate.value),
      });
      if (!ok) toast('Звук не пошёл. Проверьте громкость и установленный голос.');
    });
  }
  drawVoices();

  // ---- резервная копия ----
  const msg = $(root, '#bk-msg');
  $(root, '#export').addEventListener('click', async () => {
    msg.className = 'status';
    msg.textContent = 'Готовлю файл…';
    try {
      const data = await buildBackup();
      const json = JSON.stringify(data);
      const name = backupFileName();
      const { Capacitor } = await import('@capacitor/core');
      if (Capacitor.isNativePlatform()) {
        // В приложении для Android обычное скачивание не работает: сохраняем файл и открываем «Поделиться»
        // (там можно выбрать «Сохранить на диск», Google Диск, Telegram и т. п.).
        const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
        const { Share } = await import('@capacitor/share');
        const saved = await Filesystem.writeFile({ path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
        await Share.share({ title: name, files: [saved.uri] });
      } else {
        const blob = new Blob([json], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      msg.className = 'status ok';
      msg.textContent = `Готово: фраз ${data.phrases.length}, аудио ${data.audio.length}. Файл: ${name}.`;
    } catch {
      msg.className = 'status bad';
      msg.textContent = 'Не удалось сделать копию.';
    }
  });
  const file = $<HTMLInputElement>(root, '#file');
  $(root, '#import').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const data = parseBackup(await f.text());
      if (!confirm(`В файле: фраз ${data.phrases.length}, аудио ${data.audio.length}.\nВсе текущие данные в приложении будут ЗАМЕНЕНЫ. Продолжить?`)) return;
      const r = await restoreBackup(data);
      await initSettings();
      msg.className = 'status ok';
      msg.textContent = `Загружено: фраз ${r.phrases}, карточек ${r.cards}, аудио ${r.audio}.`;
    } catch (e) {
      msg.className = 'status bad';
      msg.textContent = e instanceof BackupError ? e.message : 'Не удалось загрузить файл.';
    }
  });

  // ---- сведения о хранилище ----
  void (async () => {
    const st = navigator.storage;
    if (!st?.persist) return;
    const persisted = (await st.persisted?.()) || (await st.persist());
    $(root, '#storage').textContent = persisted
      ? 'Данные защищены от автоудаления браузером.'
      : 'Браузер может удалить данные при нехватке места — делайте резервную копию.';
  })();

  return () => {
    stopWatch();
    stopAll();
  };
};
