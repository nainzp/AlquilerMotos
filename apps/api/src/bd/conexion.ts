// T041 · Conexión a PostgreSQL con Kysely. NUMERIC llega como texto (comportamiento de pg que se
// conserva, R-05). La API se conecta con el rol app_runtime (R-10) y, opcionalmente, usa app_reportes
// para lecturas analíticas pesadas.
import { Logger } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './tipos.js';

export const BD = Symbol('BD');
export const BD_REPORTES = Symbol('BD_REPORTES');
export type BaseDatos = Kysely<DB>;

export interface OpcionesPool {
  max?: number;
  statementTimeoutMs?: number;
  etiqueta?: string;
}

export function crearBaseDatos(url: string, opciones: OpcionesPool = {}): BaseDatos {
  const log = new Logger(opciones.etiqueta ?? 'BaseDatos');
  const statementTimeout = opciones.statementTimeoutMs ?? 15_000;
  const pool = new pg.Pool({
    connectionString: url,
    // Las tablas de negocio están en el esquema alquiler; la auditoría se nombra con su esquema.
    options: [
      '-c search_path=alquiler,public',
      '-c timezone=UTC',
      `-c statement_timeout=${statementTimeout}`,
      '-c lock_timeout=5000',
      '-c idle_in_transaction_session_timeout=30000',
    ].join(' '),
    max: opciones.max ?? 15,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  pool.on('error', (error) => {
    log.error({ err: error }, 'Error en conexión inactiva del pool de PostgreSQL');
  });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
