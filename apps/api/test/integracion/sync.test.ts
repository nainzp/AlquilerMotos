// T144 · Sincronización sin conexión (contracts/sincronizacion.md §4, RF-062, RF-063, RNF-23, CP-13):
// idempotencia del lote, doble venta, archivos pendientes, reloj del dispositivo, operaciones prohibidas,
// orden, permisos por operación, latido y confirmación del jefe de playa (RF-042).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ListadoDispositivos,
  type ResultadoOperacion,
  RespuestaSync,
  ServicioRespuesta,
  VerificacionCierre,
} from '@malibu/contratos';
import {
  cargarSemillas,
  conSesion,
  crearUsuario,
  type Entorno,
  fechaLocal,
  levantarEntorno,
  type UsuarioDePrueba,
} from '../apoyo/entorno.js';
import {
  abrirJornada,
  type Flota,
  medio,
  type Planes,
  planes,
  prepararFlota,
  subirArchivo,
  type Sesion,
} from '../apoyo/operacion.js';

const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36';

let e: Entorno;
let f: Flota;
let p: Planes;
let efectivo: number;
let jornadaId: string;

/** Un celular con su sesión iniciada. */
interface Celular {
  id: string;
  sesion: Sesion;
}

const secretosDispositivo = new Map<string, string>();

async function ingresarEn(u: UsuarioDePrueba, dispositivo: string): Promise<Celular> {
  const secretoPrevio = secretosDispositivo.get(dispositivo);
  const req = e
    .http()
    .post('/api/v1/auth/ingresar')
    .set('X-Dispositivo-Id', dispositivo)
    .set('User-Agent', UA_ANDROID);
  if (secretoPrevio) req.set('X-Dispositivo-Secreto', secretoPrevio);
  const r = await req.send({ usuario: u.usuario, contrasena: u.clave });
  expect(r.status).toBe(200);
  const token = r.body.token_acceso as string;
  const secreto = (r.body.dispositivo_secreto as string | undefined) ?? secretoPrevio;
  if (secreto) secretosDispositivo.set(dispositivo, secreto);
  return {
    id: dispositivo,
    sesion: {
      ...u,
      token,
      cookie: '',
      auth: {
        Authorization: `Bearer ${token}`,
        'X-Dispositivo-Id': dispositivo,
        ...(secreto ? { 'X-Dispositivo-Secreto': secreto } : {}),
      },
    },
  };
}

const celular = async (u: UsuarioDePrueba) => ingresarEn(u, randomUUID());

const hace = (ms: number) => new Date(Date.now() - ms).toISOString();
const MIN = 60_000;

type Op = Record<string, unknown> & { id: string; tipo: string; entidad_id: string };

function op(c: Celular, tipo: string, carga: Record<string, unknown>, extra = {}): Op {
  const id = (carga.id as string | undefined) ?? randomUUID();
  return {
    id,
    tipo,
    entidad_id: (carga.servicio_id as string | undefined) ?? id,
    carga,
    creada_en_disp: new Date().toISOString(),
    desfase_ms: 0,
    hora_origen: 'dispositivo',
    usuario_id: c.sesion.id,
    archivos: [],
    ...extra,
  };
}

const venta = (c: Celular, moto: number, extra = {}) =>
  op(
    c,
    'servicio.crear',
    { id: randomUUID(), moto_id: f.motos[moto]!.id, plan_tarifa_id: p.de15 },
    extra,
  );
const cobro = (c: Celular, servicioId: string, extra = {}) =>
  op(
    c,
    'pago.crear',
    {
      id: randomUUID(),
      servicio_id: servicioId,
      medio_pago_id: efectivo,
      valor: '120000',
      concepto: 'plan',
    },
    extra,
  );
const salida = (c: Celular, servicioId: string, version: number, extra = {}) =>
  op(c, 'servicio.salida', { version }, { entidad_id: servicioId, ...extra });
