// T041 · Conexión a PostgreSQL con Kysely. NUMERIC llega como texto (comportamiento de pg que se
// conserva, R-05). La API se conecta con el rol app_runtime (R-10).
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './tipos.js';

export const BD = Symbol('BD');
export type BaseDatos = Kysely<DB>;

export function crearBaseDatos(url: string): BaseDatos {
  const pool = new pg.Pool({
    connectionString: url,
    // Las tablas de negocio están en el esquema alquiler; la auditoría se nombra con su esquema.
    options: '-c search_path=alquiler,public -c timezone=UTC',
    max: 10,
  });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
