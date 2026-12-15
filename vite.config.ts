import { defineConfig } from 'vite';

// GitHub Pages sert le site sous /<nom-du-dépôt>/ : on utilise des chemins
// relatifs ('./') pour que le build fonctionne quel que soit le sous-chemin.
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  build: {
    target: 'es2020',
    sourcemap: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
  server: { host: true, port: 5173 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
} as any);
