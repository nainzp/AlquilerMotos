// Corre las e2e de los flujos A, B y C en un entorno desechable: PostgreSQL y SeaweedFS propios
// (infra/docker-compose.e2e.yml), API en el puerto 3101 y web en el 5174. No usa ni cambia la base
// de desarrollo. Las claves se generan al azar, no se imprimen y se borran al terminar.
//
// Uso: pnpm e2e:local            corre todas en orden (comparten la jornada de hoy)
//      pnpm e2e:local reloj       corre solo las que se nombren
//      pnpm e2e:local --conservar deja el entorno en marcha hasta pulsar Ctrl+C, para revisar
//      pnpm carga:local           en lugar de las e2e, corre la carga de k6 (carga/escenarios.js) en Docker
//      pnpm carga:local --volumen antes siembra 30 motos, 60 usuarios y 5 años de historia (RNF-07)
//      pnpm lighthouse:local      en lugar de las e2e, mide M-02 con Lighthouse CI (lighthouserc.json) en Docker
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  'contrato',
  'tablero',
  'alertas',
  'bloqueo',
  'accesibilidad',
  'sin-conexion',
  'rotacion',
  'fila',
  'ajustes',
  'devolucion',
  'planilla',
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
const carga = process.argv.includes('--carga');
const volumen = process.argv.includes('--volumen');
const lighthouse = process.argv.includes('--lighthouse');
const proyectoArg = process.argv.find((a) => a.startsWith('--proyecto='));
const proyecto = proyectoArg ? proyectoArg.slice('--proyecto='.length) : 'chromium-escritorio';
// Claves para los contenedores de k6 y Lighthouse: se borra al terminar.
const ENTORNO_CLAVES = `${TMP}/claves.env`;
// T173: Chromium en Linux, como en un servidor o un CI (en Windows, la protección web del antivirus
// descomprime el tráfico HTTP del navegador y Lighthouse mediría los archivos sin comprimir).
const IMAGEN_LIGHTHOUSE = 'mcr.microsoft.com/playwright:v1.65.2-noble';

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
  rmSync(ENTORNO_CLAVES, { force: true });
}

/** T172: k6 en Docker contra la API del entorno; las claves van en un archivo que se borra al final. */
function correrCarga(c, nombre) {
  // CARGA_DURACION=0 prepara el entorno (y el volumen) sin correr k6, para medir a mano con --conservar.
  if (process.env.CARGA_DURACION === '0') return 0;
  const usuarios = {
    JP: 'jefe.playa',
    PLA: 'planillera',
    SEC: 'secretaria',
    ADM: 'admin',
    MOT: 'motorista.uno',
  };
  writeFileSync(
    ENTORNO_CLAVES,
    Object.entries(usuarios)
      .flatMap(([rol, u]) => [`CARGA_${rol}_USUARIO=${u}`, `CARGA_${rol}_CLAVE=${c[u]}`])
      .join('\n') + '\n',
  );
  return correr('docker', [
    'run',
    '--rm',
    '--env-file',
    ENTORNO_CLAVES,
    '-e',
    'CARGA_API=http://host.docker.internal:3101',
    '-e',
    `CARGA_DURACION=${process.env.CARGA_DURACION ?? '5m'}`,
    '-v',
    `${RAIZ}carga:/carga:ro`,
    '-v',
    `${TMP}:/salida`,
    'grafana/k6:0.57.0',
    'run',
    '--summary-export',
    `/salida/carga-${nombre}.json`,
    '/carga/escenarios.js',
  ]);
}

/**
 * T173: Lighthouse CI en Docker con lighthouserc.json. La web compilada se sirve en el mismo contenedor
 * (e2e/lighthouse/servidor.mjs, con gzip y en el mismo puerto 5174), y la API se alcanza por
 * host.docker.internal. Los informes quedan en e2e/.tmp/lighthouse.
 */
