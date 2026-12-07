import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // R-14: el service worker es propio (src/sw.ts) para manejar la cola sin conexión.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'Malibú Sky · Gestión de alquileres',
        short_name: 'Malibú Sky',
        lang: 'es-CO',
        start_url: '/',
        display: 'standalone',
        background_color: '#F8FAFC',
        theme_color: '#0071BB',
        icons: [],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png}'],
        // La fuente completa de Material Symbols pesa ~4 MB y debe quedar en la precarga para la playa sin
        // señal. Pendiente: recortarla a los íconos que usa la PWA.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    // En desarrollo se usan las fuentes TypeScript de los paquetes compartidos.
    conditions: ['development'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/socket.io': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
