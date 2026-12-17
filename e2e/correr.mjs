// Corre las e2e de los flujos A, B y C en un entorno desechable: PostgreSQL y SeaweedFS propios
// (infra/docker-compose.e2e.yml), API en el puerto 3101 y web en el 5174. No usa ni cambia la base
// de desarrollo. Las claves se generan al azar, no se imprimen y se borran al terminar.
//
// Uso: pnpm e2e:local            corre las once en orden (comparten la jornada de hoy)
//      pnpm e2e:local reloj       corre solo las que se nombren
//      pnpm e2e:local --conservar deja el entorno en marcha hasta pulsar Ctrl+C, para revisar
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const TMP = fileURLToPath(new URL('./.tmp', import.meta.url));
const CREDENCIALES = `${TMP}/credenciales.txt`;
const WEB = 'http://localhost:5174';
const API = 'http://localhost:3101/api/v1';
// Las cuatro últimas cierran y reabren la jornada, o la necesitan cerrada: van al final.
const PRUEBAS = [
  'flujo-a',
  'tablero',
  'alertas',
  'bloqueo',
  'sin-conexion',
  'reloj',
  'sincronizacion-volumen',
  'descuadre',
  'flujo-b',
  'flujo-c',
  'reportes',
];
/** Nombres sueltos en la orden: corre solo esas, en el mismo orden. */
const pedidas = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const conservar = process.argv.includes('--conservar');

const clave = () => randomBytes(24).toString('hex');
const claves = { bd: clave(), runtime: clave(), reportes: clave(), s3: clave(), jwt: clave() };
const url = (rol, c) => `postgres://${rol}:${c}@localhost:5434/malibu_e2e?sslmode=disable`;

/** Todo se fija aquí: el .env de la raíz no pisa las variables que ya están en el entorno. */
const entorno = {
  ...process.env,
  NODE_ENV: 'development',
  E2E_CLAVE_BD: claves.bd,
  E2E_CLAVE_S3: claves.s3,
  DATABASE_URL: url('app_runtime', claves.runtime),
  DATABASE_URL_REPORTES: url('app_reportes', claves.reportes),
  DATABASE_URL_MIGRACIONES: url('malibu', claves.bd),
  CLAVE_APP_RUNTIME: claves.runtime,
  CLAVE_APP_REPORTES: claves.reportes,
  JWT_CLAVE: claves.jwt,
  JWT_KID: 'e2e-1',
  S3_ENDPOINT: 'http://localhost:9001',
  S3_BUCKET: 'malibu-e2e',
  S3_ACCESO: 'malibu-e2e',
  S3_SECRETO: claves.s3,
  ORIGEN_APP: WEB,
  PUERTO_API: '3101',
  LOG_NIVEL: 'warn',
  // Las pruebas abren muchas sesiones seguidas desde el mismo equipo.
  LIMITE_INGRESO_MIN: '500',
  LIMITE_API_MIN: '5000',
  ARCHIVO_CREDENCIALES: CREDENCIALES,
  // La prueba de volumen llena la cola de la aplicación compilada.
  VITE_PRUEBAS_E2E: '1',
};

function correr(orden, args, opciones = {}) {
  const r = spawnSync(orden, args, { cwd: RAIZ, env: entorno, stdio: 'inherit', ...opciones });
  if (r.error) throw r.error;
  return r.status ?? 1;
}
function exigir(paso, estado) {
  if (estado !== 0) throw new Error(`Falló: ${paso}`);
}
const pnpm = (orden) => correr(`pnpm ${orden}`, [], { shell: true });
const compose = (...args) =>
  correr('docker', ['compose', '-f', 'infra/docker-compose.e2e.yml', ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });

function puertoLibre(puerto) {
  return new Promise((resolver) => {
    const s = createServer();
    s.once('error', () => resolver(false));
    s.listen(puerto, () => s.close(() => resolver(true)));
  });
}

async function esperar(nombre, direccion) {
  for (let i = 0; i < 120; i++) {
    const ok = await fetch(direccion).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${nombre} no respondió en 60 s (vea e2e/.tmp/${nombre}.log)`);
}

const procesos = [];
function arrancar(nombre, args, cwd) {
  const registro = openSync(`${TMP}/${nombre}.log`, 'w');
  const p = spawn(process.execPath, args, {
    cwd,
    env: entorno,
    stdio: ['ignore', registro, registro],
  });
  procesos.push(p);
}

function limpiar() {
  for (const p of procesos.splice(0)) p.kill();
  compose('down', '-v');
  rmSync(CREDENCIALES, { force: true });
}

function leerCredenciales() {
  const filas = readFileSync(CREDENCIALES, 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.trim().split(/\s+/));
  return Object.fromEntries(filas.map(([, usuario, c]) => [usuario, c]));
}

async function pedir(token, metodo, ruta, cuerpo) {
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${ruta} → ${r.status} ${texto}`);
  return texto ? JSON.parse(texto) : null;
}

