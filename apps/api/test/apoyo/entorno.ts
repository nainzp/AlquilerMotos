// Entorno de las pruebas de integración de la API: PostgreSQL 16 efímero con todas las migraciones y
// la API conectada como app_runtime (R-10), igual que en producción.
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type pg from 'pg';
import request from 'supertest';
import type { Rol } from '@malibu/contratos';
import { levantarBase, type BaseDePrueba } from '../../../../db/test/contenedor.js';
import { crearAplicacion } from '../../src/aplicacion.js';
import type { OpcionesInfra } from '../../src/infra/infra.module.js';
import { type Configuracion, leerConfiguracion } from '../../src/config.js';
import { ContrasenasService } from '../../src/modulos/auth/contrasenas.service.js';
import { AlmacenFalso } from './almacen-falso.js';
import { GeneradorPdfFalso } from './pdf-falso.js';

const CLAVE_RUNTIME = 'runtime-de-prueba';
export const CLAVE_PRUEBA = 'Clave-de-prueba-2026';

export interface Entorno {
  base: BaseDePrueba;
  /** Cliente del propietario, para preparar datos y revisar la auditoría. */
  db: pg.Client;
  urlRuntime: string;
  config: Configuracion;
  app: INestApplication;
  /** Almacenamiento de objetos en memoria que usa la aplicación (en lugar de S3). */
  almacen: AlmacenFalso;
  /** Generador de PDF en memoria (no abre un navegador). */
  pdf: GeneradorPdfFalso;
  http: () => ReturnType<typeof request>;
  /**
   * Crea otra aplicación sobre la misma base con otra configuración (se cierra en `cerrar`). Usa
   * el almacenamiento en memoria salvo que se pasen otras opciones (`{}` = S3 según la configuración).
   */
  otraApp: (
    cambios: Partial<Record<keyof Configuracion, string>>,
    opciones?: OpcionesInfra,
  ) => Promise<INestApplication>;
  cerrar: () => Promise<void>;
}

/** Token del recolector de métricas en las pruebas (T174). */
export const TOKEN_METRICAS = 'token-de-metricas-para-pruebas';

function configuracion(urlRuntime: string, cambios: Record<string, string> = {}): Configuracion {
  return leerConfiguracion({
    DATABASE_URL: urlRuntime,
    JWT_CLAVE: randomBytes(32).toString('hex'),
    JWT_KID: 'prueba-1',
    LOG_NIVEL: process.env.LOG_PRUEBA ?? 'silent',
    LIMITE_INGRESO_MIN: '1000',
    LIMITE_API_MIN: '10000',
    TRABAJOS_DESACTIVADOS: 'true',
    METRICAS_TOKEN: TOKEN_METRICAS,
    NODE_ENV: 'test',
    ...cambios,
  });
}

export async function levantarEntorno(): Promise<Entorno> {
  const base = await levantarBase();
  const db = await base.conectar();
  await db.query(`ALTER ROLE app_runtime PASSWORD '${CLAVE_RUNTIME}'`);
  const url = new URL(base.url);
  url.username = 'app_runtime';
  url.password = CLAVE_RUNTIME;
  const urlRuntime = url.toString();

  const config = configuracion(urlRuntime);
  const almacen = new AlmacenFalso();
  const pdf = new GeneradorPdfFalso();
  const app = await crearAplicacion(config, { almacen, pdf });
  await app.init();
  const extras: INestApplication[] = [];

  return {
    base,
    db,
    urlRuntime,
    config,
    app,
    almacen,
    pdf,
    http: () => request(app.getHttpServer()),
    otraApp: async (cambios, opciones = { almacen, pdf }) => {
      const otra = await crearAplicacion(
        configuracion(urlRuntime, cambios as Record<string, string>),
        opciones,
      );
      await otra.init();
      extras.push(otra);
      return otra;
    },
    cerrar: async () => {
      for (const otra of extras) await otra.close();
      await app?.close();
      await db?.end();
      await base?.detener();
    },
  };
}

let secuencia = 0;

export interface UsuarioDePrueba {
  id: string;
  usuario: string;
  rol: Rol;
  clave: string;
  empleadoId: string | null;
  duenoId: string | null;
}

const CARGO: Partial<Record<Rol, string>> = {
  jefe_playa: 'jefe_playa',
  planillero: 'planillero',
  motorista: 'motorista',
  vendedor: 'vendedor',
};

