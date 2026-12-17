import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves the site under /son-cicek/. Local test builds override it: npx vite build --base=./
  base: '/son-cicek/',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
  },
  server: { host: true },
});