/** Abre la jornada de hoy con toda la flota y registra un tanqueo aprobado de 6 galones en CELI. */
async function prepararJornada(c) {
  const sesion = async (usuario) =>
    (await pedir(null, 'POST', '/auth/ingresar', { usuario, contrasena: c[usuario] })).token_acceso;
  const admin = await sesion('admin');
  const jefe = await sesion('jefe.playa');
  const motos = (await pedir(admin, 'GET', '/motos?tamano=50')).datos;
  const empleados = (await pedir(admin, 'GET', '/empleados?tamano=50')).datos;
  // CELI queda con motorista.uno, que firma su día en flujo-b.
  motos.sort((a, b) => Number(b.codigo === 'CEL') - Number(a.codigo === 'CEL'));
  const motoristas = empleados
    .filter((e) => e.cargo === 'motorista')
    .sort((a, b) => b.nombre_completo.localeCompare(a.nombre_completo));
  await pedir(jefe, 'POST', '/jornadas', {
    motos: motos.map((m, i) => ({
      moto_id: m.id,
      gasolina_inicial_pct: 100,
      motorista_id: motoristas[i % motoristas.length].id,
    })),
    planillero_id: empleados.find((e) => e.cargo === 'planillero').id,
  });
  const celi = motos.find((m) => m.codigo === 'CEL');
  const t = await pedir(await sesion('planillera'), 'POST', '/tanqueos', {
    id: randomUUID(),
    moto_id: celi.id,
    galones: '6',
  });
  await pedir(jefe, 'POST', `/tanqueos/${t.id}/aprobar`);
}

async function principal() {
  for (const p of [3101, 5174, 5434, 9001]) {
    if (!(await puertoLibre(p))) throw new Error(`El puerto ${p} está ocupado: ciérrelo y repita`);
  }
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });

  console.log('Levantando la base y el almacenamiento de pruebas...');
  exigir('docker compose up', compose('up', '-d', '--wait'));
  exigir(
    'migraciones',
    pnpm(
      '--filter @malibu/db exec dbmate --env DATABASE_URL_MIGRACIONES --migrations-dir ./migraciones --no-dump-schema up',
    ),
  );
  exigir('claves de los roles', correr(process.execPath, ['db/scripts/claves-roles.mjs']));
  exigir('semillas', correr(process.execPath, ['db/semillas/aplicar.mjs']));
  exigir(
    'semillas ficticias',
    correr(process.execPath, [
      '--experimental-strip-types',
      '--no-warnings',
      'db/semillas/dev/sembrar-dev.ts',
    ]),
  );

  console.log('Compilando y arrancando la API y la web...');
  exigir('paquetes', pnpm('build:paquetes'));
  exigir('API', pnpm('--filter @malibu/api build'));
  arrancar('api', ['dist/main.js'], `${RAIZ}/apps/api`);
  // La web va compilada, como en producción, y en su propia carpeta: un segundo servidor de desarrollo de
  // Vite no arranca si ya hay uno abierto en el equipo.
  exigir('web', pnpm(`--filter @malibu/web exec vite build --outDir "${TMP}/web" --emptyOutDir`));
  arrancar(
    'web',
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--outDir',
      `${TMP}/web`,
      '--port',
      '5174',
      '--strictPort',
    ],
    `${RAIZ}/apps/web`,
  );
  await esperar('api', `${API}/salud`);
  await esperar('web', WEB);

  const c = leerCredenciales();
  await prepararJornada(c);
  Object.assign(entorno, {
    E2E_BASE_URL: WEB,
    E2E_CIERRE: '1',
    ...Object.fromEntries(
      Object.entries({
        JP: 'jefe.playa',
        PLA: 'planillera',
        SEC: 'secretaria',
        ADM: 'admin',
        MOT: 'motorista.uno',
        DUE: 'dueno.uno',
      }).flatMap(([rol, usuario]) => [
        [`E2E_${rol}_USUARIO`, usuario],
        [`E2E_${rol}_CLAVE`, c[usuario]],
      ]),
    ),
  });

  const resultados = [];
  for (const prueba of PRUEBAS.filter((p) => pedidas.length === 0 || pedidas.includes(p))) {
    console.log(`\n=== ${prueba} ===`);
    const estado = pnpm(
      `--filter @malibu/e2e exec playwright test ${prueba}.spec.ts --project=chromium-escritorio --workers=1 --reporter=list --output=.tmp/resultados/${prueba}`,
    );
    resultados.push([prueba, estado === 0]);
  }
  console.log('\nResumen');
  for (const [prueba, ok] of resultados) console.log(`  ${ok ? 'pasa ' : 'FALLA'}  ${prueba}`);
  if (conservar) {
    console.log(`\nEntorno en marcha en ${WEB} (credenciales en e2e/.tmp). Ctrl+C para borrarlo.`);
    await new Promise(() => setInterval(() => {}, 60_000));
  }
  return resultados.every(([, ok]) => ok);
}

process.on('SIGINT', () => {
  limpiar();
  process.exit(130);
});

let bien = false;
try {
  bien = await principal();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  limpiar();
}
process.exit(bien ? 0 : 1);
