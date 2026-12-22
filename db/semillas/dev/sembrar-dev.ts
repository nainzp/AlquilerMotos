// T021 · Datos ficticios de desarrollo: dueños, flota, personal y un usuario por rol.
// SOLO DESARROLLO: nunca se ejecuta en producción. Las contraseñas se generan al azar en cada
// ejecución y se escriben en db/semillas/dev/credenciales.local.txt (ignorado por git, principio VI).
// Uso: pnpm --filter @malibu/db semillas:dev (después de pnpm db:migrar y pnpm db:semillas).
import { randomInt } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import pg from 'pg';

// Las e2e (e2e/correr.mjs) siembran su propia base y piden otro archivo.
const ARCHIVO_CREDENCIALES =
  process.env.ARCHIVO_CREDENCIALES ??
  fileURLToPath(new URL('./credenciales.local.txt', import.meta.url));

// Argon2id con los parámetros de T046 (RNF-13): m = 19 MiB, t = 2, p = 1.
const OPCIONES_ARGON2 = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
} as const;

type Rol =
  'administrador' | 'secretaria' | 'jefe_playa' | 'planillero' | 'motorista' | 'vendedor' | 'dueno';

interface UsuarioDev {
  usuario: string;
  nombre: string;
  rol: Rol;
}

const DUENOS = [
  { nombre: 'Dueño Ficticio Uno', documento: '90000001', usuario: 'dueno.uno' },
  { nombre: 'Dueña Ficticia Dos', documento: '90000002', usuario: null },
  { nombre: 'Dueño Ficticio Tres', documento: '90000003', usuario: null },
] as const;

// Nombres y códigos de la flota de la planilla. Capacidades ficticias salvo DEREK (18,5 galones).
const MOTOS = [
  { nombre: 'ESCORPION II', codigo: 'ESC2', dueno: 0, tanque: '16.00' },
  { nombre: 'MELISSA I', codigo: 'MEL1', dueno: 0, tanque: '16.00' },
  { nombre: 'MISS NATALY II', codigo: 'MNA2', dueno: 1, tanque: '16.00' },
  { nombre: 'DEREK', codigo: 'DER', dueno: 2, tanque: '18.50' },
  { nombre: 'CELI', codigo: 'CEL', dueno: 2, tanque: '16.00' },
] as const;

const EMPLEADOS = [
  {
    nombre: 'Motorista Ficticio Uno',
    documento: '80000001',
    cargo: 'motorista',
    usuario: 'motorista.uno',
  },
  {
    nombre: 'Motorista Ficticio Dos',
    documento: '80000002',
    cargo: 'motorista',
    usuario: 'motorista.dos',
  },
  {
    nombre: 'Planillera Ficticia',
    documento: '80000003',
    cargo: 'planillero',
    usuario: 'planillera',
  },
  {
    nombre: 'Jefe de Playa Ficticio',
    documento: '80000004',
    cargo: 'jefe_playa',
    usuario: 'jefe.playa',
  },
  { nombre: 'Vendedor Ficticio', documento: '80000005', cargo: 'vendedor', usuario: 'vendedor' },
] as const;

const USUARIOS: UsuarioDev[] = [
  { usuario: 'admin', nombre: 'Administrador de Prueba', rol: 'administrador' },
  { usuario: 'secretaria', nombre: 'Secretaria de Prueba', rol: 'secretaria' },
  { usuario: 'jefe.playa', nombre: 'Jefe de Playa Ficticio', rol: 'jefe_playa' },
  { usuario: 'planillera', nombre: 'Planillera Ficticia', rol: 'planillero' },
  { usuario: 'motorista.uno', nombre: 'Motorista Ficticio Uno', rol: 'motorista' },
  { usuario: 'motorista.dos', nombre: 'Motorista Ficticio Dos', rol: 'motorista' },
  { usuario: 'vendedor', nombre: 'Vendedor Ficticio', rol: 'vendedor' },
  { usuario: 'dueno.uno', nombre: 'Dueño Ficticio Uno', rol: 'dueno' },
];

/** Contraseña aleatoria de 16 caracteres sin símbolos ambiguos (cumple el mínimo de 10 de T046). */
function claveAleatoria(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from({ length: 16 }, () => alfabeto[randomInt(alfabeto.length)]).join('');
}

const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);

