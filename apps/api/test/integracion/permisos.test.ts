// T062 · Matriz de permisos de punta a punta (CP-16): recorre los endpoints registrados que declaran
// @Permiso y, para cada rol, comprueba que la API permite o niega (403 SIN_PERMISO) según la matriz
// 3.3 del SRS, y que cada negación queda en auditoria.evento_seguridad. Incluye los accesos «(p)» a
// registros ajenos y las exportaciones. Se vuelve a correr al cerrar cada historia: un endpoint nuevo
// entra solo en el recorrido.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Rol } from '@malibu/contratos';
import {
  alcanceDe,
  METADATO_PERMISO,
  METADATO_PUBLICO,
  type Accion,
  type Modulo,
} from '../../src/comun/permisos.js';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import { rutasRegistradas } from '../apoyo/rutas.js';

let e: Entorno;
type Sesion = Awaited<ReturnType<typeof conSesion>>;
const sesiones = new Map<Rol, Sesion>();

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  for (const rol of Rol.options) sesiones.set(rol, await conSesion(e, rol));
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

/** Ruta concreta: los catálogos simples usan identificadores numéricos; el resto, UUID. */
function concretar(ruta: string): string {
  const numerica = /^\/(medios-pago|tipos-gasto|tipos-novedad|motivos-cambio-moto|planes)\//.test(
    ruta,
  );
  return `/api/v1${ruta.replace(/:[a-z_]+/g, () => (numerica ? '987654' : randomUUID()))}`;
}

/** Negaciones registradas para la ruta exacta (con su consulta) y, si se da, el verbo. */
async function negacionesRegistradas(
  usuarioId: string,
  ruta: string,
  metodo?: string,
): Promise<number> {
  const { rows } = await e.db.query<{ n: string }>(
    `SELECT count(*) AS n FROM auditoria.evento_seguridad
     WHERE tipo = 'acceso_denegado' AND usuario_id = $1 AND detalle->>'ruta' = $2
       AND ($3::text IS NULL OR detalle->>'metodo' = $3)`,
    [usuarioId, ruta, metodo ?? null],
  );
  return Number(rows[0]!.n);
}

function enviar(verbo: string, ruta: string, auth: Record<string, string>) {
  const metodo = verbo.toLowerCase() as 'get' | 'post' | 'patch' | 'put' | 'delete';
  const peticion = e.http()[metodo](ruta);
  return verbo === 'GET' ? peticion.set(auth) : peticion.set(auth).send({});
}

describe('matriz de permisos por endpoint (CP-16)', () => {
  it('cada endpoint con @Permiso permite o niega a cada rol según la matriz 3.3', async () => {
    const conPermiso = rutasRegistradas(e.app).filter((r) =>
      Reflect.getMetadata(METADATO_PERMISO, r.manejador),
    );
    expect(conPermiso.length).toBeGreaterThan(30);

    const fallos: string[] = [];
    for (const r of conPermiso) {
      const { modulo, accion } = Reflect.getMetadata(METADATO_PERMISO, r.manejador) as {
        modulo: Modulo;
        accion: Accion;
      };
      for (const [rol, s] of sesiones) {
        const ruta = concretar(r.ruta);
        const respuesta = await enviar(r.verbo, ruta, s.auth);
        const negado = respuesta.status === 403 && respuesta.body.codigo === 'SIN_PERMISO';
        const debeNegar = alcanceDe(rol, modulo, accion) === null;
        if (negado !== debeNegar) {
          fallos.push(`${r.clave} como ${rol}: ${respuesta.status} ${respuesta.body.codigo}`);
        } else if (debeNegar && (await negacionesRegistradas(s.id, ruta, r.verbo)) !== 1) {
          fallos.push(`${r.clave} como ${rol}: la negación no quedó en eventos de seguridad`);
        }
      }
    }
    expect(fallos).toEqual([]);
  });

  it('ninguna ruta no pública responde sin token Bearer (barrido 401)', async () => {
    const protegidas = rutasRegistradas(e.app).filter(
      (r) =>
        !Reflect.getMetadata(METADATO_PUBLICO, r.manejador) &&
        !Reflect.getMetadata(METADATO_PUBLICO, r.controlador),
    );
    expect(protegidas.length).toBeGreaterThan(40);
    const fallos: string[] = [];
    for (const r of protegidas) {
      const ruta = concretar(r.ruta);
      const respuesta = await enviar(r.verbo, ruta, {});
      if (respuesta.status !== 401) {
        fallos.push(`${r.clave}: respondió ${respuesta.status} sin token`);
      }
    }
    expect(fallos).toEqual([]);
  });

  it('un endpoint de solo sesión de playa niega a los roles de oficina y deja el evento', async () => {
    for (const rol of ['administrador', 'secretaria', 'dueno'] as const) {
      const s = sesiones.get(rol)!;
      const r = await e
        .http()
        .put('/api/v1/auth/pin')
        .set(s.auth)
        .send({ contrasena: s.clave, pin: '482915' });
      expect(r.status, rol).toBe(403);
      expect(await negacionesRegistradas(s.id, '/api/v1/auth/pin')).toBeGreaterThan(0);
    }
  });
});

