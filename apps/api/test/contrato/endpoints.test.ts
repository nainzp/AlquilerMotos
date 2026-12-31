// T053 · Prueba de contrato: recorre los endpoints registrados, exige que cada uno declare su esquema
// de respuesta (@Respuesta) y su regla de acceso, llama a cada uno con un rol permitido y valida la
// respuesta real contra el esquema. Un endpoint nuevo sin ejemplo aquí hace fallar la prueba: se vuelve
// a correr al cerrar cada historia (plan.md, apps/api/test/contrato/).
import { createHash, randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { type Rol, SinContenido } from '@malibu/contratos';
import {
  METADATO_PERMISO,
  METADATO_PUBLICO,
  METADATO_SOLO_SESION,
} from '../../src/comun/permisos.js';
import { ESQUEMA_RESPUESTA } from '../../src/comun/respuesta.decorator.js';
import { SnapshotService } from '../../src/modulos/configuracion/snapshot.service.js';
import { DefinitivaService } from '../../src/modulos/liquidacion/definitiva.service.js';
import {
  cargarSemillas,
  conSesion,
  crearUsuario,
  type Entorno,
  fechaLocal,
  ingresar,
  levantarEntorno,
  TOKEN_METRICAS,
} from '../apoyo/entorno.js';
import { binario } from '../apoyo/cierre.js';
import { contratoDe, plantillaId } from '../apoyo/contrato.js';
import { type Ruta, rutasRegistradas as rutasDeLaApp } from '../apoyo/rutas.js';
import {
  apertura as cuerpoApertura,
  type Flota,
  medio,
  planes,
  prepararFlota,
  subirArchivo,
} from '../apoyo/operacion.js';

function rutasRegistradas(entorno: Entorno): Ruta[] {
  return rutasDeLaApp(entorno.app);
}

let e: Entorno;
const JPEG = new Uint8Array([
  0xff,
  0xd8,
  0xff,
  0xe0,
  0x00,
  0x10,
  0x4a,
  0x46,
  0x49,
  0x46,
  0x00,
  0x01,
  ...Array(64).fill(3),
]);

// Datos de ejemplo de la historia 1 (catálogos, configuración y usuarios) -----------------------
let secuencia = 0;
const k = () => String(++secuencia).padStart(3, '0');
const como = async (rol: Rol) => (await conSesion(e, rol)).auth;

/** Versión vigente de los datos de la empresa (O-20). */
async function versionEmpresa(): Promise<number> {
  return ((await e.http().get('/api/v1/empresa')).body as { version: number }).version;
}

/** Sube un PNG de 1 × 1 px como logo de la empresa. */
async function subirLogo(): Promise<Response> {
  return e
    .http()
    .put('/api/v1/empresa/logo')
    .set(await como('administrador'))
    .send({
      mime: 'image/png',
      datos:
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      version: await versionEmpresa(),
    });
}

async function duenoEjemplo(auth: Record<string, string>): Promise<Response> {
  const r = await e
    .http()
    .post('/api/v1/duenos')
    .set(auth)
    .send({
      nombre_completo: 'Dueño Ejemplo',
      tipo_documento: 'CC',
      numero_documento: `70${k()}01`,
    });
  return r;
}

async function motoEjemplo(auth: Record<string, string>): Promise<Response> {
  const dueno = (await duenoEjemplo(auth)).body as { id: string };
  const c = k();
  const r = await e
    .http()
    .post('/api/v1/motos')
    .set(auth)
    .send({
      nombre: `EJEMPLO ${c}`,
      codigo: `EJ${c}`,
      dueno_id: dueno.id,
      capacidad_tanque_gal: '16',
    });
  return r;
}

async function empleadoEjemplo(auth: Record<string, string>): Promise<Response> {
  const r = await e
    .http()
    .post('/api/v1/empleados')
    .set(auth)
    .send({
      nombre_completo: 'Empleado Ejemplo',
      tipo_documento: 'CC',
      numero_documento: `80${k()}02`,
      cargo: 'motorista',
    });
  return r;
}

async function catalogoEjemplo(auth: Record<string, string>, ruta: string, extra = {}) {
  const r = await e
    .http()
    .post(`/api/v1/${ruta}`)
    .set(auth)
    .send({ codigo: `ej${k()}`, nombre: `Ejemplo ${k()}`, ...extra });
  return r.body as { id: number };
}

async function planEjemplo(auth: Record<string, string>) {
  return e
    .http()
    .post('/api/v1/planes')
    .set(auth)
    .send({
      nombre: 'Plan ejemplo',
      minutos: 100 + secuencia++,
      valor: '150000',
      vigente_desde: fechaLocal(1),
    });
}

const crud = (
  ruta: string,
  crear: (a: Record<string, string>) => Promise<Response>,
  cambio: object,
) => ({
  [`GET /${ruta}`]: async () => {
    const auth = await como('secretaria');
    await crear(auth);
    return e.http().get(`/api/v1/${ruta}`).set(auth);
  },
  [`GET /${ruta}/:id`]: async () => {
    const auth = await como('administrador');
    return e
      .http()
      .get(`/api/v1/${ruta}/${(await crear(auth)).body.id}`)
      .set(auth);
  },
  [`POST /${ruta}`]: async () => crear(await como('administrador')),
  [`PATCH /${ruta}/:id`]: async () => {
    const auth = await como('administrador');
    return e
      .http()
      .patch(`/api/v1/${ruta}/${(await crear(auth)).body.id}`)
      .set(auth)
      .send(cambio);
  },
  [`POST /${ruta}/:id/inactivar`]: async () => {
    const auth = await como('administrador');
    return e
      .http()
      .post(`/api/v1/${ruta}/${(await crear(auth)).body.id}/inactivar`)
      .set(auth);
  },
});

const catalogoSimple = (ruta: string, extra: object, cambio: object) => ({
  [`GET /${ruta}`]: async () => {
    const auth = await como('administrador');
    await catalogoEjemplo(auth, ruta, extra);
    return e
      .http()
      .get(`/api/v1/${ruta}?estado=activos`)
      .set(await como('jefe_playa'));
  },
  [`POST /${ruta}`]: async () =>
    e
      .http()
      .post(`/api/v1/${ruta}`)
      .set(await como('administrador'))
      .send({ codigo: `ej${k()}`, nombre: `Ejemplo ${k()}`, ...extra }),
  [`PATCH /${ruta}/:id`]: async () => {
    const auth = await como('administrador');
    const { id } = await catalogoEjemplo(auth, ruta, extra);
    return e.http().patch(`/api/v1/${ruta}/${id}`).set(auth).send(cambio);
  },
});

async function usuarioEjemplo(auth: Record<string, string>) {
  const r = await e
    .http()
    .post('/api/v1/usuarios')
    .set(auth)
    .send({ usuario: `ejemplo.${k()}`, nombre_completo: 'Usuario Ejemplo', rol: 'secretaria' });
  return r;
}

const EJEMPLOS_HISTORIA_1: Record<string, () => Promise<Response>> = {
  ...crud('duenos', duenoEjemplo, { telefono: '3001234567' }),
  ...crud('motos', motoEjemplo, { horometro: '12.5' }),
  ...crud('empleados', empleadoEjemplo, { telefono: '3009876543' }),
  ...catalogoSimple('medios-pago', { es_efectivo: false }, { activo: false }),
  ...catalogoSimple(
    'tipos-gasto',
    { columna_liquidacion: 'otros_playa' },
    { nombre: 'Otro nombre' },
  ),
  ...catalogoSimple('tipos-novedad', { requiere_foto: true }, { permite_ajuste_valor: true }),
  ...catalogoSimple('motivos-cambio-moto', { a_mantenimiento: true }, { nombre: 'Otro motivo' }),
  'GET /planes': async () => {
    await planEjemplo(await como('administrador'));
    return e
      .http()
      .get('/api/v1/planes')
      .set(await como('vendedor'));
  },
  'POST /planes': async () => planEjemplo(await como('administrador')),
  'POST /planes/:id/inactivar': async () => {
    const auth = await como('administrador');
    const plan = await planEjemplo(auth);
    return e.http().post(`/api/v1/planes/${plan.body.id}/inactivar`).set(auth);
  },
  'GET /parametros': async () => {
    const auth = await como('administrador');
    await e
      .http()
      .post('/api/v1/parametros')
      .set(auth)
      .send({ clave: 'caja.tolerancia', valor: '500', vigente_desde: fechaLocal(3) });
    return e
      .http()
      .get('/api/v1/parametros')
      .set(await como('secretaria'));
  },
  'POST /parametros': async () =>
    e
      .http()
      .post('/api/v1/parametros')
      .set(await como('administrador'))
      .send({ clave: 'exceso.redondeo', valor: 'arriba', vigente_desde: fechaLocal(4) }),
  'GET /tramos-planillera': async () =>
    e
      .http()
      .get('/api/v1/tramos-planillera')
      .set(await como('jefe_playa')),
  'POST /tramos-planillera': async () =>
    e
      .http()
      .post('/api/v1/tramos-planillera')
      .set(await como('administrador'))
      .send({
        vigente_desde: fechaLocal(6),
        tramos: [
          { desde: 1, hasta: 180, valor: '35000' },
          { desde: 181, hasta: 240, valor: '50000' },
        ],
      }),
  'GET /empresa': () => e.http().get('/api/v1/empresa'),
  'PUT /empresa': async () =>
    e
      .http()
      .put('/api/v1/empresa')
      .set(await como('administrador'))
      .send({
        nombre_comercial: 'Malibú Sky',
        eslogan: 'Alquiler de motos acuáticas',
        razon_social: '',
        nit: '',
        direccion: '',
        telefono: '',
        correo: '',
        contacto_datos: '',
        version: await versionEmpresa(),
      }),
  'PUT /empresa/logo': async () => subirLogo(),
  'GET /empresa/logo': async () => {
    await subirLogo();
    return e.http().get('/api/v1/empresa/logo').buffer(true).parse(binario);
  },
  'DELETE /empresa/logo': async () => {
    await subirLogo();
    return e
      .http()
      .delete(`/api/v1/empresa/logo?version=${await versionEmpresa()}`)
      .set(await como('administrador'));
  },
  'GET /usuarios': async () =>
    e
      .http()
      .get('/api/v1/usuarios?rol=secretaria')
      .set(await como('administrador')),
  'GET /usuarios/:id': async () => {
    const otro = await conSesion(e, 'dueno');
    return e
      .http()
      .get(`/api/v1/usuarios/${otro.id}`)
      .set(await como('administrador'));
  },
  'POST /usuarios': async () => usuarioEjemplo(await como('administrador')),
  'PATCH /usuarios/:id': async () => {
    const auth = await como('administrador');
    const creado = await usuarioEjemplo(auth);
    return e
      .http()
      .patch(`/api/v1/usuarios/${creado.body.usuario.id}`)
      .set(auth)
      .send({ telefono: '3011112233' });
  },
  'POST /usuarios/:id/restablecer-clave': async () => {
    const otro = await crearUsuario(e.db, 'vendedor');
    return e
      .http()
      .post(`/api/v1/usuarios/${otro.id}/restablecer-clave`)
      .set(await como('administrador'));
  },
  'POST /usuarios/:id/cerrar-sesiones': async () => {
    const otro = await crearUsuario(e.db, 'vendedor');
    return e
      .http()
      .post(`/api/v1/usuarios/${otro.id}/cerrar-sesiones`)
      .set(await como('administrador'));
  },
  'POST /usuarios/:id/desbloquear': async () => {
    const otro = await crearUsuario(e.db, 'vendedor');
    return e
      .http()
      .post(`/api/v1/usuarios/${otro.id}/desbloquear`)
      .set(await como('administrador'));
  },
  'GET /auditoria': async () => {
    const auth = await como('administrador');
    await duenoEjemplo(auth);
    return e.http().get('/api/v1/auditoria?tabla=dueno&accion=I').set(auth);
  },
  'GET /auditoria/eventos-seguridad': async () =>
    e
      .http()
      .get('/api/v1/auditoria/eventos-seguridad?tipo=login_ok')
      .set(await como('administrador')),
  'PUT /auth/pin': async () => {
    const u = await conSesion(e, 'motorista');
    return e
      .http()
      .put('/api/v1/auth/pin')
      .set(u.auth)
      .send({ contrasena: u.clave, pin: '582941' });
  },
  'POST /auth/pin/desbloquear': async () => {
    const u = await conSesion(e, 'planillero');
    await e.http().put('/api/v1/auth/pin').set(u.auth).send({ contrasena: u.clave, pin: '730194' });
    return e
      .http()
      .post('/api/v1/auth/pin/desbloquear')
      .set(await como('jefe_playa'))
      .send({ usuario: u.usuario, pin: '730194' });
  },
};

// Datos de ejemplo de la historia 2 (jornada, servicios, tiempo y cobros) ------------------------
let flota: Promise<Flota> | null = null;
let apertura: Promise<Response> | null = null;
const laFlota = () => (flota ??= prepararFlota(e, 6));
/** Abre la jornada de hoy una sola vez; el ejemplo de POST /jornadas devuelve esa misma respuesta. */
const laJornada = () =>
  (apertura ??= laFlota().then((fl) =>
    e.http().post('/api/v1/jornadas').set(fl.jefe.auth).send(cuerpoApertura(fl)),
  ));
const jornadaId = async () => (await laJornada()).body.id as string;

async function vendido(
  moto: number,
): Promise<{ id: string; version: number; valor_total: string }> {
  const fl = await laFlota();
  await laJornada();
  const { de15 } = await planes(e);
  const r = await e
    .http()
    .post('/api/v1/servicios')
    .set(fl.jefe.auth)
    .send({ id: randomUUID(), moto_id: fl.motos[moto]!.id, plan_tarifa_id: de15 });
  return r.body;
}

/** Servicio vendido con su contrato firmado. */
async function conContrato(): Promise<string> {
  const fl = await laFlota();
  await laJornada();
  const { de15 } = await planes(e);
  const r = await e
    .http()
    .post('/api/v1/servicios')
    .set(fl.jefe.auth)
    .send({
      id: randomUUID(),
      moto_id: fl.motos[0]!.id,
      plan_tarifa_id: de15,
      contrato: contratoDe(await plantillaId(e)),
    });
  return r.body.id as string;
}

async function pagadoEjemplo(moto: number): Promise<{ id: string; version: number }> {
  const fl = await laFlota();
  const s = await vendido(moto);
  await e
    .http()
    .post('/api/v1/pagos')
    .set(fl.jefe.auth)
    .send({
      id: randomUUID(),
      servicio_id: s.id,
      concepto: 'plan',
      medio_pago_id: await medio(e, 'efectivo'),
      valor: s.valor_total,
    });
  return (await e.http().get(`/api/v1/servicios/${s.id}`).set(fl.jefe.auth)).body;
}

async function enElAgua(moto: number): Promise<{ id: string; version: number; salida_en: string }> {
  const fl = await laFlota();
  const s = await pagadoEjemplo(moto);
  return (
    await e
      .http()
      .post(`/api/v1/servicios/${s.id}/salida`)
      .set(fl.jefe.auth)
      .send({ version: s.version })
  ).body;
}

const EJEMPLOS_HISTORIA_2: Record<string, () => Promise<Response>> = {
  'POST /jornadas': () => laJornada(),
  'GET /jornadas/actual': async () => {
    await laJornada();
    return e
      .http()
      .get('/api/v1/jornadas/actual')
      .set((await laFlota()).jefe.auth);
  },
  'GET /jornadas/actual/estado': async () => {
    await laJornada();
    return e
      .http()
      .get('/api/v1/jornadas/actual/estado')
      .set((await laFlota()).planillero.auth);
  },
  'GET /jornadas': async () => {
    await laJornada();
    return e
      .http()
      .get('/api/v1/jornadas')
      .set(await como('secretaria'));
  },
  'PATCH /jornadas/:id/motos/:moto_id': async () => {
    const fl = await laFlota();
    return e
      .http()
      .patch(`/api/v1/jornadas/${await jornadaId()}/motos/${fl.motos[5]!.id}`)
      .set(fl.jefe.auth)
      .send({ estado: 'disponible' });
  },
  'GET /jornadas/horometros': async () => {
    await laJornada();
    return e
      .http()
      .get('/api/v1/jornadas/horometros')
      .set(await como('jefe_playa'));
  },
  'PUT /jornadas/:id/motos/:moto_id/horometro': async () => {
    const fl = await laFlota();
    const id = await jornadaId();
    return e
      .http()
      .put(`/api/v1/jornadas/${id}/motos/${fl.motos[5]!.id}/horometro`)
      .set(fl.jefe.auth)
      .send({
        momento: 'inicial',
        lectura: '120.5',
        foto_id: await subirArchivo(e, fl.jefe, 'foto_horometro'),
      });
  },
  'PUT /jornadas/:id/motoristas': async () => {
    const fl = await laFlota();
    const id = await jornadaId();
    const estado = await e.http().get('/api/v1/jornadas/actual/estado').set(fl.jefe.auth);
    return e
      .http()
      .put(`/api/v1/jornadas/${id}/motoristas`)
      .set(fl.jefe.auth)
      .send({
        version: estado.body.version,
        motoristas: fl.motoristas.map((m) => m.empleadoId),
      });
  },
  'PATCH /jornadas/:id/planillera': async () => {
    const fl = await laFlota();
    return e
      .http()
      .patch(`/api/v1/jornadas/${await jornadaId()}/planillera`)
      .set(fl.jefe.auth)
      .send({ planillero_id: fl.planillero.empleadoId });
  },
  'POST /servicios': async () => {
    const fl = await laFlota();
    await laJornada();
    const { de60 } = await planes(e);
    return e.http().post('/api/v1/servicios').set(fl.jefe.auth).send({
      id: randomUUID(),
      moto_id: fl.motos[0]!.id,
      plan_tarifa_id: de60,
      minutos_adicionales: 30,
    });
  },
  'GET /servicios': async () => {
    await vendido(0);
    return e
      .http()
      .get('/api/v1/servicios')
      .query({ jornada_id: await jornadaId() })
      .set(await como('administrador'));
  },
  'GET /servicios/:id': async () => {
    const s = await pagadoEjemplo(0);
    return e
      .http()
      .get(`/api/v1/servicios/${s.id}`)
      .set(await como('administrador'));
  },
  'PATCH /servicios/:id': async () => {
    const s = await vendido(0);
    return e
      .http()
      .patch(`/api/v1/servicios/${s.id}`)
      .set((await laFlota()).jefe.auth)
      .send({ version: s.version, minutos_adicionales: 10 });
  },
  'POST /servicios/:id/ampliacion': async () => {
    const s = await vendido(0);
    return e
      .http()
      .post(`/api/v1/servicios/${s.id}/ampliacion`)
      .set((await laFlota()).jefe.auth)
      .send({ version: s.version, minutos_adicionales: 15 });
  },
  'GET /servicios/:id/contrato': async () =>
    e
      .http()
      .get(`/api/v1/servicios/${await conContrato()}/contrato`)
      .set(await como('secretaria')),
  'PUT /servicios/:id/contrato/acompanantes': async () => {
    const id = await conContrato();
    const auth = (await laFlota()).jefe.auth;
    const s = await e.http().get(`/api/v1/servicios/${id}`).set(auth);
    return e
      .http()
      .put(`/api/v1/servicios/${id}/contrato/acompanantes`)
      .set(auth)
      .send({ version: s.body.version, acompanantes: [] });
  },
  'POST /servicios/:id/retirar': async () => {
    const fl = await laFlota();
    await laJornada();
    const { de15 } = await planes(e);
    const s = await e
      .http()
      .post('/api/v1/servicios')
      .set(fl.jefe.auth)
      .send({ id: randomUUID(), plan_tarifa_id: de15, es_reserva: true });
    return e
      .http()
      .post(`/api/v1/servicios/${s.body.id as string}/retirar`)
      .set(fl.jefe.auth)
      .send({ version: s.body.version, motivo: 'El cliente no quiso esperar' });
  },
  'GET /servicios/:id/contrato.pdf': async () =>
    e
      .http()
      .get(`/api/v1/servicios/${await conContrato()}/contrato.pdf`)
      .set(await como('secretaria'))
      .buffer(true)
      .parse(binario),
  'GET /contrato/plantilla': async () =>
    e
      .http()
      .get('/api/v1/contrato/plantilla')
      .set(await como('secretaria')),
  'PUT /contrato/plantilla': async () =>
    e
      .http()
      .put('/api/v1/contrato/plantilla')
      .set(await como('administrador'))
      .send({
        id: await plantillaId(e),
        titulo: 'Contrato de ejemplo',
        clausulas: 'Condiciones de ejemplo.',
        declaracion: 'Declaración de ejemplo.',
        instrucciones: '¿Recibió las instrucciones?',
      }),
  'POST /servicios/:id/salida': async () => {
    const s = await pagadoEjemplo(1);
    return e
      .http()
      .post(`/api/v1/servicios/${s.id}/salida`)
      .set((await laFlota()).planillero.auth)
      .send({ version: s.version });
  },
  'POST /servicios/:id/llegada': async () => {
    const s = await enElAgua(2);
    return e
      .http()
      .post(`/api/v1/servicios/${s.id}/llegada`)
      .set((await laFlota()).planillero.auth)
      .send({ version: s.version });
  },
  'PATCH /servicios/:id/motorista': async () => {
    const fl = await laFlota();
    // Sirve cualquiera que esté en el agua por otro ejemplo; si no hay, sale uno.
    const estado = await e.http().get('/api/v1/jornadas/actual/estado').set(fl.jefe.auth);
    const s: { id: string; version: number } =
      estado.body.servicios?.find((x: { estado: string }) => x.estado === 'en_agua') ??
      (await enElAgua(3));
    return e
      .http()
      .patch(`/api/v1/servicios/${s.id}/motorista`)
      .set(fl.jefe.auth)
      .send({ version: s.version, motorista_id: fl.motoristas[2]!.empleadoId });
  },
  'PATCH /servicios/:id/horas': async () => {
    const fl = await laFlota();
    const s = await enElAgua(3);
    return e
      .http()
      .patch(`/api/v1/servicios/${s.id}/horas`)
      .set(fl.jefe.auth)
      .send({
        version: s.version,
        salida_en: new Date(Date.parse(s.salida_en) - 60_000).toISOString(),
        motivo: 'La salida se marcó un minuto tarde',
      });
  },
  'POST /servicios/:id/cambio-moto': async () => {
    const fl = await laFlota();
    const s = await enElAgua(4);
    const { body: motivos } = await e
      .http()
      .get('/api/v1/motivos-cambio-moto')
      .set(await como('administrador'));
    const r = await e.http().post(`/api/v1/servicios/${s.id}/cambio-moto`).set(fl.jefe.auth).send({
      id: randomUUID(),
      version: s.version,
      moto_id: fl.motos[5]!.id,
      motivo_id: motivos[0].id,
      a_mantenimiento: false,
    });
    // Se registra la llegada para dejar libres las dos motos.
    await e
      .http()
      .post(`/api/v1/servicios/${s.id}/llegada`)
      .set(fl.jefe.auth)
      .send({ version: r.body.version });
    return r;
  },
  'PATCH /servicios/:id/exceso': async () => {
    const fl = await laFlota();
    const s = await enElAgua(4);
    const horas = await e
      .http()
      .patch(`/api/v1/servicios/${s.id}/horas`)
      .set(fl.jefe.auth)
      .send({
        version: s.version,
        salida_en: new Date(Date.parse(s.salida_en) - 20 * 60_000).toISOString(),
        motivo: 'La salida se marcó veinte minutos tarde',
      });
    const fin = await e
      .http()
      .post(`/api/v1/servicios/${s.id}/llegada`)
      .set(fl.jefe.auth)
      .send({ version: horas.body.version });
    return e.http().patch(`/api/v1/servicios/${s.id}/exceso`).set(fl.jefe.auth).send({
      version: fin.body.version,
      cobrar: false,
      motivo: 'Se demoró porque ayudó a otra moto',
    });
  },
  'PATCH /servicios/:id/moto': async () => {
    const fl = await laFlota();
    const s = await enElAgua(4);
    const fin = await e
      .http()
      .post(`/api/v1/servicios/${s.id}/llegada`)
      .set(fl.jefe.auth)
      .send({ version: s.version });
    return e.http().patch(`/api/v1/servicios/${s.id}/moto`).set(fl.jefe.auth).send({
      version: fin.body.version,
      moto_id: fl.motos[5]!.id,
      motivo: 'Se marcó otra moto en la salida',
    });
  },
  'POST /servicios/:id/anular': async () => {
    const s = await vendido(4);
    return e
      .http()
      .post(`/api/v1/servicios/${s.id}/anular`)
      .set(await como('administrador'))
      .send({ version: s.version, motivo: 'Cliente desistió antes de salir' });
  },
  'POST /pagos': async () => {
    const s = await vendido(4);
    return e
      .http()
      .post('/api/v1/pagos')
      .set((await laFlota()).jefe.auth)
      .send({
        id: randomUUID(),
        servicio_id: s.id,
        concepto: 'plan',
        medio_pago_id: await medio(e, 'efectivo'),
        valor: s.valor_total,
        recibido: '150000',
      });
  },
  'POST /servicios/:id/devolucion': async () => {
    const s = await pagadoEjemplo(4);
    const adm = await como('administrador');
    // El valor contratado baja y el cliente queda con saldo a favor.
    const detalle = await e.http().get(`/api/v1/servicios/${s.id}`).set(adm);
    await e.db.query(`UPDATE alquiler.pago SET valor = valor + 20000 WHERE id = $1`, [
      detalle.body.pagos[0].id,
    ]);
    return e.http().post(`/api/v1/servicios/${s.id}/devolucion`).set(adm).send({
      id: randomUUID(),
      valor: '20000',
      medio_pago_id: detalle.body.pagos[0].medio_pago.id,
      nota: 'Pagó de más al salir',
    });
  },
  'POST /pagos/:id/anular': async () => {
    const s = await pagadoEjemplo(4);
    const detalle = await e
      .http()
      .get(`/api/v1/servicios/${s.id}`)
      .set(await como('administrador'));
    return e
      .http()
      .post(`/api/v1/pagos/${detalle.body.pagos[0].id}/anular`)
      .set(await como('administrador'))
      .send({ motivo: 'Se registró en el medio equivocado' });
  },
};

// Datos de ejemplo de la historia 3 (gasolina, gastos, novedades y dron) ------------------------
async function tanqueoEjemplo(registra: 'planillero' | 'jefe' = 'planillero') {
  const fl = await laFlota();
  await laJornada();
  return e
    .http()
    .post('/api/v1/tanqueos')
    .set(fl[registra].auth)
    .send({ id: randomUUID(), moto_id: fl.motos[5]!.id, galones: '2.5' });
}

async function compraEjemplo() {
  await laJornada();
  return e
    .http()
    .post('/api/v1/compras-gasolina')
    .set(await como('secretaria'))
    .send({ galones: '20', valor: '330000', proveedor: 'Estación ejemplo' });
}

async function gastoEjemplo() {
  const fl = await laFlota();
  await laJornada();
  const { rows } = await e.db.query<{ id: number }>(
    `SELECT id FROM alquiler.tipo_gasto WHERE codigo = 'otros_playa'`,
  );
  return e
    .http()
    .post('/api/v1/gastos')
    .set(fl.planillero.auth)
    .send({
      id: randomUUID(),
      tipo_gasto_id: rows[0]!.id,
      moto_id: fl.motos[5]!.id,
      valor: '10000',
      descripcion: 'Parqueadero de la moto',
      medio_pago_id: await medio(e, 'efectivo'),
    });
}

async function novedadEjemplo() {
  const fl = await laFlota();
  await laJornada();
  const { rows } = await e.db.query<{ id: number }>(
    `SELECT id FROM alquiler.tipo_novedad WHERE codigo = 'otro'`,
  );
  return e.http().post('/api/v1/novedades').set(fl.planillero.auth).send({
    id: randomUUID(),
    tipo_novedad_id: rows[0]!.id,
    moto_id: fl.motos[5]!.id,
    descripcion: 'Falta un chaleco salvavidas',
  });
}

async function dronEjemplo() {
  await laJornada();
  return e
    .http()
    .post('/api/v1/registros-dron')
    .set(await como('secretaria'))
    .send({
      operador_nombre: 'Operador ejemplo',
      valor_producido: '100000',
      pagos: [{ id: randomUUID(), medio_pago_id: await medio(e, 'efectivo'), valor: '100000' }],
    });
}

const EJEMPLOS_HISTORIA_3: Record<string, () => Promise<Response>> = {
  'PATCH /tanqueos/motos/:moto_id': async () => {
    const fl = await laFlota();
    await laJornada();
    return e
      .http()
      .patch(`/api/v1/tanqueos/motos/${fl.motos[5]!.id}`)
      .set(fl.planillero.auth)
      .send({ tanqueando: false });
  },
  'POST /tanqueos': () => tanqueoEjemplo(),
  'GET /tanqueos': async () => {
    await tanqueoEjemplo();
    return e
      .http()
      .get(`/api/v1/tanqueos?jornada_id=${await jornadaId()}`)
      .set(await como('secretaria'));
  },
  'POST /tanqueos/:id/aprobar': async () => {
    const t = await tanqueoEjemplo('planillero');
    return e
      .http()
      .post(`/api/v1/tanqueos/${t.body.id}/aprobar`)
      .set((await laFlota()).jefe.auth);
  },
  'POST /tanqueos/:id/anular': async () => {
    const t = await tanqueoEjemplo('planillero');
    return e
      .http()
      .post(`/api/v1/tanqueos/${t.body.id}/anular`)
      .set(await como('administrador'))
      .send({ motivo: 'Tanqueo registrado dos veces' });
  },
  'POST /compras-gasolina': () => compraEjemplo(),
  'GET /compras-gasolina': async () => {
    await compraEjemplo();
    return e
      .http()
      .get('/api/v1/compras-gasolina')
      .set(await como('jefe_playa'));
  },
  'POST /compras-gasolina/:id/anular': async () => {
    const c = await compraEjemplo();
    return e
      .http()
      .post(`/api/v1/compras-gasolina/${c.body.id}/anular`)
      .set(await como('administrador'))
      .send({ motivo: 'Compra registrada en la jornada equivocada' });
  },
  'GET /jornadas/:id/gasolina': async () => {
    await tanqueoEjemplo();
    return e
      .http()
      .get(`/api/v1/jornadas/${await jornadaId()}/gasolina`)
      .set(await como('secretaria'));
  },
  'PUT /jornadas/:id/precio-real-galon': async () => {
    await compraEjemplo();
    return e
      .http()
      .put(`/api/v1/jornadas/${await jornadaId()}/precio-real-galon`)
      .set(await como('secretaria'))
      .send({ precio: '16000', motivo: 'Precio informado por la estación' });
  },
  'POST /gastos': () => gastoEjemplo(),
  'GET /gastos': async () => {
    await gastoEjemplo();
    return e
      .http()
      .get(`/api/v1/gastos?jornada_id=${await jornadaId()}`)
      .set(await como('secretaria'));
  },
  'POST /gastos/:id/anular': async () => {
    const g = await gastoEjemplo();
    return e
      .http()
      .post(`/api/v1/gastos/${g.body.id}/anular`)
      .set(await como('administrador'))
      .send({ motivo: 'Gasto registrado dos veces' });
  },
  'POST /novedades': () => novedadEjemplo(),
  'GET /novedades': async () => {
    await novedadEjemplo();
    return e
      .http()
      .get('/api/v1/novedades?estado=todas')
      .set(await como('administrador'));
  },
  'POST /novedades/:id/resolver': async () => {
    const n = await novedadEjemplo();
    return e
      .http()
      .post(`/api/v1/novedades/${n.body.id}/resolver`)
      .set((await laFlota()).jefe.auth)
      .send({ decision: 'aprobar', comentario: 'Se repuso el chaleco' });
  },
  'POST /novedades/:id/autorizar': async () => {
    const n = await novedadEjemplo();
    const jefe = (await laFlota()).jefe;
    return e
      .http()
      .post(`/api/v1/novedades/${n.body.id}/autorizar`)
      .set(await como('secretaria'))
      .send({
        decision: 'aprobar',
        comentario: 'Se repuso el chaleco',
        autorizacion: { usuario: jefe.usuario, contrasena: jefe.clave },
      });
  },
  'POST /novedades/:id/avisar': async () => {
    const n = await novedadEjemplo();
    return e
      .http()
      .post(`/api/v1/novedades/${n.body.id}/avisar`)
      .set(await como('secretaria'));
  },
  'POST /registros-dron': () => dronEjemplo(),
  'GET /registros-dron': async () => {
    await dronEjemplo();
    return e
      .http()
      .get(`/api/v1/registros-dron?jornada_id=${await jornadaId()}`)
      .set(await como('jefe_playa'));
  },
  'POST /registros-dron/:id/anular': async () => {
    const r = await dronEjemplo();
    return e
      .http()
      .post(`/api/v1/registros-dron/${r.body.id}/anular`)
      .set(await como('administrador'))
      .send({ motivo: 'Registro del dron duplicado' });
  },
};

// Datos de ejemplo de la historia 4 (liquidación, ahorro, firma y transferencias) ----------------
let definitiva: Promise<{ dueno: string; motorista: string }> | null = null;

/** Jornada de ayer con un servicio de 60 minutos, liquidada como definitiva v1 y cerrada. */
const laDefinitiva = () =>
  (definitiva ??= (async () => {
    const fl = await laFlota();
    const adm = await conSesion(e, 'administrador');
    const snapshot = await e.app.get(SnapshotService).vigente(fechaLocal(-1));
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por, planillero_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [fechaLocal(-1), JSON.stringify(snapshot), adm.id, fl.planillero.empleadoId],
    );
    const id = rows[0]!.id;
    await e.db.query(
      `INSERT INTO alquiler.jornada_moto (jornada_id, moto_id, gasolina_inicial_pct) VALUES ($1, $2, 80)`,
      [id, fl.motos[0]!.id],
    );
    await e.db.query(
      `INSERT INTO alquiler.jornada_motorista (jornada_id, empleado_id) VALUES ($1, $2)`,
      [id, fl.motoristas[0]!.empleadoId],
    );
    await e.db.query(
      `INSERT INTO alquiler.servicio (id, jornada_id, moto_id, plan_tarifa_id, minutos_contratados,
         valor_plan, valor_minuto, motorista_id)
       VALUES ($1, $2, $3, $4, 60, 400000, 8000, $5)`,
      [randomUUID(), id, fl.motos[0]!.id, (await planes(e)).de60, fl.motoristas[0]!.empleadoId],
    );
    await e.app.get(DefinitivaService).guardar(id, 1);
    await e.db.query(
      `UPDATE alquiler.jornada SET estado = 'cerrada', cerrada_en = now(), version_liquidacion = 1
       WHERE id = $1`,
      [id],
    );
    const lineas = await e.db.query<{ id: string; tipo: string }>(
      `SELECT id, tipo FROM alquiler.liquidacion_beneficiario WHERE jornada_id = $1`,
      [id],
    );
    const de = (tipo: string) => lineas.rows.find((l) => l.tipo === tipo)!.id;
    return { dueno: de('dueno'), motorista: de('motorista') };
  })());

