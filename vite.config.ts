import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Номер версии растёт сам: 1.<число изменений в git>. Он одинаковый у сайта и APK, собранных из одного кода.
// В GitHub Actions для этого нужна полная история (fetch-depth: 0).
function version(): string {
  try {
    return '1.' + execSync('git rev-list --count HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'dev';
  }
}
const d = new Date();
const stamp = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(`${version()} (${stamp})`) },
  // Относительные пути: сайт работает и в корне домена, и в подпапке (GitHub Pages).
  base: './',
  server: { host: true, port: 5173 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg', 'favicon-48.png'],
      manifest: {
        name: 'Echo',
        short_name: 'Echo',
        description: 'Заучивание английских фраз',
        lang: 'ru',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#070a12',
        theme_color: '#070a12',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg}'], navigateFallback: 'index.html' },
    }),
  ],
});