const llegada = (c: Celular, servicioId: string, version: number, extra = {}) =>
  op(c, 'servicio.llegada', { version }, { entidad_id: servicioId, ...extra });

const lote = (c: Celular, operaciones: Op[]) =>
  e.http().post('/api/v1/sync').set(c.sesion.auth).send({ dispositivo_id: c.id, operaciones });

async function enviar(c: Celular, ...operaciones: Op[]): Promise<ResultadoOperacion[]> {
  const r = await lote(c, operaciones);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return RespuestaSync.parse(r.body).resultados;
}

const ver = async (id: string) =>
  ServicioRespuesta.parse((await e.http().get(`/api/v1/servicios/${id}`).set(f.jefe.auth)).body);
const guardada = async (id: string) =>
  (
    await e.db.query<{ resultado: string; detalle: Record<string, unknown> }>(
      `SELECT resultado, detalle FROM alquiler.operacion_sync WHERE id = $1`,
      [id],
    )
  ).rows[0];

/** Deja la moto libre para la siguiente prueba: termina lo que tenga en curso. */
async function liberar(moto: number) {
  await e.db.query(
    `UPDATE alquiler.servicio SET estado = 'anulado', anulado_por = $2, anulado_en = now(),
            anulado_motivo = 'Limpieza de la prueba de sincronización'
      WHERE moto_id = $1 AND estado IN ('vendido','pagado','en_agua')`,
    [f.motos[moto]!.id, f.jefe.id],
  );
  await e.db.query(
    `UPDATE alquiler.jornada_moto SET estado = 'disponible' WHERE moto_id = $1 AND jornada_id = $2`,
    [f.motos[moto]!.id, jornadaId],
  );
}

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  f = await prepararFlota(e, 5);
  p = await planes(e);
  efectivo = await medio(e, 'efectivo');
  jornadaId = await abrirJornada(e, f);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

