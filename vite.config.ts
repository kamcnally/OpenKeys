import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// `base` can be overridden to serve from a sub-path: BASE=/OpenKeys/ npm run build
const base = process.env.BASE ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
      manifest: {
        name: 'OpenKeys — piano teacher',
        short_name: 'OpenKeys',
        description: 'A free, open-source piano teacher in your browser. It listens through your microphone or MIDI keyboard.',
        categories: ['education', 'music'],
        theme_color: '#111111',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'any',
        // A stable id and scope: the installed Android app (android/) is tied to them.
        id: base,
        scope: base,
        start_url: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell, built-in songs and the piano samples (~22 MB) are precached, so the installed
        // app plays offline from the first launch. The Basic Pitch model (free-play transcription
        // only) is cached on first use.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json,abc,musicxml,mp3}'],
        globIgnores: ['models/**', '.well-known/**'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        // The static info pages (site/pages.mjs) are written after this build; never answer them with the app.
        // Nor the Digital Asset Links file the Android app checks.
        navigateFallbackDenylist: [/^\/(learn-piano-free|alternatives|[a-z-]+-alternative)\/?/, /^\/\.well-known\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/models/'),
            handler: 'CacheFirst',
            options: { cacheName: 'openkeys-models', expiration: { maxEntries: 10 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 2500 },
});
