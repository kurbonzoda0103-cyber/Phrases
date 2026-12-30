import '@fontsource/manrope/cyrillic-400.css';
import '@fontsource/manrope/cyrillic-600.css';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/spectral/cyrillic-400.css';
import '@fontsource/spectral/cyrillic-400-italic.css';
import '@fontsource/spectral/latin-400.css';
import '@fontsource/spectral/latin-400-italic.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { loadSavedLang, startAutoTranslate } from './i18n';
import { configureFolderStore, localStorageMeta, startupSync } from './storage/folderStore';
import { isAndroidApp, nativeFolderBackend } from './storage/nativeFolder';
import { initSettings, type Screen } from './ui/ctx';
import { showFolderSetup } from './ui/folder';
import { homeScreen } from './ui/home';
import { importScreen } from './ui/import';
import { deckScreen, editScreen, phrasesScreen } from './ui/phrases';
import { reviewScreen } from './ui/review';
import { settingsScreen } from './ui/settings';
import { watchSystemTheme } from './ui/theme';

// Обновления приложения ставятся сами; данные лежат в IndexedDB и обновлением не затрагиваются.
registerSW({ immediate: true });

const routes: Record<string, { screen: Screen; nav?: string }> = {
  '': { screen: homeScreen, nav: 'home' },
  review: { screen: reviewScreen },
  phrases: { screen: phrasesScreen, nav: 'phrases' },
  deck: { screen: deckScreen, nav: 'phrases' },
  phrase: { screen: editScreen, nav: 'phrases' },
  import: { screen: importScreen, nav: 'phrases' },
  settings: { screen: settingsScreen, nav: 'settings' },
};

const NAV_HTML = `
    <a href="#/" data-nav="home"><i class="ni ni-sky"></i><span>Небо</span></a>
    <a href="#/phrases" data-nav="phrases"><i class="ni ni-list"></i><span>Фразы</span></a>
    <a href="#/settings" data-nav="settings"><i class="ni ni-gear"></i><span>Настройки</span></a>`;
loadSavedLang();
watchSystemTheme();
const app = document.getElementById('app')!;
app.innerHTML = `<main id="view"></main><nav id="nav">${NAV_HTML}</nav>`;
startAutoTranslate();
const view = document.getElementById('view')!;
const nav = document.getElementById('nav')!;

let cleanup: (() => void) | void;
let token = 0;

async function render(): Promise<void> {
  const mine = ++token;
  const [, name = '', param] = location.hash.split('/');
  const route = routes[name] ?? routes[''];
  if (cleanup) cleanup();
  cleanup = undefined;
  view.innerHTML = '';
  nav.hidden = route.screen === reviewScreen;
  document.body.classList.toggle('on-home', route.screen === homeScreen);
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.nav === route.nav));
  window.scrollTo(0, 0);
  try {
    const c = await route.screen(view, param ? decodeURIComponent(param) : undefined);
    if (mine !== token) {
      if (typeof c === 'function') c(); // экран уже сменился
      return;
    }
    cleanup = typeof c === 'function' ? c : undefined;
  } catch (e) {
    console.error(e);
    view.innerHTML = '<div class="card"><p class="bad">Что-то пошло не так. Закройте и откройте приложение.</p></div>';
  }
}

window.addEventListener('hashchange', () => void render());
window.addEventListener('rerender', () => void render()); // экран просит показать себя заново
// Язык сменили в настройках: подписи меню собираем заново (русские, автоперевод сделает остальное) и перерисовываем экран.
window.addEventListener('langchange', () => {
  nav.innerHTML = NAV_HTML;
  void render();
});

async function boot(): Promise<void> {
  try {
    // В APK данные хранятся в папке, выбранной пользователем. В обычном браузере папки нет.
    if (isAndroidApp()) configureFolderStore(nativeFolderBackend(), localStorageMeta());
    await initSettings();
    const state = await startupSync();
    if (state === 'need-folder' || state === 'lost-access') {
      nav.hidden = true;
      await showFolderSetup(view, state === 'need-folder' ? 'first' : 'lost');
      await initSettings();
    }
  } catch (e) {
    console.error(e);
    view.innerHTML =
      '<div class="card"><p class="bad">Не удалось открыть хранилище данных. В приватном режиме браузера приложение не работает.</p></div>';
    return;
  }
  void navigator.storage?.persist?.(); // просим браузер не удалять данные при нехватке места
  await render();
}
void boot();