describe('lote e idempotencia (RF-062)', () => {
  it('aplica venta, cobro y salida en orden, y reenviado responde «duplicada» sin repetir', async () => {
    const c = await celular(f.planillero);
    const v = venta(c, 0, { creada_en_disp: hace(30 * MIN) });
    const operaciones = [
      v,
      cobro(c, v.id, { creada_en_disp: hace(29 * MIN) }),
      salida(c, v.id, 2, { creada_en_disp: hace(28 * MIN) }),
    ];
    const uno = await enviar(c, ...operaciones);
    expect(uno.map((r) => r.resultado)).toEqual(['aplicada', 'aplicada', 'aplicada']);
    expect(uno[2]!.entidad).toMatchObject({ estado: 'en_agua', salida_origen: 'dispositivo' });

    const s = await ver(v.id);
    expect(s.estado).toBe('en_agua');
    expect(Date.parse(s.salida_en!)).toBe(Date.parse(operaciones[2]!.creada_en_disp as string));

    const dos = await enviar(c, ...operaciones);
    expect(dos.map((r) => r.resultado)).toEqual(['duplicada', 'duplicada', 'duplicada']);
    const { rows } = await e.db.query<{ servicios: string; pagos: string }>(
      `SELECT (SELECT count(*) FROM alquiler.servicio WHERE id = $1) AS servicios,
              (SELECT count(*) FROM alquiler.pago WHERE servicio_id = $1) AS pagos`,
      [v.id],
    );
    expect(rows[0]).toEqual({ servicios: '1', pagos: '1' });
    expect((await guardada(v.id))?.resultado).toBe('aplicada');
    await liberar(0);
  });

  it('el cambio de moto sin señal se aplica una vez; con la moto ya devuelta queda en conflicto', async () => {
    const c = await celular(f.planillero);
    const { rows } = await e.db.query<{ id: number }>(
      `SELECT id FROM alquiler.motivo_cambio_moto WHERE codigo = 'otra'`,
    );
    const cambio = (servicioId: string, version: number, moto: number, extra = {}) =>
      op(
        c,
        'servicio.cambiar_moto',
        { id: randomUUID(), version, moto_id: f.motos[moto]!.id, motivo_id: rows[0]!.id },
        { entidad_id: servicioId, ...extra },
      );
    const v = venta(c, 0, { creada_en_disp: hace(30 * MIN) });
    const operaciones = [
      v,
      cobro(c, v.id, { creada_en_disp: hace(29 * MIN) }),
      salida(c, v.id, 2, { creada_en_disp: hace(14 * MIN) }),
      cambio(v.id, 3, 1, { creada_en_disp: hace(10 * MIN) }),
      llegada(c, v.id, 4, { creada_en_disp: hace(2 * MIN) }),
    ];
    expect((await enviar(c, ...operaciones)).map((r) => r.resultado)).toEqual(
      Array(5).fill('aplicada'),
    );
    const s = await ver(v.id);
    expect(s.moto?.id).toBe(f.motos[1]!.id);
    expect(Date.parse(s.cambios_moto[0]!.en)).toBe(
      Date.parse(operaciones[3]!.creada_en_disp as string),
    );
    expect((await enviar(c, operaciones[3]!))[0]!.resultado).toBe('duplicada');
    expect((await enviar(c, cambio(v.id, s.version, 0)))[0]).toMatchObject({
      resultado: 'conflicto',
      codigo: 'ESTADO_INVALIDO',
      opciones: ['reintentar', 'anular'],
    });
  });

  it('el mismo lote enviado dos veces a la vez se aplica una sola vez', async () => {
    const c = await celular(f.jefe);
    const v = venta(c, 0);
    const [a, b] = await Promise.all([enviar(c, v), enviar(c, v)]);
    expect([a[0]!.resultado, b[0]!.resultado].sort()).toEqual(['aplicada', 'duplicada']);
    await liberar(0);
  });

  it('una venta que sí llegó en línea, reenviada por la cola, queda «duplicada»', async () => {
    const c = await celular(f.jefe);
    const v = venta(c, 0);
    expect(
      (
        await e
          .http()
          .post('/api/v1/servicios')
          .set(c.sesion.auth)
          .send(v.carga as object)
      ).status,
    ).toBe(201);
    expect((await enviar(c, v))[0]!.resultado).toBe('duplicada');

    // Lo mismo con la salida: la marca ya estaba registrada por la misma persona en este celular.
    await enviar(c, cobro(c, v.id));
    const s = await e
      .http()
      .post(`/api/v1/servicios/${v.id}/salida`)
      .set(c.sesion.auth)
      .send({ version: 2, hora_origen: 'servidor' });
    expect(s.status).toBe(200);
    const r = await enviar(c, salida(c, v.id, 2));
    expect(r[0]).toMatchObject({ resultado: 'duplicada', entidad: { estado: 'en_agua' } });
    await liberar(0);
  });

  it('cada operación se audita con su usuario y su dispositivo', async () => {
    const c = await celular(f.planillero);
    const v = venta(c, 0);
    await enviar(c, v);
    const { rows } = await e.db.query<{ usuario_id: string; dispositivo_id: string }>(
      `SELECT usuario_id, dispositivo_id FROM auditoria.registro
        WHERE tabla = 'servicio' AND registro_id = $1 AND accion = 'I'`,
      [v.id],
    );
    expect(rows[0]).toEqual({ usuario_id: f.planillero.id, dispositivo_id: c.id });
    await liberar(0);
  });
});