const EJEMPLOS_HISTORIA_4: Record<string, () => Promise<Response>> = {
  'GET /jornadas/:id/liquidacion': async () =>
    e
      .http()
      .get(`/api/v1/jornadas/${await jornadaId()}/liquidacion`)
      .set(await como('secretaria')),
  'GET /yo/mi-dia': async () => {
    const fl = await laFlota();
    await laJornada();
    return e.http().get('/api/v1/yo/mi-dia').set(fl.motoristas[0]!.auth);
  },
  'PUT /jornadas/:id/reparto-costos': async () =>
    e
      .http()
      .put(`/api/v1/jornadas/${await jornadaId()}/reparto-costos`)
      .set((await laFlota()).jefe.auth)
      .send({ planillera: null }),
  'PUT /jornadas/:id/motoristas/:empleado_id/ahorro': async () => {
    const fl = await laFlota();
    return e
      .http()
      .put(
        `/api/v1/jornadas/${await jornadaId()}/motoristas/${fl.motoristas[3]!.empleadoId}/ahorro`,
      )
      .set(fl.jefe.auth)
      .send({ valor: '0' });
  },
  'POST /jornadas/:id/motoristas/:empleado_id/firma': async () => {
    const fl = await laFlota();
    const m = fl.motoristas[4]!;
    await laJornada();
    await e.http().put('/api/v1/auth/pin').set(m.auth).send({ contrasena: m.clave, pin: '583920' });
    const dia = await e.http().get('/api/v1/yo/mi-dia').set(m.auth);
    // Se firma con el cierre iniciado; los demás ejemplos necesitan la jornada abierta.
    const pasarA = async (estado: string) =>
      e.db.query(`UPDATE alquiler.jornada SET estado = $2 WHERE id = $1`, [
        await jornadaId(),
        estado,
      ]);
    await pasarA('en_cierre');
    const r = await e
      .http()
      .post(`/api/v1/jornadas/${await jornadaId()}/motoristas/${m.empleadoId}/firma`)
      .set(m.auth)
      .send({ pin: '583920', hash: dia.body.motorista.huella });
    await pasarA('abierta');
    return r;
  },
  'POST /beneficiarios/:id/transferencia': async () =>
    e
      .http()
      .post(`/api/v1/beneficiarios/${(await laDefinitiva()).dueno}/transferencia`)
      .set(await como('secretaria'))
      .send({ referencia: 'TRF-EJEMPLO', transferido_en: new Date().toISOString() }),
  'POST /beneficiarios/:id/retener': async () =>
    e
      .http()
      .post(`/api/v1/beneficiarios/${(await laDefinitiva()).motorista}/retener`)
      .set(await como('administrador'))
      .send({ motivo: 'Cuenta bancaria por confirmar' }),
  'GET /fondos-mantenimiento': async () => {
    await laDefinitiva();
    return e
      .http()
      .get('/api/v1/fondos-mantenimiento')
      .set(await como('secretaria'));
  },
};

