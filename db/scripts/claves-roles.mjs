// Fija las contraseñas de los roles app_runtime y app_reportes (T019) desde el .env de la raíz.
// Las contraseñas nunca van en las migraciones (principio VI). Se ejecuta después de dbmate en pnpm db:migrar.
import pg from 'pg';

const url = process.env.DATABASE_URL_MIGRACIONES;
const claves = {
  app_runtime: process.env.CLAVE_APP_RUNTIME,
  app_reportes: process.env.CLAVE_APP_REPORTES,
};
if (!url) {
  console.error('Falta DATABASE_URL_MIGRACIONES en el .env de la raíz.');
  process.exit(1);
}

const cliente = new pg.Client({ connectionString: url });
await cliente.connect();
try {
  for (const [rol, clave] of Object.entries(claves)) {
    if (!clave) {
      console.warn(`Sin clave para ${rol}: no se cambia (defina CLAVE_${rol.toUpperCase()}).`);
      continue;
    }
    // ALTER ROLE no admite parámetros: se escapa la clave como literal de PostgreSQL.
    await cliente.query(`ALTER ROLE ${rol} PASSWORD ${cliente.escapeLiteral(clave)}`);
    console.log(`Contraseña fijada para ${rol}.`);
  }
} finally {
  await cliente.end();
}
