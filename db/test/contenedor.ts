import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';

const DIR_MIGRACIONES = fileURLToPath(new URL('../migraciones/', import.meta.url));

export interface BaseDePrueba {
  contenedor: StartedPostgreSqlContainer;
  /** URL del propietario del esquema (el que aplica las migraciones). */
  url: string;
  /** Abre un cliente conectado con la URL dada (por defecto, la del propietario). */
  conectar: (url?: string) => Promise<pg.Client>;
  detener: () => Promise<void>;
}

/** Devuelve la sección `-- migrate:up` de un archivo de dbmate (sin la de `-- migrate:down`). */
export function seccionUp(sql: string): string {
  const inicio = sql.indexOf('-- migrate:up');
  const fin = sql.indexOf('-- migrate:down');
  const desde = inicio === -1 ? 0 : inicio + '-- migrate:up'.length;
  return sql.slice(desde, fin === -1 ? undefined : fin);
}

/** Aplica en orden todas las migraciones de db/migraciones sobre la conexión dada. */
export async function aplicarMigraciones(cliente: pg.Client): Promise<string[]> {
  const archivos = (await readdir(DIR_MIGRACIONES)).filter((a) => a.endsWith('.sql')).sort();
  for (const archivo of archivos) {
    const sql = await readFile(join(DIR_MIGRACIONES, archivo), 'utf8');
    try {
      await cliente.query(seccionUp(sql));
    } catch (error) {
      throw new Error(`Falló la migración ${archivo}: ${(error as Error).message}`, {
        cause: error,
      });
    }
  }
  return archivos;
}

/** Levanta PostgreSQL 16 en un contenedor efímero y aplica todas las migraciones. */
export async function levantarBase(): Promise<BaseDePrueba> {
  const contenedor = await new PostgreSqlContainer('postgres:16')
    .withDatabase('malibu')
    .withUsername('malibu')
    .withPassword('malibu')
    .start();
  const url = contenedor.getConnectionUri();

  const conectar = async (destino: string = url): Promise<pg.Client> => {
    const cliente = new pg.Client({ connectionString: destino });
    await cliente.connect();
    return cliente;
  };

  const propietario = await conectar();
  try {
    await aplicarMigraciones(propietario);
  } finally {
    await propietario.end();
  }

  return { contenedor, url, conectar, detener: async () => void (await contenedor.stop()) };
}