// Datos de ejemplo de la historia 5 (caja y cierre) ------------------------------------------------
// Cada ejemplo del cierre usa su propia jornada de días anteriores, sin operación, para no alterar la
// jornada de hoy que comparten los demás ejemplos.
let diasAtras = 9;
async function jornadaVacia(): Promise<string> {
  // La de hoy se abre antes: con una anterior sin cerrar, la apertura pediría forzarla.
  await laJornada();
  const fl = await laFlota();
  const adm = await conSesion(e, 'administrador');
  diasAtras += 1;
  const fecha = fechaLocal(-diasAtras);
  // Los parámetros de las semillas rigen desde hoy: se congela el snapshot de hoy.
  const snapshot = await e.app.get(SnapshotService).vigente(fechaLocal());
  const { rows } = await e.db.query<{ id: string }>(
    `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por, planillero_id)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [fecha, JSON.stringify(snapshot), adm.id, fl.planillero.empleadoId],
  );
  return rows[0]!.id;
}

const CLAVE = 'Clave-de-prueba-2026';
const hashDe = async (id: string, auth: Record<string, string>) =>
  (await e.http().get(`/api/v1/jornadas/${id}/cierre/verificacion`).set(auth)).body
    .hash_resumen as string;

/** Lleva una jornada vacía hasta el estado pedido con la cadena de firmas. */
async function cierreHasta(
  hasta: 'en_cierre' | 'revisada' | 'conciliada' | 'cerrada',
): Promise<string> {
  const id = await jornadaVacia();
  const fl = await laFlota();
  const sec = await como('secretaria');
  const paso = async (r: Promise<Response>) => {
    const x = await r;
    if (x.status !== 200)
      throw new Error(`Cierre de ejemplo (${x.status}): ${JSON.stringify(x.body)}`);
  };
  await paso(e.http().post(`/api/v1/jornadas/${id}/cierre/iniciar`).set(sec).send({ version: 1 }));
  if (hasta === 'en_cierre') return id;
  await paso(
    e
      .http()
      .post(`/api/v1/jornadas/${id}/cierre/firmas`)
      .set(fl.jefe.auth)
      .send({
        etapa: 'revision_jefe',
        credencial: { contrasena: CLAVE },
        hash_resumen: await hashDe(id, fl.jefe.auth),
      }),
  );
  if (hasta === 'revisada') return id;
  await paso(
    e
      .http()
      .put(`/api/v1/jornadas/${id}/caja/arqueo`)
      .set(sec)
      .send({ medios: [{ medio_pago_id: await medio(e, 'efectivo'), valor_contado: '0' }] }),
  );
  await paso(
    e
      .http()
      .post(`/api/v1/jornadas/${id}/cierre/firmas`)
      .set(sec)
      .send({
        etapa: 'conciliacion',
        credencial: { contrasena: CLAVE },
        hash_resumen: await hashDe(id, sec),
      }),
  );
  if (hasta === 'conciliada') return id;
  const adm = await como('administrador');
  await paso(
    e
      .http()
      .post(`/api/v1/jornadas/${id}/cierre/aprobar`)
      .set(adm)
      .send({ contrasena: CLAVE, hash_resumen: await hashDe(id, adm) }),
  );
  return id;
}

const EJEMPLOS_HISTORIA_5: Record<string, () => Promise<Response>> = {
  'GET /jornadas/:id/caja': async () =>
    e
      .http()
      .get(`/api/v1/jornadas/${await jornadaId()}/caja`)
      .set(await como('jefe_playa')),
  'PUT /jornadas/:id/caja/arqueo': async () =>
    e
      .http()
      .put(`/api/v1/jornadas/${await jornadaVacia()}/caja/arqueo`)
      .set(await como('secretaria'))
      .send({ medios: [{ medio_pago_id: await medio(e, 'efectivo'), valor_contado: '0' }] }),
  'GET /jornadas/:id/cierre/verificacion': async () =>
    e
      .http()
      .get(`/api/v1/jornadas/${await jornadaId()}/cierre/verificacion`)
      .set(await como('secretaria')),
  'POST /jornadas/:id/cierre/iniciar': async () =>
    e
      .http()
      .post(`/api/v1/jornadas/${await jornadaVacia()}/cierre/iniciar`)
      .set(await como('administrador'))
      .send({ version: 1 }),
  'POST /jornadas/:id/cierre/firmas': async () => {
    const id = await cierreHasta('en_cierre');
    const jefe = (await laFlota()).jefe.auth;
    return e
      .http()
      .post(`/api/v1/jornadas/${id}/cierre/firmas`)
      .set(jefe)
      .send({
        etapa: 'revision_jefe',
        credencial: { contrasena: CLAVE },
        comentario: 'Revisado',
        hash_resumen: await hashDe(id, jefe),
      });
  },
  'POST /jornadas/:id/cierre/aprobar': async () => {
    const id = await cierreHasta('conciliada');
    const adm = await como('administrador');
    return e
      .http()
      .post(`/api/v1/jornadas/${id}/cierre/aprobar`)
      .set(adm)
      .send({ contrasena: CLAVE, hash_resumen: await hashDe(id, adm) });
  },
  'POST /jornadas/:id/cierre/devolver': async () =>
    e
      .http()
      .post(`/api/v1/jornadas/${await cierreHasta('revisada')}/cierre/devolver`)
      .set(await como('secretaria'))
      .send({ destino: 'en_cierre', motivo: 'Revisar los tiempos otra vez' }),
  'POST /jornadas/:id/reabrir': async () =>
    e
      .http()
      .post(`/api/v1/jornadas/${await cierreHasta('cerrada')}/reabrir`)
      .set(await como('administrador'))
      .send({ motivo: 'Reapertura de ejemplo para corregir un dato del día', contrasena: CLAVE }),
  'GET /jornadas/:id/reportes/cierre.pdf': async () => {
    await laDefinitiva();
    const { rows } = await e.db.query<{ id: string }>(
      `SELECT id FROM alquiler.jornada WHERE fecha = $1`,
      [fechaLocal(-1)],
    );
    return e
      .http()
      .get(`/api/v1/jornadas/${rows[0]!.id}/reportes/cierre.pdf`)
      .set(await como('secretaria'))
      .buffer(true)
      .parse(binario);
  },
  'GET /jornadas/:id/reportes/duenos/:dueno_id.pdf': async () => {
    await laDefinitiva();
    const fl = await laFlota();
    const { rows } = await e.db.query<{ id: string; dueno_id: string }>(
      `SELECT j.id, m.dueno_id FROM alquiler.jornada j, alquiler.moto m
       WHERE j.fecha = $1 AND m.id = $2`,
      [fechaLocal(-1), fl.motos[0]!.id],
    );
    return e
      .http()
      .get(`/api/v1/jornadas/${rows[0]!.id}/reportes/duenos/${rows[0]!.dueno_id}.pdf`)
      .set(await como('administrador'))
      .buffer(true)
      .parse(binario);
  },
};

/** Jefe de playa con sesión en un celular propio (la sincronización exige el dispositivo). */
async function enCelular() {
  const u = await crearUsuario(e.db, 'jefe_playa');
  const dispositivo = randomUUID();
  const r = await e
    .http()
    .post('/api/v1/auth/ingresar')
    .set('X-Dispositivo-Id', dispositivo)
    .send({ usuario: u.usuario, contrasena: u.clave });
  const secreto = r.body.dispositivo_secreto as string | undefined;
  return {
    u,
    dispositivo,
    auth: {
      Authorization: `Bearer ${r.body.token_acceso as string}`,
      ...(secreto ? { 'X-Dispositivo-Secreto': secreto } : {}),
    },
  };
}

const EJEMPLOS_HISTORIA_6: Record<string, () => Promise<Response>> = {
  'POST /sync': async () => {
    const fl = await laFlota();
    await laJornada();
    const { de15 } = await planes(e);
    const c = await enCelular();
    const id = randomUUID();
    const base = {
      creada_en_disp: new Date().toISOString(),
      desfase_ms: 0,
      hora_origen: 'dispositivo',
      usuario_id: c.u.id,
      archivos: [],
    };
    return e
      .http()
      .post('/api/v1/sync')
      .set(c.auth)
      .send({
        dispositivo_id: c.dispositivo,
        operaciones: [
          {
            ...base,
            id,
            tipo: 'servicio.crear',
            entidad_id: id,
            carga: { id, moto_id: fl.motos[0]!.id, plan_tarifa_id: de15 },
            estado_visto_en: new Date().toISOString(),
          },
          { ...base, id: randomUUID(), tipo: 'servicio.anular', entidad_id: id, carga: {} },
        ],
      });
  },
  'POST /dispositivos/latido': async () => {
    const c = await enCelular();
    return e
      .http()
      .post('/api/v1/dispositivos/latido')
      .set(c.auth)
      .send({ dispositivo_id: c.dispositivo, pendientes: 0, version_app: '1.0.0' });
  },
  'GET /dispositivos': async () => {
    const c = await enCelular();
    return e.http().get('/api/v1/dispositivos').set(c.auth);
  },
  'POST /jornadas/:id/cierre/dispositivos/:dispositivo_id/confirmar': async () => {
    const id = await jornadaId();
    const c = await enCelular();
    const latido = (pendientes: number) =>
      e
        .http()
        .post('/api/v1/dispositivos/latido')
        .set(c.auth)
        .send({ dispositivo_id: c.dispositivo, pendientes, version_app: '1.0.0' });
    await latido(2);
    const r = await e
      .http()
      .post(`/api/v1/jornadas/${id}/cierre/dispositivos/${c.dispositivo}/confirmar`)
      .set(c.auth)
      .send({ pendientes: 2, motivo: 'El celular se mojó y no enciende' });
    await latido(0); // los demás ejemplos del cierre exigen dispositivos al día
    return r;
  },
};

/** Llamada de ejemplo de cada endpoint con un rol permitido. */
/** Jornada cerrada de ayer, con el dueño de la primera moto de la flota. */
async function cerradaDeAyer(): Promise<{ id: string; dueno_id: string }> {
  await laDefinitiva();
  const { rows } = await e.db.query<{ id: string; dueno_id: string }>(
    `SELECT j.id, m.dueno_id FROM alquiler.jornada j, alquiler.moto m
     WHERE j.fecha = $1 AND m.id = $2`,
    [fechaLocal(-1), (await laFlota()).motos[0]!.id],
  );
  return rows[0]!;
}

/** Sesión de un usuario vinculado al dueño de la flota de ejemplo. */
async function comoDuenoDeLaFlota(duenoId: string): Promise<Record<string, string>> {
  const u = await crearUsuario(e.db, 'dueno');
  await e.db.query(`UPDATE alquiler.dueno SET usuario_id = NULL WHERE id = $1`, [u.duenoId]);
  await e.db.query(`UPDATE alquiler.dueno SET usuario_id = $1 WHERE id = $2`, [u.id, duenoId]);
  return { Authorization: `Bearer ${(await ingresar(e, u)).token}` };
}

const notificar = async (usuarioId: string): Promise<string> => {
  const { rows } = await e.db.query<{ id: string }>(
    `INSERT INTO alquiler.notificacion (usuario_id, tipo, titulo)
     VALUES ($1, 'aviso', 'Ejemplo') RETURNING id`,
    [usuarioId],
  );
  return rows[0]!.id;
};

const suscripcionPush = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/ejemplo',
  keys: { p256dh: 'BPublica', auth: 'secreto' },
};
let conPush: Promise<{ http: Entorno['http']; auth: Record<string, string> }> | null = null;
/** La suscripción exige las claves VAPID: otra aplicación que sí las tiene. */
const laAppConPush = () =>
  (conPush ??= (async () => {
    const app = await e.otraApp({ VAPID_PUBLICA: 'publica', VAPID_PRIVADA: 'privada' });
    const http = () => request(app.getHttpServer());
    const { token } = await ingresar({ http }, await crearUsuario(e.db, 'jefe_playa'));
    return { http, auth: { Authorization: `Bearer ${token}` } };
  })());

const EJEMPLOS_HISTORIA_7: Record<string, () => Promise<Response>> = {
  'GET /tablero': async () => {
    await laJornada();
    return e
      .http()
      .get('/api/v1/tablero')
      .set(await como('secretaria'));
  },
  'GET /jornadas/:id/reportes/resumen.pdf': async () =>
    e
      .http()
      .get(`/api/v1/jornadas/${await jornadaId()}/reportes/resumen.pdf`)
      .set(await como('jefe_playa'))
      .buffer(true)
      .parse(binario),
  'GET /jornadas/:id/reportes/resumen.xlsx': async () =>
    e
      .http()
      .get(`/api/v1/jornadas/${await jornadaId()}/reportes/resumen.xlsx`)
      .set(await como('secretaria'))
      .buffer(true)
      .parse(binario),
  'POST /jornadas/:id/reportes/duenos/:dueno_id/enlace': async () => {
    const j = await cerradaDeAyer();
    return e
      .http()
      .post(`/api/v1/jornadas/${j.id}/reportes/duenos/${j.dueno_id}/enlace`)
      .set(await como('secretaria'));
  },
  'POST /reportes/:tipo': async () =>
    e
      .http()
      .post('/api/v1/reportes/ventas-moto-dia')
      .set(await como('secretaria'))
      .send({ desde: fechaLocal(-7), hasta: fechaLocal(), formato: 'xlsx' })
      .buffer(true)
      .parse(binario),
  'GET /reportes/trabajos/:id': async () => {
    const s = await conSesion(e, 'secretaria');
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.trabajo_reporte (usuario_id, tipo, solicitud)
       VALUES ($1, 'novedades', '{}') RETURNING id`,
      [s.id],
    );
    return e.http().get(`/api/v1/reportes/trabajos/${rows[0]!.id}`).set(s.auth);
  },
  'GET /reportes/exportaciones': async () => {
    const auth = await como('secretaria');
    await e.http().get('/api/v1/motos?formato=xlsx').set(auth);
    return e.http().get('/api/v1/reportes/exportaciones').set(auth);
  },
  'GET /notificaciones': async () => {
    const u = await conSesion(e, 'dueno');
    await notificar(u.id);
    return e.http().get('/api/v1/notificaciones').set(u.auth);
  },
  'POST /notificaciones/leer': async () =>
    e
      .http()
      .post('/api/v1/notificaciones/leer')
      .set(await como('motorista')),
  'POST /notificaciones/:id/leer': async () => {
    const u = await conSesion(e, 'motorista');
    return e
      .http()
      .post(`/api/v1/notificaciones/${await notificar(u.id)}/leer`)
      .set(u.auth);
  },
  'GET /notificaciones/push': async () =>
    e
      .http()
      .get('/api/v1/notificaciones/push')
      .set(await como('planillero')),
  'POST /notificaciones/suscripcion': async () => {
    const { http, auth } = await laAppConPush();
    return http().post('/api/v1/notificaciones/suscripcion').set(auth).send(suscripcionPush);
  },
  'DELETE /notificaciones/suscripcion': async () => {
    const { http, auth } = await laAppConPush();
    return http()
      .delete('/api/v1/notificaciones/suscripcion')
      .set(auth)
      .send({ endpoint: suscripcionPush.endpoint });
  },
  'GET /dueno/resumen': async () => {
    const j = await cerradaDeAyer();
    return e
      .http()
      .get(`/api/v1/dueno/resumen?mes=${fechaLocal(-1).slice(0, 7)}`)
      .set(await comoDuenoDeLaFlota(j.dueno_id));
  },
  'GET /dueno/liquidaciones/:jornada_id': async () => {
    const j = await cerradaDeAyer();
    return e
      .http()
      .get(`/api/v1/dueno/liquidaciones/${j.id}`)
      .set(await comoDuenoDeLaFlota(j.dueno_id));
  },
};

