import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/expenses',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        background_color: '#13122d',
        theme_color: '#282a36',
      },
      workbox: {
        // Main bundle is ~2.1 MB; default Workbox limit is 2 MiB.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Borders and city list: lazy-loaded on demand and cached forever by filename version.
        globIgnores: ['**/geo/**'],
        runtimeCaching: [
          {
            urlPattern: /\/expenses\/geo\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'geo-data',
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /\/expenses\/assets\/maplibre-gl-worker-.*\.mjs$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'maplibre-worker',
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: {
      '@features/assistant': fileURLToPath(
        new URL('./src/features/assistant', import.meta.url)
      ),
      '@features/netWorth': fileURLToPath(
        new URL('./src/features/netWorth', import.meta.url)
      ),
      '@features/trips': fileURLToPath(
        new URL('./src/features/trips', import.meta.url)
      ),
      '@features/location': fileURLToPath(
        new URL('./src/features/location', import.meta.url)
      ),
    },
  },
  server: {
    port: 3000,
  },
  worker: {
    format: 'es',
  },
});