function correrLighthouse(c) {
  const base = JSON.parse(readFileSync(`${RAIZ}lighthouserc.json`, 'utf8'));
  const rc = {
    ci: {
      ...base.ci,
      // lhci busca el guion respecto de la carpeta de trabajo (/salida).
      collect: { ...base.ci.collect, puppeteerScript: 'guion/ingresar.cjs' },
      upload: { target: 'filesystem', outputDir: '/salida/lighthouse' },
    },
  };
  writeFileSync(`${TMP}/lighthouserc.docker.json`, JSON.stringify(rc, null, 2));
  writeFileSync(ENTORNO_CLAVES, `LHCI_USUARIO=jefe.playa\nLHCI_CLAVE=${c['jefe.playa']}\n`);
  const version = JSON.parse(
    readFileSync(`${RAIZ}node_modules/@lhci/cli/package.json`, 'utf8'),
  ).version;
  const guion = [
    'set -e',
    'node /salida/guion/servidor.mjs /salida/web 5174 host.docker.internal 3101 &',
    `npm install --prefix /opt/lhci --no-audit --no-fund --loglevel=error @lhci/cli@${version} puppeteer-core@26`,
    "export CHROME_PATH=$(find /ms-playwright -type f -name chrome -path '*chrome-linux*' | head -1)",
    'cd /salida',
    '/opt/lhci/node_modules/.bin/lhci autorun --config=/salida/lighthouserc.docker.json',
  ].join('\n');
  return correr('docker', [
    'run',
    '--rm',
    '--shm-size=1g',
    '--env-file',
    ENTORNO_CLAVES,
    '-v',
    'malibu-lhci-npm:/root/.npm',
    '-v',
    `${TMP}:/salida`,
    '-v',
    `${RAIZ}e2e/lighthouse:/salida/guion:ro`,
    IMAGEN_LIGHTHOUSE,
    'bash',
    '-c',
    guion,
  ]);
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

/** Sube la foto de un horómetro por el camino de la aplicación y devuelve su id. */
async function subirFoto(token, numero) {
  // Un JPEG mínimo; el número la hace distinta de las demás.
  const foto = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, numero]);
  const s = await pedir(token, 'POST', '/archivos/solicitud', {
    tipo: 'foto_horometro',
    mime: 'image/jpeg',
    tamano_bytes: foto.length,
    sha256: createHash('sha256').update(foto).digest('hex'),
  });
  const subida = await fetch(s.url_put, { method: 'PUT', headers: s.cabeceras, body: foto });
  if (!subida.ok) throw new Error(`No se pudo subir la foto del horómetro: ${subida.status}`);
  return (await pedir(token, 'POST', `/archivos/${s.archivo_id}/confirmar`)).id;
}

/** Abre la jornada de hoy con toda la flota y registra un tanqueo aprobado de 6 galones en CELI. */
async function prepararJornada(c) {
  const sesion = async (usuario) =>
    (await pedir(null, 'POST', '/auth/ingresar', { usuario, contrasena: c[usuario] })).token_acceso;
  const admin = await sesion('admin');
  const jefe = await sesion('jefe.playa');
  const motos = (await pedir(admin, 'GET', '/motos?tamano=50')).datos;
  const empleados = (await pedir(admin, 'GET', '/empleados?tamano=50')).datos;
  await pedir(jefe, 'POST', '/jornadas', {
    motos: await Promise.all(
      motos.map(async (m, i) => ({
        moto_id: m.id,
        gasolina_inicial_pct: 100,
        horometro: `${100 + i}.5`,
        horometro_foto_id: await subirFoto(jefe, i),
      })),
    ),
    motoristas: empleados.filter((e) => e.cargo === 'motorista').map((e) => e.id),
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
  if (carga) {
    if (volumen) {
      console.log('\nSembrando 30 motos, 60 usuarios y 5 años de historia...');
      exigir(
        'semillas de volumen',
        pnpm(
          '--filter @malibu/carga exec node --experimental-strip-types --no-warnings semillas-volumen.ts',
        ),
      );
    }
    const nombre = volumen ? 'volumen' : 'base';
    console.log(`\n=== carga (${nombre}) ===`);
    resultados.push([`carga ${nombre}`, correrCarga(c, nombre) === 0]);
  }
  if (lighthouse) {
    console.log('\n=== lighthouse (M-02) ===');
    resultados.push(['lighthouse M-02', correrLighthouse(c) === 0]);
  }
  for (const prueba of carga || lighthouse
    ? []
    : PRUEBAS.filter((p) => pedidas.length === 0 || pedidas.includes(p))) {
    console.log(`\n=== ${prueba} ===`);
    const estado = pnpm(
      `--filter @malibu/e2e exec playwright test ${prueba}.spec.ts --project=${proyecto} --workers=1 --reporter=list --output=.tmp/resultados/${prueba}`,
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

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, () => {
    limpiar();
    process.exit(senal === 'SIGINT' ? 130 : 143);
  });
}

let bien = false;
try {
  bien = await principal();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  limpiar();
}
process.exit(bien ? 0 : 1);