const EJEMPLOS: Record<string, () => Promise<Response>> = {
  'GET /salud': () => e.http().get('/api/v1/salud'),
  'GET /metricas': () =>
    e
      .http()
      .get('/api/v1/metricas')
      .set('Authorization', `Bearer ${TOKEN_METRICAS}`)
      .buffer(true)
      .parse((res, cb) => {
        let texto = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => (texto += c));
        res.on('end', () => cb(null, texto));
      }),
  'POST /auth/ingresar': async () => {
    const u = await crearUsuario(e.db, 'secretaria');
    return e.http().post('/api/v1/auth/ingresar').send({ usuario: u.usuario, contrasena: u.clave });
  },
  'POST /auth/renovar': async () => {
    const { cookie } = await ingresar(e, await crearUsuario(e.db, 'jefe_playa'));
    return e.http().post('/api/v1/auth/renovar').set('Cookie', cookie);
  },
  'POST /auth/salir': async () => {
    const { token } = await ingresar(e, await crearUsuario(e.db, 'vendedor'));
    return e.http().post('/api/v1/auth/salir').set('Authorization', `Bearer ${token}`);
  },
  'POST /auth/cambiar-clave': async () => {
    const u = await crearUsuario(e.db, 'planillero');
    const { token } = await ingresar(e, u);
    return e
      .http()
      .post('/api/v1/auth/cambiar-clave')
      .set('Authorization', `Bearer ${token}`)
      .send({ actual: u.clave, nueva: 'Otra-clave-segura-9' });
  },
  'GET /auth/yo': async () => {
    const { token } = await ingresar(e, await crearUsuario(e.db, 'dueno'));
    return e.http().get('/api/v1/auth/yo').set('Authorization', `Bearer ${token}`);
  },
  'POST /archivos/solicitud': async () => (await archivoSolicitado()).respuesta,
  'POST /archivos/:id/confirmar': async () => {
    const { auth, respuesta } = await archivoSolicitado();
    e.almacen.subir(respuesta.body.url_put, JPEG);
    return e.http().post(`/api/v1/archivos/${respuesta.body.archivo_id}/confirmar`).set(auth);
  },
  'GET /archivos/:id/url': async () => {
    const { auth, respuesta } = await archivoSolicitado();
    e.almacen.subir(respuesta.body.url_put, JPEG);
    await e.http().post(`/api/v1/archivos/${respuesta.body.archivo_id}/confirmar`).set(auth);
    return e.http().get(`/api/v1/archivos/${respuesta.body.archivo_id}/url`).set(auth);
  },
  ...EJEMPLOS_HISTORIA_1,
  ...EJEMPLOS_HISTORIA_2,
  ...EJEMPLOS_HISTORIA_3,
  ...EJEMPLOS_HISTORIA_4,
  ...EJEMPLOS_HISTORIA_5,
  ...EJEMPLOS_HISTORIA_6,
  ...EJEMPLOS_HISTORIA_7,
};

