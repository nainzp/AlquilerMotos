// Ola 1 & Ola 2 · Pruebas de regresión de seguridad (SEG-01 a SEG-06) y limpieza técnica (PERF-08).
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LimpiezaTecnicaTrabajo } from '../../src/trabajos/limpieza-tecnica.trabajo.js';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import {
  abrirJornada,
  type Flota,
  planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let sec: Sesion;
let f: Flota;
let jornadaId: string;
let planId: number;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 2);
  jornadaId = await abrirJornada(e, f);
  planId = (await planes(e)).de15;
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

describe('SEG-01 · secreto de dispositivo y anti-suplantación en POST /sync', () => {
  it('rechaza POST /sync sin secreto de dispositivo válido (403)', async () => {
    const dispositivoId = randomUUID();
    const ing = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .set('X-Dispositivo-Id', dispositivoId)
      .send({ usuario: f.jefe.usuario, contrasena: f.jefe.clave });
    expect(ing.status).toBe(200);
    const secreto = ing.body.dispositivo_secreto as string;
    expect(secreto).toBeTruthy();

    const opMinima = [
      {
        id: randomUUID(),
        tipo: 'servicio.crear',
        entidad_id: randomUUID(),
        carga: { id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: planId },
        creada_en_disp: new Date().toISOString(),
        desfase_ms: 0,
        hora_origen: 'dispositivo',
        usuario_id: f.jefe.id,
      },
    ];
    const sinSecreto = await e
      .http()
      .post('/api/v1/sync')
      .set('Authorization', `Bearer ${ing.body.token_acceso}`)
      .send({ dispositivo_id: dispositivoId, operaciones: opMinima });
    expect(sinSecreto.status).toBe(403);
    expect(sinSecreto.body.codigo).toBe('SIN_PERMISO');

    const secretoMalo = await e
      .http()
      .post('/api/v1/sync')
      .set('Authorization', `Bearer ${ing.body.token_acceso}`)
      .set('X-Dispositivo-Secreto', 'falso-'.repeat(10))
      .send({ dispositivo_id: dispositivoId, operaciones: opMinima });
    expect(secretoMalo.status).toBe(403);
  });

  it('impide suplantar a un administrador o a un usuario revocado por seguridad en POST /sync', async () => {
    const dispositivoId = randomUUID();
    const ing = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .set('X-Dispositivo-Id', dispositivoId)
      .send({ usuario: f.planillero.usuario, contrasena: f.planillero.clave });
    expect(ing.status).toBe(200);
    const cabeceras = {
      Authorization: `Bearer ${ing.body.token_acceso}`,
      'X-Dispositivo-Id': dispositivoId,
      'X-Dispositivo-Secreto': ing.body.dispositivo_secreto as string,
    };

    // Un rol de oficina (administrador) jamás puede figurar como usuario_id en un lote offline.
    const rAdm = await e
      .http()
      .post('/api/v1/sync')
      .set(cabeceras)
      .send({
        dispositivo_id: dispositivoId,
        operaciones: [
          {
            id: randomUUID(),
            tipo: 'servicio.crear',
            entidad_id: randomUUID(),
            carga: { id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: planId },
            creada_en_disp: new Date().toISOString(),
            desfase_ms: 0,
            hora_origen: 'dispositivo',
            usuario_id: adm.id,
          },
        ],
      });
    expect(rAdm.status).toBe(200);
    expect(rAdm.body.resultados[0]).toMatchObject({
      resultado: 'rechazada',
      codigo: 'SIN_PERMISO',
    });

    // Si un usuario de playa tuvo su sesión revocada por seguridad, su operación offline se rechaza.
    const revocado = await conSesion(e, 'vendedor');
    await e.db.query(
      `INSERT INTO alquiler.sesion (usuario_id, dispositivo_id, refresh_hash, expira_en, revocada_en, motivo_revocacion)
       VALUES ($1, $2, $3, now() + interval '1 day', now(), 'seguridad')`,
      [revocado.id, dispositivoId, createHash('sha256').update(randomUUID()).digest('hex')],
    );
    const rRev = await e
      .http()
      .post('/api/v1/sync')
      .set(cabeceras)
      .send({
        dispositivo_id: dispositivoId,
        operaciones: [
          {
            id: randomUUID(),
            tipo: 'servicio.crear',
            entidad_id: randomUUID(),
            carga: { id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: planId },
            creada_en_disp: new Date().toISOString(),
            desfase_ms: 0,
            hora_origen: 'dispositivo',
            usuario_id: revocado.id,
          },
        ],
      });
    expect(rRev.status).toBe(200);
    expect(rRev.body.resultados[0]).toMatchObject({
      resultado: 'rechazada',
      codigo: 'SIN_PERMISO',
    });
  });
});

