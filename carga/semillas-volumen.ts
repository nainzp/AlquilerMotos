// T172 · Volumen de RNF-07: 30 motos, 60 usuarios y 5 años de historia a 400 servicios por día.
// SOLO PARA LA BASE DESECHABLE DE PRUEBAS: lo corre `pnpm carga:local --volumen` después de abrir la
// jornada de hoy, con el usuario dueño de la base (DATABASE_URL_MIGRACIONES). Nunca en producción.
//
// Qué deja:
// - Hasta 10 dueños y 30 motos (las nuevas se suman a la jornada de hoy con su motorista).
// - Empleados con usuario hasta completar 60 usuarios (la clave es aleatoria y no se guarda: no ingresan).
// - Una jornada cerrada por cada uno de los 1.825 días anteriores a hoy, con las 30 motos, 400 servicios
//   liquidados y su pago, la liquidación definitiva por moto y las líneas de dueños, motoristas,
//   planillera, fondo y empresa, consistentes con las restricciones de la base (≈ 730.000 servicios).
// Los disparadores se apagan durante la carga (session_replication_role = replica): la historia no
// deja auditoría ni pasa por el bloqueo de jornadas cerradas, y se escribe en lotes de 30 días.
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import pg from 'pg';

const URL_BD = process.env.DATABASE_URL_MIGRACIONES;
if (!URL_BD) throw new Error('Falta DATABASE_URL_MIGRACIONES');
if (process.env.NODE_ENV === 'production') {
  throw new Error('ABORTADO: semillas-volumen.ts no puede ejecutarse con NODE_ENV=production');
}
{
  const parsed = new URL(URL_BD);
  const host = parsed.hostname.toLowerCase();
  const nombreBd = parsed.pathname.replace(/^\//, '').toLowerCase();
  const hostsLocales = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);
  if (!hostsLocales.has(host)) {
    throw new Error(`ABORTADO: semillas-volumen.ts solo corre en hosts locales (host "${host}")`);
  }
  if (!/(^malibu_e2e$|_e2e$|_carga$|_test$)/.test(nombreBd)) {
    throw new Error(
      `ABORTADO: semillas-volumen.ts solo corre sobre una base desechable (_e2e/_carga/_test), detectada "${nombreBd}"`,
    );
  }
}

const MOTOS = 30;
const USUARIOS = 60;
const DIAS = Number(process.env.VOLUMEN_DIAS ?? 5 * 365);
const SERVICIOS_DIA = 400;
const LOTE_DIAS = 30;

const bd = new pg.Client({ connectionString: URL_BD });
await bd.connect();
const uno = async <T>(sql: string, valores: unknown[] = []) =>
  (await bd.query(sql, valores)).rows[0] as T;

const inicio = Date.now();
const hoy = await uno<{ id: string; fecha: string; abierta_por: string; planillero_id: string }>(
  `SELECT id, fecha::text, abierta_por, planillero_id FROM alquiler.jornada
    WHERE estado = 'abierta' ORDER BY fecha DESC LIMIT 1`,
);
if (!hoy) throw new Error('Abra primero la jornada de hoy');

await bd.query('BEGIN');

// Dueños y motos -------------------------------------------------------------------------------
const duenos = Number((await uno<{ n: string }>('SELECT count(*) n FROM alquiler.dueno')).n);
for (let i = duenos; i < 10; i++) {
  await bd.query(
    `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento)
     VALUES ($1, 'CC', $2)`,
    [`Dueño Volumen ${String(i + 1).padStart(2, '0')}`, `9100${String(i).padStart(4, '0')}`],
  );
}
const motos = Number((await uno<{ n: string }>('SELECT count(*) n FROM alquiler.moto')).n);
for (let i = motos; i < MOTOS; i++) {
  const n = String(i + 1).padStart(2, '0');
  await bd.query(
    `INSERT INTO alquiler.moto (nombre, codigo, dueno_id, capacidad_tanque_gal)
     VALUES ($1, $2, (SELECT id FROM alquiler.dueno ORDER BY numero_documento OFFSET $3 LIMIT 1), 16)`,
    [`MOTO VOLUMEN ${n}`, `VOL${n}`, i % 10],
  );
}

