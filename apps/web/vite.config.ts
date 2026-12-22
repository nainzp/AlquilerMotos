import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// El proxy de desarrollo apunta al puerto de la API del .env de la raíz (PUERTO_API, 3000 por defecto),
// para poder moverla si otro programa ocupa el 3000.
const RAIZ = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ command, mode }) => {
  const api = `localhost:${loadEnv(mode, RAIZ, 'PUERTO_API').PUERTO_API || '3000'}`;
  return {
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
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          // La fuente de íconos ya va recortada (scripts/fuente-iconos.mjs); se omiten subconjuntos no latinos.
          globPatterns: ['**/*.{js,css,html,woff2,svg,png}'],
          globIgnores: ['**/*{cyrillic,greek,vietnamese}*'],
        },
        devOptions: { enabled: false },
      }),
    ],
    ...(command === 'serve'
      ? {
          resolve: {
            // En desarrollo se usan las fuentes TypeScript de los paquetes compartidos.
            conditions: ['development'],
          },
        }
      : {}),
    server: {
      port: 5173,
      proxy: {
        '/api': `http://${api}`,
        '/socket.io': { target: `ws://${api}`, ws: true },
      },
    },
  };
});
