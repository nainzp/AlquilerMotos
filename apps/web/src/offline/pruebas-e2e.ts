// Solo para e2e/sincronizacion-volumen.spec.ts: la cola, las fotos y el reloj de la aplicación compilada. Se
// carga con `VITE_PRUEBAS_E2E=1` (e2e/correr.mjs); en las demás compilaciones no queda en el paquete.
import { nuevoId } from './cola.js';
import { cola, fotos } from './offline.js';
import { reloj } from './reloj.js';

Object.assign(globalThis, { __pruebasE2E: { cola, fotos, nuevoId, reloj } });