describe('conflictos', () => {
  it('dos celulares sin señal venden la misma moto: la segunda queda en conflicto (CP-13)', async () => {
    const a = await celular(f.planillero);
    const b = await celular(f.jefe);
    const va = venta(a, 1, { creada_en_disp: hace(10 * MIN) });
    const vb = venta(b, 1, { creada_en_disp: hace(9 * MIN) });
    expect((await enviar(a, va))[0]!.resultado).toBe('aplicada');

    const pago = cobro(b, vb.id);
    const otra = venta(b, 2);
    const r = await enviar(b, vb, pago, otra);
    expect(r[0]).toMatchObject({
      resultado: 'conflicto',
      codigo: 'MOTO_NO_DISPONIBLE',
      opciones: ['cambiar_moto', 'anular'],
    });
    // Lo que depende de la venta espera y no se guarda; el resto del lote sigue.
    expect(r[1]).toMatchObject({ resultado: 'rechazada', codigo: 'OPERACION_PREVIA_FALLIDA' });
    expect(r[2]!.resultado).toBe('aplicada');
    expect((await guardada(vb.id))?.resultado).toBe('conflicto');
    expect(await guardada(pago.id)).toBeUndefined();

    // Resuelta con otra moto, la misma operación se aplica y su cobro también.
    const resuelta = { ...vb, carga: { ...(vb.carga as object), moto_id: f.motos[3]!.id } };
    const final = await enviar(b, resuelta, pago);
    expect(final.map((x) => x.resultado)).toEqual(['aplicada', 'aplicada']);
    expect((await ver(vb.id)).moto?.id).toBe(f.motos[3]!.id);
    expect((await guardada(vb.id))?.resultado).toBe('aplicada');
    for (const m of [1, 2, 3]) await liberar(m);
  });

  it('una segunda venta hecha a sabiendas (ya se veía la primera) se acepta, como en línea', async () => {
    const a = await celular(f.planillero);
    const b = await celular(f.jefe);
    await enviar(a, venta(a, 1));
    const r = await enviar(b, venta(b, 1, { estado_visto_en: new Date().toISOString() }));
    expect(r[0]!.resultado).toBe('aplicada');
    await liberar(1);
  });

  it('una salida sobre una versión anterior queda en conflicto y se puede reintentar', async () => {
    const c = await celular(f.jefe);
    const v = venta(c, 1);
    await enviar(c, v, cobro(c, v.id));
    const r = await enviar(c, salida(c, v.id, 1));
    expect(r[0]).toMatchObject({
      resultado: 'conflicto',
      codigo: 'VERSION_DESACTUALIZADA',
      opciones: ['reintentar', 'anular'],
    });
    await liberar(1);
  });

  it('una operación de un día anterior no entra en la jornada de hoy', async () => {
    const c = await celular(f.jefe);
    const r = await enviar(c, venta(c, 1, { creada_en_disp: hace(26 * 60 * MIN) }));
    expect(r[0]).toMatchObject({ resultado: 'conflicto', codigo: 'JORNADA_DISTINTA' });
  });
});

describe('archivos (regla 5)', () => {
  it('con una foto sin confirmar se rechaza con ARCHIVO_PENDIENTE y se aplica al subirla', async () => {
    const c = await celular(f.jefe);
    const { rows } = await e.db.query<{ id: number }>(
      `SELECT id FROM alquiler.tipo_novedad WHERE codigo = 'incidente'`,
    );
    const novedad = (archivo: string) =>
      op(
        c,
        'novedad.crear',
        {
          id: randomUUID(),
          tipo_novedad_id: rows[0]!.id,
          descripcion: 'Golpe leve en el casco al atracar',
          archivos: [archivo],
        },
        { archivos: [archivo] },
      );
    const r = await enviar(c, novedad(randomUUID()));
    expect(r[0]).toMatchObject({ resultado: 'rechazada', codigo: 'ARCHIVO_PENDIENTE' });

    const lista = novedad(await subirArchivo(e, c.sesion, 'foto_novedad'));
    expect((await enviar(c, lista))[0]!.resultado).toBe('aplicada');
  });
});