function exigirEntornoDesarrollo(url: string): void {
  if (process.env.NODE_ENV === 'production') {
    console.error('ABORTADO: sembrar-dev.ts no puede ejecutarse con NODE_ENV=production.');
    process.exit(1);
  }
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    console.error('ABORTADO: DATABASE_URL_MIGRACIONES no es una URL válida.');
    process.exit(1);
  }
  if (!HOSTS_LOCALES.has(host) && !process.argv.includes('--permitir-remoto')) {
    console.error(
      `ABORTADO: sembrar-dev.ts solo corre sobre hosts locales (detectado "${host}"). Use --permitir-remoto únicamente en ambientes desechables.`,
    );
    process.exit(1);
  }
}

const url = process.env.DATABASE_URL_MIGRACIONES;
if (!url) {
  console.error('Falta DATABASE_URL_MIGRACIONES en el .env de la raíz.');
  process.exit(1);
}
exigirEntornoDesarrollo(url);

const cliente = new pg.Client({ connectionString: url });
await cliente.connect();
const credenciales: string[] = [];
try {
  await cliente.query('BEGIN');
  await cliente.query("SELECT set_config('app.motivo', 'Semillas de desarrollo (T021)', true)");

  // Usuarios: si ya existen, solo se les genera una contraseña nueva.
  const idUsuario = new Map<string, string>();
  for (const u of USUARIOS) {
    const clave = claveAleatoria();
    const hash = await argon2.hash(clave, OPCIONES_ARGON2);
    const { rows } = await cliente.query<{ id: string }>(
      `INSERT INTO alquiler.usuario (usuario, nombre_completo, rol, password_hash, debe_cambiar_clave)
       VALUES ($1, $2, $3, $4, false)
       ON CONFLICT (usuario) DO UPDATE SET password_hash = EXCLUDED.password_hash,
         intentos_fallidos = 0, bloqueado_hasta = NULL
       RETURNING id`,
      [u.usuario, u.nombre, u.rol, hash],
    );
    idUsuario.set(u.usuario, rows[0]!.id);
    credenciales.push(`${u.rol.padEnd(14)} ${u.usuario.padEnd(15)} ${clave}`);
  }

  // Dueños, motos y empleados: solo se crean la primera vez.
  const idDueno: string[] = [];
  for (const d of DUENOS) {
    const { rows } = await cliente.query<{ id: string }>(
      `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento, usuario_id)
       VALUES ($1, 'CC', $2, $3)
       ON CONFLICT ON CONSTRAINT uq_dueno_documento DO UPDATE SET nombre_completo = EXCLUDED.nombre_completo
       RETURNING id`,
      [d.nombre, d.documento, d.usuario ? idUsuario.get(d.usuario) : null],
    );
    idDueno.push(rows[0]!.id);
  }
  for (const m of MOTOS) {
    await cliente.query(
      `INSERT INTO alquiler.moto (nombre, codigo, dueno_id, capacidad_tanque_gal)
       VALUES ($1, $2, $3, $4) ON CONFLICT (codigo) DO NOTHING`,
      [m.nombre, m.codigo, idDueno[m.dueno], m.tanque],
    );
  }
  for (const e of EMPLEADOS) {
    await cliente.query(
      `INSERT INTO alquiler.empleado (nombre_completo, tipo_documento, numero_documento, cargo, usuario_id)
       VALUES ($1, 'CC', $2, $3, $4) ON CONFLICT ON CONSTRAINT uq_empleado_documento DO NOTHING`,
      [e.nombre, e.documento, e.cargo, idUsuario.get(e.usuario)],
    );
  }
  await cliente.query('COMMIT');
} catch (error) {
  await cliente.query('ROLLBACK');
  throw error;
} finally {
  await cliente.end();
}

await writeFile(
  ARCHIVO_CREDENCIALES,
  [
    '# Credenciales de desarrollo generadas por sembrar-dev.ts. NO versionar, NO usar en producción.',
    `# Generadas: ${new Date().toISOString()}. Cada ejecución las reemplaza.`,
    '# rol           usuario         contraseña',
    ...credenciales,
    '',
  ].join('\n'),
  { encoding: 'utf8', mode: 0o600 },
);
console.log(`Semillas de desarrollo aplicadas. Credenciales en ${ARCHIVO_CREDENCIALES}`);
