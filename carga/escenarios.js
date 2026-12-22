// T172 · Carga de una jornada típica con k6 (RNF-01, RNF-02 y RNF-07).
//
// 20 usuarios a la vez durante CARGA_DURACION (5 min por defecto):
// - 4 de playa venden, cobran y marcan salida y llegada, cada uno en su moto (escrituras);
// - 1 de playa hace lo mismo en otra moto escuchando Socket.IO y mide cuánto tarda en llegarle cada
//   cambio desde que lo pidió (propagación, RNF-02);
// - 9 de playa refrescan M-02, M-03 y M-11 (lecturas);
// - 6 de oficina consultan el tablero, los servicios, la caja, la gasolina y la liquidación.
//
// Metas (umbrales: k6 termina con error si no se cumplen): lecturas p95 ≤ 300 ms, escrituras
// p95 ≤ 500 ms, propagación p95 ≤ 2 s, ningún evento perdido y menos de 1 % de respuestas con error.
// El ingreso (Argon2id, lento a propósito) no cuenta en las metas.
//
// Uso: pnpm carga:local (levanta el entorno desechable, abre la jornada y corre este archivo en Docker);
// pnpm carga:local --volumen siembra antes 30 motos, 60 usuarios y 5 años de historia (RNF-07).
// Variables: CARGA_API (p. ej. http://localhost:3101), CARGA_DURACION, y usuario y clave de cada rol en
// CARGA_{JP,PLA,SEC,ADM,MOT}_{USUARIO,CLAVE}. Necesita una jornada abierta con al menos 5 motos.
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { WebSocket } from 'k6/experimental/websockets';
import { setTimeout } from 'k6/timers';
import exec from 'k6/execution';

const API = (__ENV.CARGA_API || 'http://localhost:3101').replace(/\/$/, '');
const BASE = `${API}/api/v1`;
const DURACION = __ENV.CARGA_DURACION || '5m';
const ESCRITORES = 4;

const propagacion = new Trend('propagacion_ms', true);
const eventosPerdidos = new Counter('eventos_perdidos');

