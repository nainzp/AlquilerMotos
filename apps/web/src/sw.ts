/// <reference lib="webworker" />
// T153 · Service worker de la PWA (R-14): precarga el shell completo y abre cualquier pantalla sin señal.
// No guarda respuestas de la API: los datos de la jornada son del cliente y van cifrados en IndexedDB
// (offline/bd.ts), con la red primero. Una versión nueva espera a que la persona la acepte.
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';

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

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// La primera visita queda controlada sin recargar: desde ahí funciona sin señal.
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener('message', (evento: ExtendableMessageEvent) => {
  if ((evento.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});

// T169 · Avisos con la aplicación cerrada (SRS 9.5): los envía el servidor a JP y PLA.
interface CargaAviso {
  titulo: string;
  cuerpo?: string | null;
  enlace?: string | null;
  etiqueta?: string;
}

self.addEventListener('push', (evento) => {
  let aviso: CargaAviso;
  try {
    aviso = evento.data!.json() as CargaAviso;
  } catch {
    aviso = { titulo: 'Malibú Sky' };
  }
  evento.waitUntil(
    self.registration.showNotification(aviso.titulo, {
      body: aviso.cuerpo ?? '',
      lang: 'es-CO',
      // La misma etiqueta reemplaza el aviso anterior de ese servicio o novedad.
      ...(aviso.etiqueta ? { tag: aviso.etiqueta } : {}),
      data: { enlace: aviso.enlace ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const { enlace } = evento.notification.data as { enlace: string };
  const destino = new URL(enlace, self.location.origin);
  // Solo pantallas de la aplicación.
  if (destino.origin !== self.location.origin) return;
  evento.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const abierta = ventanas[0];
      if (!abierta) return void (await self.clients.openWindow(destino.href));
      await abierta.focus();
      if (new URL(abierta.url).pathname !== destino.pathname)
        await abierta.navigate(destino.href).catch(() => null);
    })(),
  );
});
