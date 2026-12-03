import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'lmzz-breakout-assets',
    assetsInlineLimit: 4096
  }
});