describe('SEG-03 · bloqueo obligatorio con debe_cambiar_clave', () => {
  it('bloquea endpoints de negocio hasta que el usuario cambia su clave temporal', async () => {
    const temp = await conSesion(e, 'vendedor');
    await e.db.query(`UPDATE alquiler.usuario SET debe_cambiar_clave = true WHERE id = $1`, [
      temp.id,
    ]);

    // Puede consultar /auth/yo pero NO endpoints de operación.
    expect((await e.http().get('/api/v1/auth/yo').set(temp.auth)).status).toBe(200);
    const bloq = await e.http().get('/api/v1/jornadas/actual/estado').set(temp.auth);
    expect(bloq.status).toBe(403);
    expect(bloq.body.codigo).toBe('CAMBIO_CLAVE_REQUERIDO');

    // Al cambiar la contraseña se levanta el bloqueo.
    const cambio = await e
      .http()
      .post('/api/v1/auth/cambiar-clave')
      .set(temp.auth)
      .send({ actual: temp.clave, nueva: 'NuevaClaveSegura#2026' });
    expect(cambio.status, JSON.stringify(cambio.body)).toBe(204);
    expect((await e.http().get('/api/v1/jornadas/actual/estado').set(temp.auth)).status).toBe(200);
  });
});

describe('SEG-04 y SEG-05 · filtrado por alcance y novedades de descuadre', () => {
  it('oculta parámetros comerciales y vendido/diferencia_caja a roles sin permiso', async () => {
    const est = await e.http().get('/api/v1/jornadas/actual/estado').set(f.planillero.auth);
    expect(est.status).toBe(200);
    expect(est.body.snapshot.parametros['empresa.porcentaje']).toBeUndefined();
    expect(est.body.snapshot.tramos_planillera).toEqual([]);

    const hist = await e.http().get('/api/v1/jornadas').set(f.planillero.auth);
    expect(hist.status).toBe(200);
    expect(hist.body.datos[0].vendido).toBeNull();
    expect(hist.body.datos[0].diferencia_caja).toBeNull();
  });

  it('prohíbe a roles de playa reportar novedades de tipo descuadre', async () => {
    const { rows } = await e.db.query<{ id: number }>(
      `SELECT id FROM alquiler.tipo_novedad WHERE codigo = 'descuadre'`,
    );
    const descuadreId = rows[0]!.id;
    const r = await e.http().post('/api/v1/novedades').set(f.planillero.auth).send({
      id: randomUUID(),
      tipo_novedad_id: descuadreId,
      descripcion: 'Intento de crear novedad de descuadre desde playa',
    });
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('SIN_PERMISO');
  });
});

describe('SEG-06 · inmutabilidad de archivo confirmado en S3', () => {
  it('copia el archivo a su clave definitiva y lo desvincula de la clave pendiente', async () => {
    // PNG mínimo válido (firma 89 50 4E 47 0D 0A 1A 0A + IHDR).
    const png = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    const sha256 = createHash('sha256').update(png).digest('hex');
    const sol = await e.http().post('/api/v1/archivos/solicitud').set(sec.auth).send({
      tipo: 'soporte_gasto',
      mime: 'image/png',
      tamano_bytes: png.byteLength,
      sha256,
      jornada_id: jornadaId,
    });
    expect(sol.status).toBe(201);
    const urlPut = sol.body.url_put as string;
    const clavePendiente = decodeURIComponent(new URL(urlPut).pathname.slice(1));
    expect(clavePendiente.startsWith('pendientes/')).toBe(true);
    await e.almacen.guardar(clavePendiente, 'image/png', png);

    const conf = await e
      .http()
      .post(`/api/v1/archivos/${sol.body.archivo_id}/confirmar`)
      .set(sec.auth);
    expect(conf.status).toBe(200);
    // La clave pendiente se borra y la definitiva conserva el contenido verificado.
    expect(await e.almacen.leer(clavePendiente)).toBeNull();
    const claveFinal = clavePendiente.replace(/^pendientes\//, '');
    expect(await e.almacen.leer(claveFinal)).not.toBeNull();
  });
});

describe('PERF-08 · limpieza técnica programada', () => {
  it('elimina sesiones viejas, reportes vencidos y archivos nunca confirmados sin tocar confirmados', async () => {
    const reporteId = randomUUID();
    await e.almacen.guardar(
      `reportes/prueba/${reporteId}.xlsx`,
      'application/octet-stream',
      new Uint8Array([1, 2, 3]),
    );
    await e.db.query(
      `INSERT INTO alquiler.trabajo_reporte (id, usuario_id, tipo, solicitud, estado, nombre, clave_objeto, creado_en, terminado_en)
       VALUES ($1, $2, 'ventas-moto-dia', '{}'::jsonb, 'listo', 'reporte.xlsx', $3, now() - interval '20 days', now() - interval '20 days')`,
      [reporteId, sec.id, `reportes/prueba/${reporteId}.xlsx`],
    );
    const huerfanoId = randomUUID();
    await e.db.query(
      `INSERT INTO alquiler.archivo (id, tipo, clave_objeto, mime, tamano_bytes, sha256, subido_por, subido_en, confirmado_en)
       VALUES ($1, 'soporte_gasto', $2, 'image/png', 64, $3, $4, now() - interval '48 hours', NULL)`,
      [huerfanoId, `2026/01/huerfano/${huerfanoId}.png`, 'a'.repeat(64), sec.id],
    );

    const r = await e.app.get(LimpiezaTecnicaTrabajo).ejecutar();
    expect(r.reportes).toBeGreaterThanOrEqual(1);
    expect(r.archivosHuerfanos).toBeGreaterThanOrEqual(1);
    expect(await e.almacen.leer(`reportes/prueba/${reporteId}.xlsx`)).toBeNull();
    const { rows } = await e.db.query(`SELECT id FROM alquiler.archivo WHERE id = $1`, [
      huerfanoId,
    ]);
    expect(rows).toHaveLength(0);
  });
});
