// Escenarios de carga con k6 (T172). Por ahora vacío: solo comprueba que la API responde.
// Uso: pnpm carga (requiere k6 instalado y la API en marcha).
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.CARGA_BASE_URL || 'http://localhost:3000/api/v1';

export const options = {
  vus: 1,
  iterations: 1,
};

export default function () {
  const respuesta = http.get(`${BASE}/salud`);
  check(respuesta, { 'la API responde': (r) => r.status > 0 });
}