describe('reloj del dispositivo (RNF-23)', () => {
  async function marcada(moto: number, extra: Record<string, unknown>) {
    const c = await celular(f.jefe);
    const v = venta(c, moto);
    const r = await enviar(c, v, cobro(c, v.id), salida(c, v.id, 2, extra));
    expect(r[2]!.resultado, JSON.stringify(r)).toBe('aplicada');
    const s = await ver(v.id);
    return { c, s };
  }

  it('con un desfase de hasta 2 minutos la hora es válida', async () => {
    const { s } = await marcada(1, { desfase_ms: 119_000, creada_en_disp: hace(20 * MIN) });
    expect(s.salida_origen).toBe('dispositivo');
    await liberar(1);
  });

  it('con más de 2 minutos, o sin desfase conocido, la hora queda para revisión', async () => {
    const mayor = await marcada(1, { desfase_ms: -300_000, creada_en_disp: hace(20 * MIN) });
    expect(mayor.s.salida_origen).toBe('revision');
    await liberar(1);
    const nulo = await marcada(1, { desfase_ms: null, creada_en_disp: hace(20 * MIN) });
    expect(nulo.s.salida_origen).toBe('revision');
    // Aunque las horas estén en revisión, la llegada también se registra.
    const fin = await enviar(
      nulo.c,
      llegada(nulo.c, nulo.s.id, nulo.s.version, { desfase_ms: null }),
    );
    expect(fin[0]).toMatchObject({
      resultado: 'aplicada',
      entidad: { estado: 'finalizado', llegada_origen: 'revision' },
    });
    await liberar(1);
  });

  it('una hora futura por un reloj adelantado se recorta a la del servidor y va a revisión', async () => {
    const { s } = await marcada(1, {
      desfase_ms: null,
      creada_en_disp: new Date(Date.now() + 5 * MIN).toISOString(),
    });
    expect(s.salida_origen).toBe('revision');
    expect(Date.parse(s.salida_en!)).toBeLessThanOrEqual(Date.now());
    await liberar(1);
  });
});

describe('permisos y operaciones prohibidas', () => {
  it('anular o firmar sin conexión se rechaza', async () => {
    const c = await celular(f.jefe);
    for (const tipo of ['servicio.anular', 'jornada.firmar', 'jornada.abrir']) {
      const r = await enviar(c, op(c, tipo, {}));
      expect(r[0]).toMatchObject({ resultado: 'rechazada', codigo: 'OPERACION_NO_PERMITIDA' });
    }
  });

  it('cada operación exige el permiso de su usuario y deja rastro', async () => {
    const c = await celular(f.motoristas[0]!);
    const r = await enviar(c, venta(c, 1));
    expect(r[0]).toMatchObject({ resultado: 'rechazada', codigo: 'SIN_PERMISO' });
    const { rows } = await e.db.query(
      `SELECT 1 FROM auditoria.evento_seguridad
        WHERE tipo = 'acceso_denegado' AND usuario_id = $1 AND detalle->>'operacion' = 'servicio.crear'`,
      [f.motoristas[0]!.id],
    );
    expect(rows).toHaveLength(1);
  });

  it('las operaciones del operador anterior se aceptan tras el cambio de usuario, no las de otro celular', async () => {
    const id = randomUUID();
    const antes = await ingresarEn(f.planillero, id);
    const v = venta(antes, 1);
    await e.http().post('/api/v1/auth/salir').set(antes.sesion.auth);
    const ahora = await ingresarEn(f.jefe, id);
    expect((await enviar(ahora, v))[0]).toMatchObject({ resultado: 'aplicada' });
    const { rows } = await e.db.query<{ creado_por: string }>(
      `SELECT creado_por FROM alquiler.servicio WHERE id = $1`,
      [v.id],
    );
    expect(rows[0]!.creado_por).toBe(f.planillero.id);

    const ajeno = await crearUsuario(e.db, 'planillero');
    const r = await enviar(ahora, { ...venta(ahora, 2), usuario_id: ajeno.id });
    expect(r[0]).toMatchObject({ resultado: 'rechazada', codigo: 'SIN_PERMISO' });
    await liberar(1);
  });

  it('el lote debe venir del dispositivo de la sesión y traer hasta 50 operaciones', async () => {
    const c = await celular(f.jefe);
    const otro = await lote({ ...c, id: randomUUID() }, [venta(c, 1)]);
    expect(otro.status).toBe(422);
    expect(otro.body.codigo).toBe('DISPOSITIVO_NO_COINCIDE');
    const grande = await lote(
      c,
      Array.from({ length: 51 }, () => venta(c, 1)),
    );
    expect(grande.status).toBe(400);
  });

  it('la oficina no sincroniza', async () => {
    const c = await celular(await crearUsuario(e.db, 'secretaria'));
    expect((await lote(c, [venta(c, 1)])).status).toBe(403);
  });

  it('una carga inválida se rechaza con sus detalles y no detiene el lote', async () => {
    const c = await celular(f.jefe);
    const mala = op(c, 'tanqueo.crear', { id: randomUUID(), moto_id: f.motos[1]!.id, galones: -1 });
    const r = await enviar(c, mala, venta(c, 1));
    expect(r[0]).toMatchObject({ resultado: 'rechazada', codigo: 'DATOS_INVALIDOS' });
    expect(r[0]!.detalles?.length).toBeGreaterThan(0);
    expect(r[1]).toMatchObject({ resultado: 'aplicada' });
    await liberar(1);
  });
});