// Empleados con usuario hasta 60 usuarios ---------------------------------------------------------
const hash = await argon2.hash(randomBytes(24).toString('hex'), { type: argon2.argon2id });
let usuarios = Number((await uno<{ n: string }>('SELECT count(*) n FROM alquiler.usuario')).n);
for (let i = 1; usuarios < USUARIOS; i++, usuarios++) {
  const cargo = i % 12 === 0 ? 'vendedor' : i % 20 === 0 ? 'planillero' : 'motorista';
  const usuario = `vol.${cargo}.${String(i).padStart(2, '0')}`;
  const u = await uno<{ id: string }>(
    `INSERT INTO alquiler.usuario (usuario, nombre_completo, rol, password_hash)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [usuario, `Empleado Volumen ${i}`, cargo, hash],
  );
  await bd.query(
    `INSERT INTO alquiler.empleado (nombre_completo, tipo_documento, numero_documento, cargo, usuario_id)
     VALUES ($1, 'CC', $2, $3, $4)`,
    [`Empleado Volumen ${i}`, `8100${String(i).padStart(4, '0')}`, cargo, u.id],
  );
}

// Las motos y los motoristas nuevos entran a la jornada de hoy.
await bd.query(
  `INSERT INTO alquiler.jornada_moto (jornada_id, moto_id, gasolina_inicial_pct)
   SELECT $1, id, 100 FROM alquiler.moto
    WHERE activo AND id NOT IN (SELECT moto_id FROM alquiler.jornada_moto WHERE jornada_id = $1)`,
  [hoy.id],
);
await bd.query(
  `INSERT INTO alquiler.jornada_motorista (jornada_id, empleado_id)
   SELECT $1, id FROM alquiler.empleado WHERE cargo = 'motorista' AND activo
   ON CONFLICT DO NOTHING`,
  [hoy.id],
);
await bd.query('COMMIT');

// Historia -------------------------------------------------------------------------------------
// Tablas auxiliares: motos con el motorista que las atendió en la historia y los planes de 15 y 60 minutos.
await bd.query(`SET session_replication_role = replica`);
await bd.query(`
  CREATE TEMP TABLE vol_moto AS
  WITH e AS (SELECT id, (row_number() OVER (ORDER BY numero_documento) - 1)::int AS n
               FROM alquiler.empleado WHERE cargo = 'motorista' AND activo),
       m AS (SELECT id, dueno_id, (row_number() OVER (ORDER BY codigo) - 1)::int AS n
               FROM alquiler.moto WHERE activo)
  SELECT m.id, m.dueno_id, m.n, e.id AS motorista_id
    FROM m JOIN e ON e.n = m.n % (SELECT count(*) FROM e);
  CREATE TEMP TABLE vol_plan AS
  SELECT id, minutos, valor FROM alquiler.plan_tarifa
   WHERE activo AND minutos = 15 AND vigente_hasta IS NULL LIMIT 1;
`);
const planes = Number((await uno<{ n: string }>('SELECT count(*) n FROM vol_plan')).n);
if (planes < 1) throw new Error('Falta el plan de 15 minutos');

for (let desde = DIAS; desde > 0; desde -= LOTE_DIAS) {
  const hasta = Math.max(desde - LOTE_DIAS + 1, 1);
  await bd.query('BEGIN');
  const valores = [hoy.id, desde, hasta];
  // Jornadas cerradas del lote, con el snapshot de parámetros de la de hoy.
  await bd.query(
    `INSERT INTO alquiler.jornada (fecha, estado, planillero_id, parametros_snapshot, precio_real_galon,
                                   version_liquidacion, abierta_por, abierta_en, cerrada_en)
     SELECT h.fecha - d, 'cerrada', h.planillero_id, h.parametros_snapshot, 16500, 1, h.abierta_por,
            ((h.fecha - d) + time '07:00') AT TIME ZONE 'America/Bogota',
            ((h.fecha - d) + time '19:00') AT TIME ZONE 'America/Bogota'
       FROM alquiler.jornada h, generate_series($3::int, $2::int) d
      WHERE h.id = $1`,
    valores,
  );
  await bd.query(`
    CREATE TEMP TABLE vol_jornada ON COMMIT DROP AS
    SELECT j.id, j.fecha, j.abierta_por, j.planillero_id FROM alquiler.jornada j
     WHERE j.estado = 'cerrada' AND j.id NOT IN (SELECT DISTINCT jornada_id FROM alquiler.liquidacion_moto)`);
  await bd.query(`
    INSERT INTO alquiler.jornada_moto (jornada_id, moto_id, gasolina_inicial_pct)
    SELECT j.id, m.id, 100 FROM vol_jornada j CROSS JOIN vol_moto m`);
  await bd.query(`
    INSERT INTO alquiler.jornada_motorista (jornada_id, empleado_id)
    SELECT j.id, m.motorista_id FROM vol_jornada j
     CROSS JOIN (SELECT DISTINCT motorista_id FROM vol_moto) m`);
  // 400 servicios por día: cada moto sale unas 13 veces, cada 40 minutos desde las 8:00, en el bloque
  // de 15 minutos; uno de cada tres contrata 15 minutos adicionales, uno de cada siete regresa con 5 de
  // exceso y uno de cada cuatro guarda nombre y teléfono del cliente.
  await bd.query(
    `INSERT INTO alquiler.servicio (id, jornada_id, moto_id, plan_tarifa_id, minutos_adicionales, minutos_contratados,
       valor_adicional,
       valor_plan, valor_minuto, motorista_id, cliente_nombre, cliente_telefono, estado, salida_en,
       llegada_en, salida_origen, llegada_origen, minutos_reales, minutos_exceso, valor_exceso,
       creado_en, creado_por)
     SELECT gen_random_uuid(), j.id, m.id, p.id, a.adicionales, p.minutos + a.adicionales,
            a.adicionales * 8000, p.valor, 8000, m.motorista_id,
            CASE WHEN s.n % 4 = 0 THEN 'Cliente ' || s.n END,
            CASE WHEN s.n % 4 = 0 THEN '300' || lpad((s.n * 7919 % 10000000)::text, 7, '0') END,
            'liquidado', t.salida, t.salida + make_interval(mins => p.minutos + a.adicionales + x.exceso),
            'servidor', 'servidor', p.minutos + a.adicionales + x.exceso, x.exceso, x.exceso * 8000,
            t.salida, j.abierta_por
       FROM vol_jornada j
       CROSS JOIN generate_series(0, ${SERVICIOS_DIA - 1}) AS s(n)
       JOIN vol_moto m ON m.n = s.n % ${MOTOS}
       CROSS JOIN vol_plan p
       CROSS JOIN LATERAL (SELECT CASE WHEN s.n % 3 = 0 THEN 15 ELSE 0 END AS adicionales) a
       CROSS JOIN LATERAL (SELECT CASE WHEN s.n % 7 = 0 THEN 5 ELSE 0 END AS exceso) x
       CROSS JOIN LATERAL (SELECT ((j.fecha + time '08:00') AT TIME ZONE 'America/Bogota')
                                  + make_interval(mins => (s.n / ${MOTOS}) * 40) AS salida) t`,
  );
  await bd.query(`
    INSERT INTO alquiler.pago (id, jornada_id, servicio_id, concepto, medio_pago_id, valor, referencia,
                               registrado_en, registrado_por)
    SELECT gen_random_uuid(), s.jornada_id, s.id, 'plan', mp.id, s.valor_total,
           CASE WHEN mp.requiere_referencia THEN 'REF' || replace(s.id::text, '-', '') END,
           s.creado_en, s.creado_por
      FROM alquiler.servicio s
      JOIN vol_jornada j ON j.id = s.jornada_id
      JOIN alquiler.medio_pago mp ON mp.id = 1 + (abs(hashtext(s.id::text)) % 6)`);
  // Liquidación definitiva por moto (RN-03 a RN-11, sin gasolina ni otros gastos de playa).
  await bd.query(`
    INSERT INTO alquiler.liquidacion_moto (jornada_id, moto_id, version, servicios, minutos_facturados,
      valor_venta, pct_empresa, ingreso_empresa, neto, galones, gasolina, otros_playa, planillera,
      almuerzo, base_calculo, motorista, mantenimiento, motorista_neto, ingreso_dueno, parametros,
      hash_calculo, calculado_en)
    SELECT a.jornada_id, a.moto_id, 1, a.servicios, a.minutos, a.venta, 20, c.empresa, a.venta - c.empresa,
           0, 0, 0, c.planillera, 15000, c.base, c.motorista, c.mant, c.motorista - c.mant,
           c.base - c.motorista, '{}'::jsonb,
           encode(sha256(convert_to(a.jornada_id::text || a.moto_id::text, 'UTF8')), 'hex'),
           now()
      FROM (SELECT s.jornada_id, s.moto_id, count(*)::int AS servicios,
                   sum(s.minutos_contratados + s.minutos_exceso)::int AS minutos,
                   (sum(sum(s.minutos_contratados + s.minutos_exceso))
                      OVER (PARTITION BY s.jornada_id))::int AS minutos_dia,
                   sum(s.valor_total) AS venta
              FROM alquiler.servicio s JOIN vol_jornada j ON j.id = s.jornada_id
             GROUP BY s.jornada_id, s.moto_id) a
      CROSS JOIN LATERAL (SELECT round(a.venta * 0.2, 0) AS empresa,
                                 -- RN-07: por el total del día, repartido según los minutos de cada moto.
                                 round((35000 + greatest(a.minutos_dia - 180, 0) / 60.0 * 15000)
                                       * a.minutos / a.minutos_dia, 0) AS planillera) e
      CROSS JOIN LATERAL (SELECT a.venta - e.empresa - e.planillera - 15000 AS base) b
      CROSS JOIN LATERAL (SELECT e.empresa, e.planillera, b.base,
                                 greatest(round(b.base * 0.2, 0), 0) AS motorista,
                                 round(greatest(round(b.base * 0.2, 0), 0) * 0.1, 0) AS mant) c`);
  // Líneas por beneficiario, transferidas al día siguiente.
  await bd.query(`
    INSERT INTO alquiler.liquidacion_beneficiario (jornada_id, version, tipo, dueno_id, empleado_id, moto_id,
      valor, estado_transferencia, referencia, transferido_en)
    SELECT l.jornada_id, 1, 'dueno'::alquiler.tipo_beneficiario, m.dueno_id, NULL::uuid, NULL::uuid,
           sum(l.ingreso_dueno), 'transferido'::alquiler.estado_transferencia, 'TRF-VOL',
           max(l.calculado_en)
      FROM alquiler.liquidacion_moto l JOIN vol_jornada j ON j.id = l.jornada_id
      JOIN vol_moto m ON m.id = l.moto_id GROUP BY l.jornada_id, m.dueno_id
    UNION ALL
    SELECT l.jornada_id, 1, 'motorista', NULL, m.motorista_id, NULL, sum(l.motorista_neto),
           'transferido', 'TRF-VOL', max(l.calculado_en)
      FROM alquiler.liquidacion_moto l JOIN vol_jornada j ON j.id = l.jornada_id
      JOIN vol_moto m ON m.id = l.moto_id GROUP BY l.jornada_id, m.motorista_id
    UNION ALL
    SELECT l.jornada_id, 1, 'planillero', NULL, j.planillero_id, NULL, sum(l.planillera),
           'transferido', 'TRF-VOL', max(l.calculado_en)
      FROM alquiler.liquidacion_moto l JOIN vol_jornada j ON j.id = l.jornada_id
     GROUP BY l.jornada_id, j.planillero_id
    UNION ALL
    SELECT l.jornada_id, 1, 'fondo_mantenimiento', NULL, NULL, l.moto_id, l.mantenimiento,
           'no_aplica', NULL, NULL
      FROM alquiler.liquidacion_moto l JOIN vol_jornada j ON j.id = l.jornada_id
    UNION ALL
    SELECT l.jornada_id, 1, 'empresa', NULL, NULL, NULL, sum(l.ingreso_empresa), 'no_aplica', NULL, NULL
      FROM alquiler.liquidacion_moto l JOIN vol_jornada j ON j.id = l.jornada_id GROUP BY l.jornada_id`);
  await bd.query('COMMIT');
  const hechos = DIAS - hasta + 1;
  console.log(`  ${hechos} de ${DIAS} días (${Math.round((Date.now() - inicio) / 1000)} s)`);
}
await bd.query(`SET session_replication_role = origin`);
await bd.query('ANALYZE');

const total = await uno<{ servicios: string; jornadas: string; usuarios: string; motos: string }>(
  `SELECT (SELECT count(*) FROM alquiler.servicio) servicios, (SELECT count(*) FROM alquiler.jornada) jornadas,
          (SELECT count(*) FROM alquiler.usuario) usuarios, (SELECT count(*) FROM alquiler.moto) motos`,
);
console.log(
  `Volumen listo en ${Math.round((Date.now() - inicio) / 1000)} s: ${total.motos} motos, ${total.usuarios} usuarios, ` +
    `${total.jornadas} jornadas y ${total.servicios} servicios.`,
);
await bd.end();
