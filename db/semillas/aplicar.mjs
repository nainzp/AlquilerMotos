// Aplica en orden los archivos .sql de db/semillas (no los de semillas/dev) en una transacción.
// Uso: pnpm db:semillas (lee DATABASE_URL_MIGRACIONES del .env de la raíz).
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const dir = fileURLToPath(new URL('.', import.meta.url));
const url = process.env.DATABASE_URL_MIGRACIONES;
if (!url) {
  console.error('Falta DATABASE_URL_MIGRACIONES en el .env de la raíz.');
  process.exit(1);
}

const archivos = (await readdir(dir)).filter((a) => a.endsWith('.sql')).sort();
if (archivos.length === 0) {
  console.log('No hay semillas que aplicar.');
  process.exit(0);
}

const cliente = new pg.Client({ connectionString: url });
await cliente.connect();
try {
  await cliente.query('BEGIN');
  for (const archivo of archivos) {
    await cliente.query(await readFile(join(dir, archivo), 'utf8'));
    console.log(`Semilla aplicada: ${archivo}`);
  }
  await cliente.query('COMMIT');
} catch (error) {
  await cliente.query('ROLLBACK');
  console.error(error);
  process.exitCode = 1;
} finally {
  await cliente.end();
}
