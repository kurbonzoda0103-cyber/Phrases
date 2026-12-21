import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { configureFolderStore, localStorageMeta, startupSync } from './storage/folderStore';
import { isAndroidApp, nativeFolderBackend } from './storage/nativeFolder';
import { initSettings, type Screen } from './ui/ctx';
import { showFolderSetup } from './ui/folder';
import { homeScreen } from './ui/home';
import { importScreen } from './ui/import';
import { deckScreen, editScreen, phrasesScreen } from './ui/phrases';
import { reviewScreen } from './ui/review';
import { settingsScreen } from './ui/settings';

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

const app = document.getElementById('app')!;
app.innerHTML = `
  <main id="view"></main>
  <nav id="nav">
    <a href="#/" data-nav="home">🏠<span>Главная</span></a>
    <a href="#/phrases" data-nav="phrases">📚<span>Фразы</span></a>
    <a href="#/settings" data-nav="settings">⚙️<span>Настройки</span></a>
  </nav>`;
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