export const options = {
  scenarios: {
    // Un escenario por escritor, para que cada uno tenga su moto (motos[1] a motos[4]).
    ...Object.fromEntries(
      Array.from({ length: ESCRITORES }, (_, i) => [
        `playa_escritura_${i + 1}`,
        {
          executor: 'constant-vus',
          vus: 1,
          duration: DURACION,
          exec: 'escrituras',
          env: { MOTO_INDICE: String(i + 1), ROL: i % 2 === 0 ? 'JP' : 'PLA' },
        },
      ]),
    ),
    tiempo_real: {
      executor: 'per-vu-iterations',
      vus: 1,
      iterations: 1,
      maxDuration: DURACION,
      exec: 'tiempoReal',
    },
    playa_lecturas: { executor: 'constant-vus', vus: 9, duration: DURACION, exec: 'lecturasPlaya' },
    oficina: { executor: 'constant-vus', vus: 6, duration: DURACION, exec: 'oficina' },
    reportes: {
      executor: 'constant-vus',
      vus: 1,
      duration: DURACION,
      exec: 'reportesRango',
    },
  },
  thresholds: {
    'http_req_duration{tipo:lectura}': ['p(95)<300'],
    'http_req_duration{tipo:escritura}': ['p(95)<500'],
    'http_req_duration{tipo:reporte}': ['p(95)<30000'],
    'http_req_failed{tipo:lectura}': ['rate<0.01'],
    'http_req_failed{tipo:escritura}': ['rate<0.01'],
    'http_req_failed{tipo:reporte}': ['rate<0.01'],
    propagacion_ms: ['p(95)<2000'],
    eventos_perdidos: ['count==0'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

function credencial(rol) {
  const usuario = __ENV[`CARGA_${rol}_USUARIO`];
  const clave = __ENV[`CARGA_${rol}_CLAVE`];
  if (!usuario || !clave) fail(`Faltan CARGA_${rol}_USUARIO y CARGA_${rol}_CLAVE`);
  return { usuario, clave };
}

/** Cada usuario virtual abre su propia sesión, como un celular o un computador más. */
function ingresar(rol) {
  const { usuario, clave } = credencial(rol);
  const r = http.post(`${BASE}/auth/ingresar`, JSON.stringify({ usuario, contrasena: clave }), {
    headers: { 'content-type': 'application/json' },
    tags: { tipo: 'ingreso' },
  });
  if (r.status !== 200) fail(`No se pudo ingresar como ${rol}: ${r.status}`);
  return r.json('token_acceso');
}

const cabeceras = (token) => ({
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});

function leer(token, ruta, nombre) {
  const r = http.get(`${BASE}${ruta}`, {
    headers: cabeceras(token),
    tags: { tipo: 'lectura', nombre },
  });
  check(r, { [`${nombre} responde 200`]: (x) => x.status === 200 });
  return r;
}

function escribir(token, ruta, cuerpo, nombre) {
  const r = http.post(`${BASE}${ruta}`, JSON.stringify(cuerpo), {
    headers: cabeceras(token),
    tags: { tipo: 'escritura', nombre },
  });
  check(r, { [`${nombre} responde 2xx`]: (x) => x.status >= 200 && x.status < 300 });
  return r;
}

function uuid() {
  const h = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 32; i++) {
    let d = Math.floor(Math.random() * 16);
    if (i === 12) d = 4;
    if (i === 16) d = (d & 0x3) | 0x8;
    s += h[d];
    if (i === 7 || i === 11 || i === 15 || i === 19) s += '-';
  }
  return s;
}

const pausa = (min, max) => sleep(min + Math.random() * (max - min));

/** Datos de la jornada abierta: motos (ordenadas por código), plan de 15 minutos y efectivo. */
export function setup() {
  const token = ingresar('JP');
  const estado = leer(token, '/jornadas/actual/estado', 'estado_jornada');
  if (estado.status !== 200) fail('No hay jornada abierta');
  const e = estado.json();
  const motos = e.motos
    .filter((m) => m.estado === 'disponible')
    .map((m) => m.moto_id)
    .sort();
  if (motos.length < ESCRITORES + 1) fail(`Se necesitan ${ESCRITORES + 1} motos disponibles`);
  const planes = leer(token, '/planes', 'planes').json();
  const plan = planes.find((p) => p.minutos === 15) || planes[0];
  const efectivo = e.medios_pago.find((m) => m.es_efectivo);
  return {
    jornadaId: e.jornada.id,
    fecha: e.jornada.fecha,
    motos,
    planId: plan.id,
    plantillaId: e.contrato_plantilla ? e.contrato_plantilla.id : null,
    efectivoId: efectivo.id,
  };
}

/** Contrato firmado con datos inventados: cada venta lo lleva, como en la operación real. */
function contratoDe(datos) {
  if (!datos.plantillaId) return {};
  const firma = [];
  for (let i = 0; i < 150; i++) firma.push([20 + i * 3, 100 + Math.round(60 * Math.sin(i / 6))]);
  return {
    contrato: {
      plantilla_id: datos.plantillaId,
      titular: {
        nombre: 'Cliente de carga',
        tipo_documento: 'CC',
        numero_documento: '10203040',
        celular: '3001234567',
        firma: [firma],
      },
      usa_dron: false,
      instrucciones_recibidas: true,
      firmado_en: new Date().toISOString(),
    },
  };
}

/** Venta, cobro en efectivo, salida y llegada de un servicio de 15 minutos en la moto dada. */
function cicloServicio(token, datos, motoId) {
  const id = uuid();
  const venta = escribir(
    token,
    '/servicios',
    { id, moto_id: motoId, plan_tarifa_id: datos.planId, ...contratoDe(datos) },
    'vender',
  );
  if (venta.status !== 201 && venta.status !== 200) return;
  pausa(1, 2);
  escribir(
    token,
    '/pagos',
    {
      id: uuid(),
      servicio_id: id,
      concepto: 'plan',
      medio_pago_id: datos.efectivoId,
      valor: venta.json('valor_total'),
    },
    'cobrar',
  );
  pausa(1, 2);
  const s = leer(token, `/servicios/${id}`, 'servicio');
  escribir(token, `/servicios/${id}/salida`, { version: s.json('version') }, 'salida');
  pausa(2, 4);
  const s2 = leer(token, `/servicios/${id}`, 'servicio');
  escribir(token, `/servicios/${id}/llegada`, { version: s2.json('version') }, 'llegada');
}

const sesiones = {};
function sesion(rol) {
  if (!sesiones[rol]) sesiones[rol] = ingresar(rol);
  return sesiones[rol];
}

/** Playa: cada escritor tiene su moto (la primera es del usuario de tiempo real). */
export function escrituras(datos) {
  const token = sesion(__ENV.ROL);
  const moto = datos.motos[Number(__ENV.MOTO_INDICE)];
  leer(token, '/jornadas/actual/estado', 'estado_jornada');
  cicloServicio(token, datos, moto);
  pausa(1, 3);
}

/** Playa: M-02 se refresca, M-03 y M-11 se consultan de vez en cuando. */
export function lecturasPlaya(datos) {
  const rol =
    exec.vu.idInInstance % 3 === 0 ? 'MOT' : exec.vu.idInInstance % 3 === 1 ? 'PLA' : 'JP';
  const token = sesion(rol);
  leer(token, '/jornadas/actual/estado', 'estado_jornada');
  pausa(2, 4);
  if (rol === 'MOT' || rol === 'PLA') leer(token, '/yo/mi-dia', 'mi_dia');
  else leer(token, `/servicios?desde=${datos.fecha}&hasta=${datos.fecha}&tamano=25`, 'servicios');
  leer(token, '/notificaciones', 'notificaciones');
  pausa(2, 4);
}

/** Oficina: tablero, operación en vivo, caja, gasolina y liquidación preliminar. */
export function oficina(datos) {
  const rol = exec.vu.idInInstance % 2 === 0 ? 'SEC' : 'ADM';
  const token = sesion(rol);
  const j = datos.jornadaId;
  leer(token, '/tablero', 'tablero');
  pausa(1, 3);
  // O-04 consulta siempre por fechas (por defecto, hoy).
  leer(token, `/servicios?desde=${datos.fecha}&hasta=${datos.fecha}&tamano=50`, 'servicios');
  leer(token, `/jornadas/${j}/caja`, 'caja');
  pausa(1, 3);
  leer(token, `/jornadas/${j}/gasolina`, 'gasolina');
  leer(token, `/jornadas/${j}/liquidacion`, 'liquidacion');
  pausa(2, 4);
}

/** RNF-04: reportes por rango de un mes en Excel sobre el historial completo. */
export function reportesRango(datos) {
  const token = sesion('ADM');
  const anioMes = datos.fecha.slice(0, 7);
  const r = http.post(
    `${BASE}/reportes/motoristas`,
    JSON.stringify({
      desde: `${anioMes}-01`,
      hasta: datos.fecha,
      formato: 'xlsx',
      incluir_preliminar: true,
    }),
    {
      headers: cabeceras(token),
      tags: { tipo: 'reporte', nombre: 'reporte_motoristas' },
    },
  );
  check(r, { 'reporte rango responde 200 o 202': (x) => x.status === 200 || x.status === 202 });
  pausa(5, 10);
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * RNF-02: un celular de playa escucha la jornada por Socket.IO mientras vende, cobra y marca en su moto.
 * La propagación es el tiempo desde que se pidió el cambio hasta que llega su evento por el socket
 * (las peticiones son asíncronas, así que un evento que llega antes que la respuesta cuenta bien).
 */
export async function tiempoReal(datos) {
  const token = ingresar('JP');
  const fin = Date.now() + duracionMs(DURACION) - 15_000;
  const pendientes = new Map();
  let conectado = false;

  const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/socket.io/?EIO=4&transport=websocket`);
  ws.onmessage = (e) => {
    const m = String(e.data);
    if (m === '2') return ws.send('3');
    if (m.startsWith('0{')) return ws.send(`40${JSON.stringify({ token })}`);
    if (m.startsWith('40')) {
      conectado = true;
      return undefined;
    }
    if (!m.startsWith('42')) return undefined;
    const [evento, carga] = JSON.parse(m.slice(2));
    if (evento !== 'servicio.creado' && evento !== 'servicio.actualizado') return undefined;
    const clave = `${carga.id}:${carga.estado}`;
    const t0 = pendientes.get(clave);
    if (t0 !== undefined) {
      propagacion.add(Date.now() - t0);
      pendientes.delete(clave);
    }
    return undefined;
  };
  ws.onerror = (e) => console.error(`Socket: ${e.error}`);

  for (let i = 0; i < 50 && !conectado; i++) await espera(100);
  if (!conectado) fail('El socket no se conectó');

  const pedir = async (ruta, cuerpo, nombre, estadoEsperado, id) => {
    pendientes.set(`${id}:${estadoEsperado}`, Date.now());
    const r = await http.asyncRequest('POST', `${BASE}${ruta}`, JSON.stringify(cuerpo), {
      headers: cabeceras(token),
      tags: { tipo: 'escritura', nombre },
    });
    check(r, { [`${nombre} responde 2xx`]: (x) => x.status >= 200 && x.status < 300 });
    return r;
  };
  const version = async (id) =>
    (
      await http.asyncRequest('GET', `${BASE}/servicios/${id}`, null, {
        headers: cabeceras(token),
        tags: { tipo: 'lectura', nombre: 'servicio' },
      })
    ).json('version');

  const moto = datos.motos[0];
  while (Date.now() < fin) {
    const id = uuid();
    const venta = await pedir(
      '/servicios',
      { id, moto_id: moto, plan_tarifa_id: datos.planId, ...contratoDe(datos) },
      'vender',
      'vendido',
      id,
    );
    await espera(1000);
    await pedir(
      '/pagos',
      {
        id: uuid(),
        servicio_id: id,
        concepto: 'plan',
        medio_pago_id: datos.efectivoId,
        valor: venta.json('valor_total'),
      },
      'cobrar',
      'pagado',
      id,
    );
    await espera(1000);
    await pedir(`/servicios/${id}/salida`, { version: await version(id) }, 'salida', 'en_agua', id);
    await espera(2000);
    await pedir(
      `/servicios/${id}/llegada`,
      { version: await version(id) },
      'llegada',
      'finalizado',
      id,
    );
    await espera(1500);
  }

  await espera(3000);
  for (const [clave, t0] of pendientes) {
    if (Date.now() - t0 > 2000) {
      console.error(`Evento perdido: ${clave}`);
      eventosPerdidos.add(1);
    }
  }
  ws.close();
}

function duracionMs(texto) {
  const m = /^(\d+)(ms|s|m|h)$/.exec(texto);
  if (!m) return 300_000;
  return Number(m[1]) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[m[2]];
}
