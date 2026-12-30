import { folderEnabled, getMeta, onStatusChange, saveToFolder } from '../storage/folderStore';
import { pickFolderFlow } from './folder';
import { reviewsPerDay } from './home';
import { isNative, nativeEngines, nativeOpenInstall, nativeOpenSettings, nativeVoices } from '../speech/native';
import { speakText } from '../speech/tts';
import { speechSupported, voiceMatchesLang, watchVoices } from '../speech/voices';
import { stopAll } from '../speech/player';
import { listPhrases } from '../db/repo';
import { getLang, t } from '../i18n';
import type { DirectionSetting, Lang, Settings } from '../types';
import { $, esc, getSettings, patchSettings, toast, type Screen } from './ctx';

const SAMPLE: Record<Lang, string> = { en: 'Hello! How are you today?', ru: 'Привет! Как у тебя дела?' };
const NAME: Record<Lang, string> = { en: 'Английский', ru: 'Русский' };

const THEMES: Array<[Settings['theme'], string]> = [['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']];

export const settingsScreen: Screen = (root) => {
  const s = getSettings();
  root.innerHTML = `
    <h1>Настройки</h1>
    <div class="card">
      <h2 id="theme-h">Тема</h2>
      <div class="seg" role="group" aria-labelledby="theme-h">
        ${THEMES.map(([v, name]) => `<button type="button" data-theme-pick="${v}" aria-pressed="${s.theme === v}">${name}</button>`).join('')}
      </div>
    </div>
    <div class="card">
      <label class="check"><input type="checkbox" id="auto" ${s.autoSpeak ? 'checked' : ''}> Озвучивать автоматически</label>
      <label>Язык интерфейса
        <select id="lang" data-user><option value="ru">Русский</option><option value="en">English</option></select>
      </label>
      <label>Новых фраз в день <input type="number" id="newPerDay" min="0" max="200" inputmode="numeric" value="${s.newPerDay}"></label>
      <label>Повторений в день <input type="number" id="reviewsPerDay" min="0" max="2000" inputmode="numeric" value="${reviewsPerDay()}"></label>
      <p class="muted" id="rpd-help">Если накопится столько повторений, новые фразы не добавляются, пока вы их не разберёте.</p>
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
      <h2>${t('Голос: {l}', { l: t(NAME[l]) })}</h2>
      <select data-voice></select>
      <label>Скорость: <span data-rate-text></span>
        <input type="range" data-rate min="0.5" max="1.5" step="0.1" value="${s.voices[l].rate}"></label>
      <button data-test>🔊 Проверить</button>
      <p class="muted" data-help></p>
    </div>`,
      )
      .join('')}
    <div class="card" id="folder-card" hidden>
      <h2>Хранение данных</h2>
      <p class="muted">Фразы, колоды и прогресс сохраняются в выбранной папке на телефоне.</p>
      <p><b id="folder-name"></b></p>
      <p class="status" id="folder-status"></p>
      <button id="folder-save">Сохранить сейчас</button>
      <button id="folder-change">Выбрать другую папку</button>
    </div>
    <p class="muted center version">${t('Версия {v}', { v: __APP_VERSION__ })}</p>`;

  const themeBtns = root.querySelectorAll<HTMLElement>('[data-theme-pick]');
  themeBtns.forEach((b) =>
    b.addEventListener('click', () => {
      themeBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      void patchSettings({ theme: b.dataset.themePick as Settings['theme'] });
    }),
  );
  $<HTMLSelectElement>(root, '#dir').value = s.direction;
  $<HTMLSelectElement>(root, '#lang').value = s.lang;
  $(root, '#lang').addEventListener('change', (e) => {
    void patchSettings({ lang: (e.target as HTMLSelectElement).value as 'ru' | 'en' }).then(() => window.dispatchEvent(new Event('langchange')));
  });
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
    // Пока лимит повторений не менялся вручную, он остаётся в 10 раз больше новых.
    void patchSettings({ newPerDay: n });
    if (getSettings().reviewsPerDay === null) $<HTMLInputElement>(root, '#reviewsPerDay').value = String(reviewsPerDay());
  });
  $(root, '#reviewsPerDay').addEventListener('change', (e) => {
    const raw = (e.target as HTMLInputElement).value.trim();
    if (raw === '') {
      void patchSettings({ reviewsPerDay: null });
      (e.target as HTMLInputElement).value = String(reviewsPerDay());
      return;
    }
    const n = Math.max(0, Math.min(2000, Math.floor(Number(raw) || 0)));
    void patchSettings({ reviewsPerDay: n });
    (e.target as HTMLInputElement).value = String(n);
  });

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
              : t('Голосов: {n}', { n: list.length });
    }
  }

  let stopWatch = () => {};
  async function loadNative(): Promise<void> {
    try {
      const engine = getSettings().ttsEngine;
      const [engines, voices] = await Promise.all([nativeEngines(engine), nativeVoices(engine)]);
      const sel = $<HTMLSelectElement>(root, '#engine');
      sel.innerHTML = engines
        .map((e) => `<option value="${esc(e.name)}">${esc(e.isDefault ? t('{name} (по умолчанию)', { name: e.label }) : e.label)}</option>`)
        .join('');
      sel.value = engine && engines.some((e) => e.name === engine) ? engine : engines.find((e) => e.isDefault)?.name ?? '';
      $(root, '#engine-help').textContent = engines.length
        ? t('Найдено движков: {a}. Голосов: {b}.', { a: engines.length, b: voices.length })
        : 'Движков синтеза речи на телефоне нет. Установите «Службы распознавания речи от Google» из Google Play.';
      items = voices.map((v) => ({
        id: v.name,
        label: v.network ? t('{name} — нужен интернет', { name: `${v.name} (${v.lang})` }) : `${v.name} (${v.lang})`,
        lang: v.lang,
      }));
      loadError = '';
    } catch (e) {
      items = [];
      loadError = t('Не удалось получить голоса телефона: {m}', { m: e instanceof Error ? e.message : String(e) });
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

  // ---- папка с данными (только в APK) ----
  let offFolder = () => {};
  if (folderEnabled()) {
    const card = $(root, '#folder-card');
    card.hidden = false;
    const drawFolder = () => {
      const m = getMeta();
      $(root, '#folder-name').textContent = m.folder ? '📁 ' + m.folder.name : 'Папка не выбрана';
      const st = $(root, '#folder-status');
      st.className = 'status ' + (m.error ? 'bad' : m.dirty ? 'warn' : 'ok');
      st.textContent = m.error
        ? t(m.error)
        : m.dirty
          ? 'Сохраняю…'
          : m.lastSavedAt
            ? t('Сохранено в {time}', { time: new Date(m.lastSavedAt).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'ru-RU', { hour: '2-digit', minute: '2-digit' }) })
            : 'Ещё не сохранялось';
    };
    drawFolder();
    offFolder = onStatusChange(drawFolder);
    $(root, '#folder-save').addEventListener('click', async () => {
      try {
        await saveToFolder();
        toast('Сохранено в папку');
      } catch {
        toast('Не удалось сохранить. Выберите папку заново.');
      }
    });
    $(root, '#folder-change').addEventListener('click', async () => {
      try {
        if (await pickFolderFlow()) {
          drawFolder();
          toast('Папка изменена');
          location.hash = '#/';
        }
      } catch (e) {
        toast(t('Не получилось: {m}', { m: t(e instanceof Error ? e.message : String(e)) }));
      }
    });
  }

  return () => {
    offFolder();
    stopWatch();
    stopAll();
  };
};
