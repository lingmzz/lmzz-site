import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'lmzz-top-assets',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        breakout: resolve(__dirname, 'games/breakout/index.html'),
        nothing: resolve(__dirname, 'games/nothing/index.html'),
        loading99: resolve(__dirname, 'games/loading99/index.html'),
        cursor: resolve(__dirname, 'games/cursor/index.html'),
        cookie: resolve(__dirname, 'games/cookie/index.html'),
        tos: resolve(__dirname, 'games/tos/index.html'),
        ssl: resolve(__dirname, 'games/ssl/index.html'),
        stack: resolve(__dirname, 'games/stack/index.html'),
        pinball: resolve(__dirname, 'games/pinball/index.html')
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules\\three')) {
            return 'three';
          }
        }
      }
    }
  }
});
