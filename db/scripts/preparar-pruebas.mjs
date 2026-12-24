// Prepara la base de un ambiente de PRUEBAS remoto (Neon) con datos ficticios. Nunca para producción.
// Uso: pnpm --filter @malibu/db preparar:pruebas
// Lee .env.produccion de la raíz, completa las claves que falten, migra, siembra y escribe:
//   .env.render                 variables para pegar en Render
//   .env.credenciales-pruebas   usuarios ficticios y sus contraseñas
// Los tres archivos están en .gitignore (.env.*). Repetirlo cambia las contraseñas de los usuarios.
import { spawnSync } from 'node:child_process';
import { createECDH, randomBytes } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const dirDb = fileURLToPath(new URL('..', import.meta.url));
const archivo = resolve(process.argv[2] ?? join(dirDb, '..', '.env.produccion'));

function abortar(mensaje) {
  console.error(mensaje);
  process.exit(1);
}

const texto = await readFile(archivo, 'utf8').catch(() => abortar(`No existe ${archivo}`));
const entorno = parseEnv(texto.replace(/^\uFEFF/, ''));

const obligatorias = [
  'DATABASE_URL_MIGRACIONES',
  'S3_ENDPOINT',
  'S3_BUCKET',
  'S3_ACCESO',
  'S3_SECRETO',
];
const faltan = obligatorias.filter((v) => !entorno[v]);
if (faltan.length > 0) abortar(`Faltan en ${archivo}: ${faltan.join(', ')}`);

let url;
try {
  url = new URL(entorno.DATABASE_URL_MIGRACIONES);
} catch {
  abortar('DATABASE_URL_MIGRACIONES no es una URL válida (cópiela sin «psql» ni comillas).');
}
// Las migraciones y los candados de sesión exigen la conexión directa, no la agrupada de Neon.
url.hostname = url.hostname.replace('-pooler.', '.');
// Formato de las credenciales S3 de R2: avisa sin detener la preparación de la base.
const avisosS3 = [];
if (/[<>]/.test(entorno.S3_ENDPOINT) || !URL.canParse(entorno.S3_ENDPOINT)) {
  avisosS3.push('S3_ENDPOINT no es una dirección válida');
}
if (/r2\.cloudflarestorage\.com/.test(entorno.S3_ENDPOINT)) {
  if (!/^[0-9a-f]{32}$/.test(entorno.S3_ACCESO)) avisosS3.push('S3_ACCESO no es un Access Key ID');
  if (!/^[0-9a-f]{64}$/.test(entorno.S3_SECRETO)) {
    avisosS3.push('S3_SECRETO no es un Secret Access Key');
  }
}
// dbmate no admite este parámetro que Neon agrega a la cadena.
url.searchParams.delete('channel_binding');

const clave = () => `Mb-${randomBytes(24).toString('base64url')}`;
const vapid = createECDH('prime256v1');
vapid.generateKeys();
const generadas = {
  CLAVE_APP_RUNTIME: clave(),
  CLAVE_APP_REPORTES: clave(),
  JWT_CLAVE: randomBytes(48).toString('base64url'),
  JWT_KID: 'pruebas-1',
  VAPID_PUBLICA: vapid.getPublicKey('base64url'),
  VAPID_PRIVADA: vapid.getPrivateKey('base64url'),
};
// El par VAPID se conserva o se genera completo.
if (entorno.VAPID_PUBLICA && entorno.VAPID_PRIVADA) {
  delete generadas.VAPID_PUBLICA;
  delete generadas.VAPID_PRIVADA;
}
const nuevas = Object.entries(generadas).filter(([nombre]) => !entorno[nombre]);
if (nuevas.length > 0) {
  await appendFile(archivo, `\n${nuevas.map(([n, v]) => `${n}=${v}`).join('\n')}\n`, 'utf8');
  Object.assign(entorno, Object.fromEntries(nuevas));
}

const carpeta = dirname(archivo);
const hijo = {
  ...process.env,
  ...entorno,
  DATABASE_URL_MIGRACIONES: url.href,
  ARCHIVO_CREDENCIALES: join(carpeta, '.env.credenciales-pruebas'),
};
delete hijo.NODE_ENV;

function ejecutar(paso, args) {
  console.log(`\n· ${paso}`);
  const r = spawnSync(process.execPath, args, { cwd: dirDb, env: hijo, stdio: 'inherit' });
  if (r.status !== 0) abortar(`Falló el paso: ${paso}`);
}

const requerir = createRequire(import.meta.url);
ejecutar('Migraciones', [
  join(dirname(requerir.resolve('dbmate/package.json')), 'dist', 'cli.js'),
  '--env',
  'DATABASE_URL_MIGRACIONES',
  '--migrations-dir',
  './migraciones',
  '--no-dump-schema',
  'up',
]);
ejecutar('Contraseñas de los roles', ['scripts/claves-roles.mjs']);
ejecutar('Catálogos', ['semillas/aplicar.mjs']);
ejecutar('Datos ficticios', [
  '--experimental-strip-types',
  '--no-warnings',
  'semillas/dev/sembrar-dev.ts',
  '--permitir-remoto',
]);

function conRol(rol, secreto) {
  const u = new URL(url);
  u.username = rol;
  u.password = secreto;
  u.searchParams.set('sslmode', 'verify-full');
  return u.href;
}

const render = {
  DATABASE_URL: conRol('app_runtime', entorno.CLAVE_APP_RUNTIME),
  DATABASE_URL_REPORTES: conRol('app_reportes', entorno.CLAVE_APP_REPORTES),
  JWT_CLAVE: entorno.JWT_CLAVE,
  JWT_KID: entorno.JWT_KID,
  S3_ENDPOINT: entorno.S3_ENDPOINT,
  S3_BUCKET: entorno.S3_BUCKET,
  S3_ACCESO: entorno.S3_ACCESO,
  S3_SECRETO: entorno.S3_SECRETO,
  VAPID_PUBLICA: entorno.VAPID_PUBLICA,
  VAPID_PRIVADA: entorno.VAPID_PRIVADA,
};
await writeFile(
  join(carpeta, '.env.render'),
  `${Object.entries(render)
    .map(([n, v]) => `${n}=${v}`)
    .join('\n')}\n`,
  { encoding: 'utf8', mode: 0o600 },
);
console.log(`\nListo. Variables para Render en ${join(carpeta, '.env.render')}`);
if (avisosS3.length > 0)
  console.warn(`\nATENCIÓN, corrija antes de desplegar: ${avisosS3.join('; ')}.`);
