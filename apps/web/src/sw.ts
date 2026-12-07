/// <reference lib="webworker" />
import { precacheAndRoute } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope;

// Precarga del shell de la PWA. La caché de la jornada y la cola sin conexión llegan en T153.
precacheAndRoute(self.__WB_MANIFEST);