describe('dispositivos y cierre (RF-063, RF-042)', () => {
  const latido = (c: Celular, pendientes: number) =>
    e
      .http()
      .post('/api/v1/dispositivos/latido')
      .set(c.sesion.auth)
      .send({ dispositivo_id: c.id, pendientes, version_app: '1.0.0' });
  const verificacion = async (auth: Record<string, string>) =>
    VerificacionCierre.parse(
      (await e.http().get(`/api/v1/jornadas/${jornadaId}/cierre/verificacion`).set(auth)).body,
    );
  const bloqueos = (v: VerificacionCierre) => v.bloqueantes.map((b) => b.codigo);

  it('el latido actualiza pendientes y último contacto, que consultan JP y ADM', async () => {
    const c = await celular(f.planillero);
    expect((await latido(c, 3)).status).toBe(204);
    const r = await e.http().get('/api/v1/dispositivos').set(f.jefe.auth);
    const d = ListadoDispositivos.parse(r.body).datos.find((x) => x.id === c.id);
    expect(d).toMatchObject({ pendientes: 3, version_app: '1.0.0' });
    expect(d!.nombre).toMatch(/^Celular Android · [0-9A-F]{4}$/);
    expect(d!.ultimo_latido).not.toBeNull();
    expect((await e.http().get('/api/v1/dispositivos').set(c.sesion.auth)).status).toBe(403);
    await latido(c, 0);
  });

  it('los pendientes bloquean el cierre hasta que el jefe de playa los confirma', async () => {
    // Un celular que solo trabajó sin señal: no tiene registros en la jornada, pero sí pendientes.
    const c = await celular(f.motoristas[1]!);
    await latido(c, 2);
    const antes = await verificacion(f.jefe.auth);
    expect(bloqueos(antes)).toContain('DISPOSITIVOS_PENDIENTES');
    expect(antes.acciones.confirmar_dispositivos).toBe(true);

    const confirmar = (auth: Record<string, string>, pendientes: number, motivo: string) =>
      e
        .http()
        .post(`/api/v1/jornadas/${jornadaId}/cierre/dispositivos/${c.id}/confirmar`)
        .set(auth)
        .send({ pendientes, motivo });
    const motivo = 'El celular se mojó y no enciende';
    expect((await confirmar(f.planillero.auth, 2, motivo)).status).toBe(403);
    expect((await confirmar(f.jefe.auth, 2, 'corto')).status).toBe(400);
    expect((await confirmar(f.jefe.auth, 1, motivo)).body.codigo).toBe('PENDIENTES_CAMBIARON');
    const r = await confirmar(f.jefe.auth, 2, motivo);
    expect(r.status).toBe(200);
    expect(r.body.confirmacion).toMatchObject({ pendientes: 2, motivo });

    const despues = await verificacion(f.jefe.auth);
    expect(bloqueos(despues)).not.toContain('DISPOSITIVOS_PENDIENTES');
    expect(despues.advertencias.map((a) => a.codigo)).toContain('DISPOSITIVOS_CONFIRMADOS');

    // Más pendientes que los confirmados vuelven a bloquear.
    await latido(c, 5);
    expect(bloqueos(await verificacion(f.jefe.auth))).toContain('DISPOSITIVOS_PENDIENTES');
    await latido(c, 0);
    expect(bloqueos(await verificacion(f.jefe.auth))).not.toContain('DISPOSITIVOS_PENDIENTES');
  });

  it('el ahorro del motorista también se anota sin conexión', async () => {
    // El ahorro no puede superar su parte de la bolsa del día: primero hay que tener un servicio.
    const jefe = await celular(f.jefe);
    const v = venta(jefe, 4);
    const servicio = await enviar(
      jefe,
      v,
      cobro(jefe, v.id),
      salida(jefe, v.id, 2, { creada_en_disp: hace(15 * MIN) }),
      llegada(jefe, v.id, 3),
    );
    expect(servicio.map((x) => x.resultado)).toEqual(Array(4).fill('aplicada'));
    const m = f.motoristas[4]!;
    const c = await celular(m);
    const r = await enviar(
      c,
      op(
        c,
        'motorista.ahorro',
        { jornada_id: jornadaId, valor: '5000' },
        { entidad_id: m.empleadoId },
      ),
    );
    expect(r[0], JSON.stringify(r[0])).toMatchObject({ resultado: 'aplicada' });
    const { rows } = await e.db.query<{ valor: string }>(
      `SELECT ahorro_voluntario::text AS valor FROM alquiler.jornada_motorista
        WHERE jornada_id = $1 AND empleado_id = $2`,
      [jornadaId, m.empleadoId],
    );
    expect(Number(rows[0]!.valor)).toBe(5_000);
  });

  it('la salida sin señal lleva el motorista elegido; fuera de la lista queda en conflicto', async () => {
    const c = await celular(f.planillero);
    const jefe = await celular(f.jefe);
    const v = venta(jefe, 4);
    await enviar(jefe, v, cobro(jefe, v.id));
    const fuera = await conSesion(e, 'motorista');
    const mala = salida(c, v.id, 2);
    mala.carga = { version: 2, motorista_id: fuera.empleadoId };
    const [no] = await enviar(c, mala);
    expect(no!.resultado, JSON.stringify(no)).not.toBe('aplicada');
    expect(no!.codigo).toBe('MOTORISTA_FUERA_DE_TURNO');
    const buena = salida(c, v.id, 2);
    buena.carga = { version: 2, motorista_id: f.motoristas[3]!.empleadoId };
    const [si] = await enviar(c, buena);
    expect(si, JSON.stringify(si)).toMatchObject({ resultado: 'aplicada' });
    const { rows } = await e.db.query<{ motorista_id: string }>(
      `SELECT motorista_id FROM alquiler.servicio WHERE id = $1`,
      [v.id],
    );
    expect(rows[0]!.motorista_id).toBe(f.motoristas[3]!.empleadoId);
    await enviar(c, llegada(c, v.id, 3));
  });

  it('la fecha de las pruebas es la de la jornada de hoy', async () => {
    const { rows } = await e.db.query<{ f: string }>(
      `SELECT to_char(fecha,'YYYY-MM-DD') AS f FROM alquiler.jornada WHERE id = $1`,
      [jornadaId],
    );
    expect(rows[0]!.f).toBe(fechaLocal());
  });
});