describe('alcance «(p)» y exportaciones', () => {
  it('el dueño solo ve su moto; pedir otra por la API responde 403 y queda registrado (RF-005)', async () => {
    const dueno = sesiones.get('dueno')!;
    const otro = await conSesion(e, 'dueno');
    const crear = async (duenoId: string, n: string) => {
      const { rows } = await e.db.query<{ id: string }>(
        `INSERT INTO alquiler.moto (nombre, codigo, dueno_id, capacidad_tanque_gal)
         VALUES ($1, $2, $3, 16) RETURNING id`,
        [`MOTO ALCANCE ${n}`, `AL${n}`, duenoId],
      );
      return rows[0]!.id;
    };
    const propia = await crear(dueno.duenoId!, '1');
    const ajena = await crear(otro.duenoId!, '2');

    const lista = await e.http().get('/api/v1/motos').set(dueno.auth);
    expect(lista.status).toBe(200);
    expect(lista.body.datos.map((m: { id: string }) => m.id)).toEqual([propia]);
    expect((await e.http().get(`/api/v1/motos/${propia}`).set(dueno.auth)).status).toBe(200);

    const ajenaR = await e.http().get(`/api/v1/motos/${ajena}`).set(dueno.auth);
    expect(ajenaR.status).toBe(403);
    expect(ajenaR.body.codigo).toBe('FUERA_DE_ALCANCE');
    expect(await negacionesRegistradas(dueno.id, `/api/v1/motos/${ajena}`)).toBe(1);

    const otroDueno = await e.http().get(`/api/v1/duenos/${otro.duenoId}`).set(dueno.auth);
    expect(otroDueno.status).toBe(403);
    expect(await negacionesRegistradas(dueno.id, `/api/v1/duenos/${otro.duenoId}`)).toBe(1);
    const duenos = await e.http().get('/api/v1/duenos').set(dueno.auth);
    expect(duenos.body.datos.map((d: { id: string }) => d.id)).toEqual([dueno.duenoId]);
  });

  it('exportar exige el permiso E del módulo (M05 no lo da a nadie; JP no exporta la flota)', async () => {
    const casos: [Rol, string, number][] = [
      ['secretaria', '/api/v1/empleados?formato=xlsx', 403],
      ['administrador', '/api/v1/empleados?formato=xlsx', 403],
      ['jefe_playa', '/api/v1/motos?formato=xlsx', 403],
      ['secretaria', '/api/v1/motos?formato=xlsx', 200],
      ['secretaria', '/api/v1/auditoria?formato=xlsx', 403],
    ];
    for (const [rol, ruta, estado] of casos) {
      const s = sesiones.get(rol)!;
      const r = await e.http().get(ruta).set(s.auth);
      expect(r.status, `${rol} ${ruta}`).toBe(estado);
      if (estado === 403) expect(await negacionesRegistradas(s.id, ruta)).toBeGreaterThan(0);
    }
  });

  it('los roles con «L (tarifas)» leen los planes pero no los demás parámetros', async () => {
    for (const rol of ['planillero', 'vendedor'] as const) {
      const s = sesiones.get(rol)!;
      expect((await e.http().get('/api/v1/planes').set(s.auth)).status).toBe(200);
      const parametros = await e.http().get('/api/v1/parametros').set(s.auth);
      expect(parametros.status).toBe(403);
      expect(parametros.body.codigo).toBe('FUERA_DE_ALCANCE');
      expect((await e.http().get('/api/v1/tramos-planillera').set(s.auth)).status).toBe(403);
    }
  });
});

