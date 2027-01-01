import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { displayTitle } from './src/gameTitle';

export default defineConfig({
  base: './',
  // The EV worker imports core (and its JSON table), so build it as an ES module.
  worker: { format: 'es' },
  build: {
    // Phaser alone is ~1.2 MB minified; one chunk is fine for now.
    chunkSizeWarningLimit: 2000,
  },
  plugins: [
    // Install as a web app: a manifest plus a service worker that precaches the whole built game, so it
    // plays offline. Production builds only (no service worker in dev). 'prompt' (not 'autoUpdate'): a new
    // version waits until every tab is closed, so an open game never loses its hashed EV worker mid-session.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      devOptions: { enabled: false },
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: `${displayTitle()}: Hold'em Coach`,
        short_name: displayTitle(),
        description: "A pixel-art hold'em trainer. Practice chips only; nothing is sold.",
        display: 'fullscreen',
        orientation: 'any',
        background_color: '#191526',
        theme_color: '#191526',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,png,json,webmanifest}'],
        // The game chunk (Phaser) is over the 2 MiB default.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
});
