import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    // Phaser alone is ~1.2 MB minified; one chunk is fine for now.
    chunkSizeWarningLimit: 2000,
  },
});
