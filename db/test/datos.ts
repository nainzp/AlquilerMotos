// Datos mínimos para las pruebas de base de datos. Cada llamada crea registros nuevos con valores
// únicos, para que las pruebas no dependan unas de otras ni del orden en que corren.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

let secuencia = 0;
/** Número único dentro de la corrida (para documentos, códigos y fechas). */
export function unico(): number {
  secuencia += 1;
  return secuencia;
}

/** Fecha única a partir del 1-ene-2030 (jornada.fecha es UNIQUE). */
export function fechaUnica(): string {
  const d = new Date(Date.UTC(2030, 0, 1));
  d.setUTCDate(d.getUTCDate() + unico());
  return d.toISOString().slice(0, 10);
}

/** Espera que la promesa falle con el SQLSTATE dado (y, si se indica, con esa restricción). */
export async function codigoDeError(promesa: Promise<unknown>): Promise<{
  code?: string;
  constraint?: string;
  message: string;
}> {
  try {
    await promesa;
  } catch (error) {
    return error as { code?: string; constraint?: string; message: string };
  }
  throw new Error('Se esperaba un error de la base y la operación terminó bien.');
}

export interface Escenario {
  usuarioId: string;
  duenoId: string;
  motoId: string;
  motoristaId: string;
  planId: number;
  jornadaId: string;
  medioPagoId: number;
}

/**
 * Crea un usuario administrador, un dueño, una moto (tanque de 18,5 galones), un motorista, un plan
 * de 15 minutos, un medio de pago y una jornada abierta.
 */
export async function crearEscenario(c: pg.Client): Promise<Escenario> {
  const n = unico();
  const usuario = await c.query<{ id: string }>(
    `INSERT INTO alquiler.usuario (usuario, nombre_completo, rol, password_hash)
     VALUES ($1, 'Usuario de Prueba', 'administrador', 'x') RETURNING id`,
    [`prueba${n}`],
  );
  const usuarioId = usuario.rows[0]!.id;
  const dueno = await c.query<{ id: string }>(
    `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento)
     VALUES ('Dueño de Prueba', 'CC', $1) RETURNING id`,
    [`7${String(n).padStart(7, '0')}`],
  );
  const duenoId = dueno.rows[0]!.id;
  const moto = await c.query<{ id: string }>(
    `INSERT INTO alquiler.moto (nombre, codigo, dueno_id, capacidad_tanque_gal)
     VALUES ($1, $2, $3, 18.5) RETURNING id`,
    [`MOTO PRUEBA ${n}`, `P${n}`, duenoId],
  );
  const motista = await c.query<{ id: string }>(
    `INSERT INTO alquiler.empleado (nombre_completo, tipo_documento, numero_documento, cargo)
     VALUES ('Motorista de Prueba', 'CC', $1, 'motorista') RETURNING id`,
    [`6${String(n).padStart(7, '0')}`],
  );
  const plan = await c.query<{ id: number }>(
    // Vigencia de un año propio para no chocar con ex_plan_solape de otros escenarios.
    `INSERT INTO alquiler.plan_tarifa (nombre, minutos, valor, vigente_desde, vigente_hasta)
     VALUES ('15 minutos', 15, 120000, $1, $2) RETURNING id`,
    [`${2100 + n}-01-01`, `${2101 + n}-01-01`],
  );
  const medio = await c.query<{ id: number }>(
    `INSERT INTO alquiler.medio_pago (codigo, nombre) VALUES ($1, $1) RETURNING id`,
    [`medio${n}`],
  );
  const jornada = await c.query<{ id: string }>(
    `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por)
     VALUES ($1, '{}', $2) RETURNING id`,
    [fechaUnica(), usuarioId],
  );
  return {
    usuarioId,
    duenoId,
    motoId: moto.rows[0]!.id,
    motoristaId: motista.rows[0]!.id,
    planId: plan.rows[0]!.id,
    jornadaId: jornada.rows[0]!.id,
    medioPagoId: medio.rows[0]!.id,
  };
}

/** Inserta un servicio vendido de 15 minutos ($120.000) y devuelve su id. */
export async function crearServicio(
  c: pg.Client,
  e: Escenario,
  extra: { estado?: string; salidaEn?: string } = {},
): Promise<string> {
  const id = randomUUID();
  await c.query(
    `INSERT INTO alquiler.servicio (id, jornada_id, moto_id, plan_tarifa_id, minutos_contratados,
       valor_plan, valor_minuto, motorista_id, estado, salida_en)
     VALUES ($1, $2, $3, $4, 15, 120000, 8000, $5, $6, $7)`,
    [
      id,
      e.jornadaId,
      e.motoId,
      e.planId,
      e.motoristaId,
      extra.estado ?? 'vendido',
      extra.salidaEn ?? null,
    ],
  );
  return id;
}

/** Inserta un pago de $120.000 del servicio dado y devuelve su id. */
export async function crearPago(c: pg.Client, e: Escenario, servicioId: string): Promise<string> {
  const id = randomUUID();
  await c.query(
    `INSERT INTO alquiler.pago (id, jornada_id, servicio_id, concepto, medio_pago_id, valor)
     VALUES ($1, $2, $3, 'plan', $4, 120000)`,
    [id, e.jornadaId, servicioId, e.medioPagoId],
  );
  return id;
}

/** Cierra la jornada (estado «cerrada» con su marca de cierre). */
export async function cerrarJornada(c: pg.Client, jornadaId: string): Promise<void> {
  await c.query(
    `UPDATE alquiler.jornada SET estado = 'cerrada', cerrada_en = now() WHERE id = $1`,
    [jornadaId],
  );
}

/**
 * Valores de una liquidación por moto que cumplen todas las restricciones: el ejemplo del cliente
 * (60 minutos, $400.000; empresa $80.000; costos $90.000; motorista $46.000; dueño $184.000).
 */
export function liquidacionValida(e: Escenario, version = 1): Record<string, unknown> {
  return {
    jornada_id: e.jornadaId,
    moto_id: e.motoId,
    version,
    servicios: 1,
    minutos_facturados: 60,
    valor_venta: 400000,
    pct_empresa: 20,
    ingreso_empresa: 80000,
    neto: 320000,
    galones: 1.71,
    gasolina: 30000,
    otros_playa: 10000,
    planillera: 35000,
    almuerzo: 15000,
    base_calculo: 230000,
    motorista: 46000,
    mantenimiento: 4600,
    motorista_neto: 41400,
    ingreso_dueno: 184000,
    parametros: '{}',
    hash_calculo: 'a'.repeat(64),
  };
}

/** INSERT genérico a partir de un objeto columna → valor. */
export async function insertar(
  c: pg.Client,
  tabla: string,
  fila: Record<string, unknown>,
): Promise<pg.QueryResult> {
  const columnas = Object.keys(fila);
  const marcas = columnas.map((_, i) => `$${i + 1}`);
  return c.query(
    `INSERT INTO ${tabla} (${columnas.join(', ')}) VALUES (${marcas.join(', ')}) RETURNING *`,
    Object.values(fila),
  );
}
