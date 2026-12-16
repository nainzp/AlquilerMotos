/// <reference lib="webworker" />
// T153 · Service worker de la PWA (R-14): precarga el shell completo y abre cualquier pantalla sin señal.
// No guarda respuestas de la API: los datos de la jornada son del cliente y van cifrados en IndexedDB
// (offline/bd.ts), con la red primero. Una versión nueva espera a que la persona la acepte.
import { matchPrecache, precacheAndRoute } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope;

// Va antes que la precarga: las rutas de la aplicación (/playa, /admin…) son todas el mismo documento.
self.addEventListener('fetch', (evento) => {
  if (evento.request.mode !== 'navigate') return;
  const { origin, pathname } = new URL(evento.request.url);
  if (origin !== self.location.origin || pathname.startsWith('/api/')) return;
  evento.respondWith(
    matchPrecache('/index.html').then((documento) => documento ?? fetch(evento.request)),
  );
});

precacheAndRoute(self.__WB_MANIFEST);

// La primera visita queda controlada sin recargar: desde ahí funciona sin señal.
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener('message', (evento: ExtendableMessageEvent) => {
  if ((evento.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});