// T170: además de la matriz por módulo, varios endpoints limitan los roles dentro del servicio según el
// requisito funcional (los de sesión y los que la matriz da a más roles que el RF). Con un cuerpo válido,
// cada rol que el RF excluye recibe 403 SIN_PERMISO y la negación queda registrada.
describe('roles de los requisitos funcionales dentro de cada servicio', () => {
  const cuerpoPush = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/permisos',
    keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
  };
  const casos: {
    ruta: string;
    verbo: 'GET' | 'POST' | 'PUT';
    cuerpo?: object;
    permitidos: Rol[];
  }[] = [
    // M-11 Mi día: motorista, planillera y vendedor, cada uno lo suyo (RF-032, RF-036).
    { ruta: '/yo/mi-dia', verbo: 'GET', permitidos: ['motorista', 'planillero', 'vendedor'] },
    // RF-063: solo JP y ADM ven todos los dispositivos.
    { ruta: '/dispositivos', verbo: 'GET', permitidos: ['jefe_playa', 'administrador'] },
    // RF-025: la secretaria y el administrador fijan el precio real; el jefe de playa consulta.
    {
      ruta: `/jornadas/${randomUUID()}/precio-real-galon`,
      verbo: 'PUT',
      cuerpo: { precio: '16500' },
      permitidos: ['secretaria', 'administrador'],
    },
    // RF-037: solo la oficina registra transferencias (la matriz da A en M16 también a JP y MOT).
    {
      ruta: `/beneficiarios/${randomUUID()}/transferencia`,
      verbo: 'POST',
      cuerpo: { referencia: 'TRF-1234', transferido_en: new Date().toISOString() },
      permitidos: ['secretaria', 'administrador'],
    },
    // RF-052: los avisos push son para el jefe de playa y la planillera.
    {
      ruta: '/notificaciones/suscripcion',
      verbo: 'POST',
      cuerpo: cuerpoPush,
      permitidos: ['jefe_playa', 'planillero'],
    },
    // RF-059: el PIN es de los usuarios de playa.
    {
      ruta: '/auth/pin',
      verbo: 'PUT',
      cuerpo: { contrasena: 'x', pin: '482915' },
      permitidos: ['jefe_playa', 'planillero', 'motorista', 'vendedor'],
    },
  ];

  it.each(casos)('$verbo $ruta', async ({ ruta, verbo, cuerpo, permitidos }) => {
    const fallos: string[] = [];
    for (const [rol, s] of sesiones) {
      const url = `/api/v1${ruta}`;
      const peticion = e.http()[verbo.toLowerCase() as 'get' | 'post' | 'put'](url).set(s.auth);
      const r = verbo === 'GET' ? await peticion : await peticion.send(cuerpo ?? {});
      const negado = r.status === 403 && r.body.codigo === 'SIN_PERMISO';
      if (negado === permitidos.includes(rol)) {
        fallos.push(`${rol}: ${r.status} ${r.body.codigo}`);
      } else if (negado && (await negacionesRegistradas(s.id, url, verbo)) < 1) {
        fallos.push(`${rol}: la negación no quedó en eventos de seguridad`);
      }
    }
    expect(fallos).toEqual([]);
  });

  it('ninguna ruta no pública responde sin token Bearer (barrido 401)', async () => {
    const protegidas = rutasRegistradas(e.app).filter(
      (r) =>
        !Reflect.getMetadata(METADATO_PUBLICO, r.manejador) &&
        !Reflect.getMetadata(METADATO_PUBLICO, r.controlador),
    );
    expect(protegidas.length).toBeGreaterThan(40);
    const fallos: string[] = [];
    for (const r of protegidas) {
      const ruta = concretar(r.ruta);
      const respuesta = await enviar(r.verbo, ruta, {});
      if (respuesta.status !== 401) {
        fallos.push(`${r.clave}: respondió ${respuesta.status} sin token`);
      }
    }
    expect(fallos).toEqual([]);
  });
});