async function archivoSolicitado() {
  const { token } = await ingresar(e, await crearUsuario(e.db, 'jefe_playa'));
  const auth = { Authorization: `Bearer ${token}` };
  const respuesta = await e
    .http()
    .post('/api/v1/archivos/solicitud')
    .set(auth)
    .send({
      tipo: 'recibo_tanqueo',
      mime: 'image/jpeg',
      tamano_bytes: JPEG.byteLength,
      sha256: createHash('sha256').update(JPEG).digest('hex'),
    });
  return { auth, respuesta };
}

beforeAll(async () => {
  e = await levantarEntorno();
  // La jornada congela parámetros, planes y tramos vigentes: se cargan los datos iniciales.
  await cargarSemillas(e);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

describe('contrato de los endpoints', () => {
  it('cada endpoint declara su esquema de respuesta y su regla de acceso', () => {
    const rutas = rutasRegistradas(e);
    expect(rutas.length).toBeGreaterThan(0);
    const sinEsquema = rutas
      .filter((r) => !Reflect.getMetadata(ESQUEMA_RESPUESTA, r.manejador))
      .map((r) => r.clave);
    expect(sinEsquema, 'Endpoints sin @Respuesta').toEqual([]);
    const sinAcceso = rutas
      .filter((r) =>
        [METADATO_PUBLICO, METADATO_SOLO_SESION, METADATO_PERMISO].every(
          (m) => !Reflect.getMetadata(m, r.manejador) && !Reflect.getMetadata(m, r.controlador),
        ),
      )
      .map((r) => r.clave);
    expect(sinAcceso, 'Endpoints sin @Publico, @SoloSesion ni @Permiso').toEqual([]);
  });

  it('cada endpoint tiene una llamada de ejemplo en esta prueba', () => {
    const faltan = rutasRegistradas(e)
      .map((r) => r.clave)
      .filter((c) => !EJEMPLOS[c]);
    expect(faltan, 'Agregue un ejemplo en EJEMPLOS').toEqual([]);
  });

  // Una sola prueba llama a los más de 120 endpoints: con cobertura y la suite en paralelo pasa de 45 s.
  it('la respuesta real de cada endpoint cumple su esquema', async () => {
    for (const ruta of rutasRegistradas(e)) {
      const respuesta = await EJEMPLOS[ruta.clave]!();
      const esquema = Reflect.getMetadata(ESQUEMA_RESPUESTA, ruta.manejador) as z.ZodType;
      expect(respuesta.status, `${ruta.clave}: ${JSON.stringify(respuesta.body)}`).toBeLessThan(
        300,
      );
      expect(respuesta.headers['x-servidor-en'], ruta.clave).toBeDefined();
      if (esquema === SinContenido) {
        expect(respuesta.status, ruta.clave).toBe(204);
        expect(respuesta.text, ruta.clave).toBe('');
        continue;
      }
      const resultado = esquema.safeParse(respuesta.body);
      expect(resultado.success, `${ruta.clave}: ${JSON.stringify(resultado.error?.issues)}`).toBe(
        true,
      );
    }
  }, 180_000);
});
