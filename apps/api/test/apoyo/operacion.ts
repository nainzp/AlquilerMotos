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

/** Cuerpo de apertura: cada moto con 80 % de gasolina y su motorista. */
export function apertura(f: Flota, extra: Record<string, unknown> = {}) {
  return {
    motos: f.motos.map((m, i) => ({
      moto_id: m.id,
      gasolina_inicial_pct: 80,
      motorista_id: f.motoristas[i % f.motoristas.length]!.empleadoId,
    })),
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