/** Crea un usuario activo con la contraseña de prueba y, si el rol lo pide, su empleado o dueño. */
export async function crearUsuario(
  db: pg.Client,
  rol: Rol,
  opciones: { debeCambiarClave?: boolean } = {},
): Promise<UsuarioDePrueba> {
  secuencia += 1;
  const usuario = `${rol.replace('_', '')}${secuencia}${randomUUID().slice(0, 4)}`;
  const hash = await new ContrasenasService().hash(CLAVE_PRUEBA);
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO alquiler.usuario (usuario, nombre_completo, rol, password_hash, debe_cambiar_clave)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [usuario, `Usuario ${usuario}`, rol, hash, opciones.debeCambiarClave ?? false],
  );
  const id = rows[0]!.id;
  const documento = `4${String(secuencia).padStart(6, '0')}${Math.floor(Math.random() * 100)}`;
  let empleadoId: string | null = null;
  let duenoId: string | null = null;
  const cargo = CARGO[rol];
  if (cargo) {
    const e = await db.query<{ id: string }>(
      `INSERT INTO alquiler.empleado (nombre_completo, tipo_documento, numero_documento, cargo, usuario_id)
       VALUES ($1, 'CC', $2, $3, $4) RETURNING id`,
      [`Empleado ${usuario}`, documento, cargo, id],
    );
    empleadoId = e.rows[0]!.id;
  }
  if (rol === 'dueno') {
    const d = await db.query<{ id: string }>(
      `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento, usuario_id)
       VALUES ($1, 'CC', $2, $3) RETURNING id`,
      [`Dueño ${usuario}`, documento, id],
    );
    duenoId = d.rows[0]!.id;
  }
  return { id, usuario, rol, clave: CLAVE_PRUEBA, empleadoId, duenoId };
}

/** Inicia sesión y devuelve el token de acceso y la *cookie* de renovación. */
/** Ingresa con la contraseña de prueba en el entorno (o en otra aplicación: `{ http }`). */
export async function ingresar(
  entorno: Pick<Entorno, 'http'>,
  u: UsuarioDePrueba,
): Promise<{ token: string; cookie: string }> {
  const r = await entorno
    .http()
    .post('/api/v1/auth/ingresar')
    .send({ usuario: u.usuario, contrasena: u.clave });
  if (r.status !== 200) throw new Error(`Ingreso fallido (${r.status}): ${JSON.stringify(r.body)}`);
  return {
    token: r.body.token_acceso as string,
    cookie: cookieRenovacion(r.headers['set-cookie']),
  };
}

/** Extrae `nombre=valor` de la *cookie* de renovación de una respuesta. */
export function cookieRenovacion(setCookie: string | string[] | undefined): string {
  const lista = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cookie = lista.find((c) => c.startsWith('malibu_renovacion='));
  if (!cookie) throw new Error('La respuesta no trae la cookie de renovación');
  return cookie.split(';')[0]!;
}

/** Carga los datos iniciales (db/semillas/01_catalogos.sql): medios, tipos, planes, tramos y parámetros. */
/** El contrato firmado queda sin exigir, para que las ventas de las demás pruebas sean breves; `contrato: true` lo exige. */
export async function cargarSemillas(
  entorno: Pick<Entorno, 'db'>,
  {
    contrato = false,
    horometro = false,
    almuerzo = '0',
  }: { contrato?: boolean; horometro?: boolean; almuerzo?: string } = {},
): Promise<void> {
  const { readFile } = await import('node:fs/promises');
  await entorno.db.query(
    await readFile(new URL('../../../../db/semillas/01_catalogos.sql', import.meta.url), 'utf8'),
  );
  // Las pruebas que no son de estas reglas trabajan sin ellas: sus cifras y aperturas quedan más simples.
  if (!horometro) {
    await entorno.db.query(
      `UPDATE alquiler.parametro SET valor = 'false' WHERE clave = 'horometro.obligatorio'`,
    );
  }
  await entorno.db.query(
    `UPDATE alquiler.parametro SET valor = $1::jsonb WHERE clave = 'almuerzo.valor_motorista'`,
    [almuerzo],
  );
  if (!contrato) {
    await entorno.db.query(
      `UPDATE alquiler.parametro SET valor = 'false' WHERE clave = 'contrato.obligatorio'`,
    );
  }
}

/** Crea un usuario del rol, ingresa y devuelve el usuario con la cabecera de autorización. */
export async function conSesion(
  entorno: Entorno,
  rol: Rol,
): Promise<UsuarioDePrueba & { auth: Record<string, string>; token: string; cookie: string }> {
  const u = await crearUsuario(entorno.db, rol);
  const { token, cookie } = await ingresar(entorno, u);
  return { ...u, token, cookie, auth: { Authorization: `Bearer ${token}` } };
}

/** Fecha local de hoy en la zona del negocio (aaaa-mm-dd), con desplazamiento opcional en días. */
export function fechaLocal(dias = 0): string {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
