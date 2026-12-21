import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Относительные пути: сайт работает и в корне домена, и в подпапке (GitHub Pages).
  base: './',
  server: { host: true, port: 5173 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Фразы',
        short_name: 'Фразы',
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
