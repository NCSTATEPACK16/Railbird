import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // The EV worker imports core (and its JSON table), so build it as an ES module.
  worker: { format: 'es' },
  build: {
    // Phaser alone is ~1.2 MB minified; one chunk is fine for now.
    chunkSizeWarningLimit: 2000,
  },
});
