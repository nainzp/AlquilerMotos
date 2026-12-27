// Datos de operación para las pruebas de la historia 2: flota con dueño, motoristas, planillera y
// jornada del día abierta por el jefe de playa.
import { randomUUID } from 'node:crypto';
import { conSesion, type Entorno, fechaLocal } from './entorno.js';

export type Sesion = Awaited<ReturnType<typeof conSesion>>;

let secuencia = 0;

export interface Flota {
  motos: { id: string; nombre: string }[];
  motoristas: Sesion[];
  planillero: Sesion;
  jefe: Sesion;
}

/** Crea un dueño, `n` motos activas, `n` motoristas con sesión, una planillera y un jefe de playa. */
export async function prepararFlota(e: Entorno, n = 2): Promise<Flota> {
  secuencia += 1;
  const { rows } = await e.db.query<{ id: string }>(
    `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento)
     VALUES ($1, 'CC', $2) RETURNING id`,
    [`Dueño flota ${secuencia}`, `9${String(secuencia).padStart(5, '0')}${Date.now() % 10000}`],
  );
  const duenoId = rows[0]!.id;
  const motos: Flota['motos'] = [];
  for (let i = 0; i < n; i++) {
    const nombre = `MOTO ${secuencia}-${i} ${randomUUID().slice(0, 4).toUpperCase()}`;
    const codigo = `M${secuencia}${i}${randomUUID().slice(0, 3).toUpperCase()}`.replace(/-/g, '');
    const m = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.moto (nombre, codigo, dueno_id, capacidad_tanque_gal)
       VALUES ($1, $2, $3, 18) RETURNING id`,
      [nombre, codigo.slice(0, 10), duenoId],
    );
    motos.push({ id: m.rows[0]!.id, nombre });
  }
  const motoristas: Sesion[] = [];
  for (let i = 0; i < n; i++) motoristas.push(await conSesion(e, 'motorista'));
  return {
    motos,
    motoristas,
    planillero: await conSesion(e, 'planillero'),
    jefe: await conSesion(e, 'jefe_playa'),
  };
}

/** Cuerpo de apertura: cada moto con 80 % de gasolina y todos los motoristas en la lista del día. */
export function apertura(f: Flota, extra: Record<string, unknown> = {}) {
  return {
    motos: f.motos.map((m) => ({ moto_id: m.id, gasolina_inicial_pct: 80 })),
    motoristas: f.motoristas.map((m) => m.empleadoId),
    planillero_id: f.planillero.empleadoId,
    ...extra,
  };
}

/** Abre la jornada de hoy con el jefe de playa de la flota. Devuelve su id. */
export async function abrirJornada(e: Entorno, f: Flota): Promise<string> {
  const r = await e.http().post('/api/v1/jornadas').set(f.jefe.auth).send(apertura(f));
  if (r.status !== 201)
    throw new Error(`Apertura fallida (${r.status}): ${JSON.stringify(r.body)}`);
  return r.body.id as string;
}

/** Inserta una jornada directamente (para preparar días anteriores). */
export async function jornadaDirecta(
  e: Entorno,
  dias: number,
  estado: 'abierta' | 'cerrada',
  abiertaPor: string,
): Promise<string> {
  const { rows } = await e.db.query<{ id: string }>(
    `INSERT INTO alquiler.jornada (fecha, estado, parametros_snapshot, abierta_por, cerrada_en)
     VALUES ($1, $2::alquiler.estado_jornada, '{}', $3, CASE WHEN $2::text = 'cerrada' THEN now() END) RETURNING id`,
    [fechaLocal(dias), estado, abiertaPor],
  );
  return rows[0]!.id;
}

export interface Planes {
  de15: number;
  de60: number;
}

export async function planes(e: Entorno): Promise<Planes> {
  const { rows } = await e.db.query<{ id: number; minutos: number }>(
    `SELECT id, minutos FROM alquiler.plan_tarifa WHERE activo AND vigente_hasta IS NULL`,
  );
  return {
    de15: rows.find((p) => p.minutos === 15)!.id,
    de60: rows.find((p) => p.minutos === 60)!.id,
  };
}

export async function medio(e: Entorno, codigo: string): Promise<number> {
  const { rows } = await e.db.query<{ id: number }>(
    `SELECT id FROM alquiler.medio_pago WHERE codigo = $1`,
    [codigo],
  );
  return rows[0]!.id;
}

/** Esperado de caja de un medio en la jornada (vista v_esperado_caja), como número de pesos. */
export async function esperado(e: Entorno, jornadaId: string, medioId: number): Promise<number> {
  const { rows } = await e.db.query<{ v: string | null }>(
    `SELECT valor_esperado::text AS v FROM alquiler.v_esperado_caja
     WHERE jornada_id = $1 AND medio_pago_id = $2`,
    [jornadaId, medioId],
  );
  return Number(rows[0]?.v ?? 0);
}

/** JPEG mínimo válido (magic bytes) para las cargas de prueba. */
export const JPEG_PRUEBA = new Uint8Array([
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
  ...Array(64).fill(7),
]);

/** Solicita, sube y confirma un archivo; devuelve su id. */
export async function subirArchivo(
  e: Entorno,
  s: Sesion,
  tipo:
    | 'foto_novedad'
    | 'foto_horometro'
    | 'recibo_tanqueo'
    | 'soporte_gasto'
    | 'comprobante_pago'
    | 'soporte_caja',
): Promise<string> {
  const { createHash } = await import('node:crypto');
  const contenido = new Uint8Array([...JPEG_PRUEBA, Math.floor(Math.random() * 255)]);
  const solicitud = await e
    .http()
    .post('/api/v1/archivos/solicitud')
    .set(s.auth)
    .send({
      tipo,
      mime: 'image/jpeg',
      tamano_bytes: contenido.byteLength,
      sha256: createHash('sha256').update(contenido).digest('hex'),
    });
  if (solicitud.status !== 201)
    throw new Error(`Solicitud fallida (${solicitud.status}): ${JSON.stringify(solicitud.body)}`);
  e.almacen.subir(solicitud.body.url_put as string, contenido);
  const r = await e
    .http()
    .post(`/api/v1/archivos/${solicitud.body.archivo_id as string}/confirmar`)
    .set(s.auth);
  if (r.status !== 200 && r.status !== 201)
    throw new Error(`Confirmación fallida (${r.status}): ${JSON.stringify(r.body)}`);
  return solicitud.body.archivo_id as string;
}
