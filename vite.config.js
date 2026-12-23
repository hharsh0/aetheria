import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Everything (three.js, workers, fonts) is inlined so dist/index.html runs by double-click.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile({ removeViteModuleLoader: true })],
  worker: { format: 'iife' },
  build: { target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 4000 },
});
