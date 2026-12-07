import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        expressions: resolve(__dirname, 'expressions.html'),
        install: resolve(__dirname, 'install.html'),
      },
    },
  },
});
