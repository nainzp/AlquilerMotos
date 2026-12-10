// T129 · Cierre del día (RF-038, RF-042 a RF-045, RN-17, RN-19, CP-11, CP-17, CP-18): lista de
// verificación, cadena de firmas con huella, invalidación por cambios, aprobación con la liquidación
// definitiva y los PDF, bloqueo de la jornada cerrada, reapertura con v2 y deltas, y la excepción del
// administrador que firma dos etapas.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AprobacionRespuesta,
  EstadoCierreRespuesta,
  JornadaHistorial,
  VerificacionCierre,
} from '@malibu/contratos';
import {
  CLAVE_PRUEBA,
  cargarSemillas,
  conSesion,
  type Entorno,
  levantarEntorno,
} from '../apoyo/entorno.js';
import { arqueo, medios, type Medios, sembrarEjemplo3, tanqueo } from '../apoyo/cierre.js';
import {
  abrirJornada,
  type Flota,
  planes,
  type Planes,
  prepararFlota,
  type Sesion,
} from '../apoyo/operacion.js';

let e: Entorno;
let adm: Sesion;
let sec: Sesion;
let f: Flota;
let p: Planes;
let m: Medios;
let jornadaId: string;
let tanqueoId: string;
let otrosPlaya: number;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 1);
  p = await planes(e);
  m = await medios(e);
  jornadaId = await abrirJornada(e, f);
  ({ tanqueoId } = await sembrarEjemplo3(e, f, p, m, sec, jornadaId));
  otrosPlaya = (
    await e.db.query<{ id: number }>(
      `SELECT id FROM alquiler.tipo_gasto WHERE codigo = 'otros_playa'`,
    )
  ).rows[0]!.id;
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const http = () => e.http();
const ruta = (r: string) => `/api/v1/jornadas/${jornadaId}${r}`;
const verificacion = async (s: Sesion) => {
  const r = await http().get(ruta('/cierre/verificacion')).set(s.auth);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return VerificacionCierre.parse(r.body);
};
const iniciar = async (s: Sesion) => {
  const v = await verificacion(s);
  return http().post(ruta('/cierre/iniciar')).set(s.auth).send({ version: v.jornada.version });
};
const firmar = async (
  s: Sesion,
  etapa: 'revision_jefe' | 'conciliacion',
  extra: Record<string, unknown> = {},
) => {
  const v = await verificacion(s);
  return http()
    .post(ruta('/cierre/firmas'))
    .set(s.auth)
    .send({
      etapa,
      credencial: { contrasena: CLAVE_PRUEBA },
      hash_resumen: v.hash_resumen,
      ...extra,
    });
};
const aprobar = async (s: Sesion) => {
  const v = await verificacion(s);
  return http()
    .post(ruta('/cierre/aprobar'))
    .set(s.auth)
    .send({ contrasena: CLAVE_PRUEBA, hash_resumen: v.hash_resumen, comentario: 'Aprobado' });
};
const estado = async () =>
  (
    await e.db.query(`SELECT estado, version_liquidacion FROM alquiler.jornada WHERE id = $1`, [
      jornadaId,
    ])
  ).rows[0] as { estado: string; version_liquidacion: number };
const gasto = (valor: string) =>
  http().post('/api/v1/gastos').set(f.planillero.auth).send({
    id: randomUUID(),
    tipo_gasto_id: otrosPlaya,
    moto_id: f.motos[0]!.id,
    valor,
    descripcion: 'Gasto tardío del día',
    medio_pago_id: m.efectivo,
  });

describe('verificación previa (RF-042)', () => {
  it('un servicio en el agua bloquea iniciar el cierre con el nombre de la moto', async () => {
    const v = await http()
      .post('/api/v1/servicios')
      .set(f.jefe.auth)
      .send({ id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: p.de15 });
    await http().post('/api/v1/pagos').set(f.jefe.auth).send({
      id: randomUUID(),
      servicio_id: v.body.id,
      concepto: 'plan',
      medio_pago_id: m.efectivo,
      valor: '120000',
    });
    const s = await http().get(`/api/v1/servicios/${v.body.id}`).set(f.jefe.auth);
    const sal = await http()
      .post(`/api/v1/servicios/${v.body.id}/salida`)
      .set(f.jefe.auth)
      .send({ version: s.body.version });
    expect(sal.status).toBe(200);

    const ver = await verificacion(sec);
    expect(ver.acciones.iniciar).toBe(false);
    const punto = ver.bloqueantes.find((b) => b.codigo === 'SERVICIOS_EN_AGUA')!;
    expect(punto.mensaje).toBe(`1 servicio en el agua: ${f.motos[0]!.nombre}`);
    const r = await iniciar(sec);
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('PRECONDICIONES_CIERRE');

    // Llega y se anula para seguir con el ejemplo 3 (la anulación anula también el cobro).
    const lle = await http()
      .post(`/api/v1/servicios/${v.body.id}/llegada`)
      .set(f.jefe.auth)
      .send({ version: sal.body.version });
    expect(lle.status).toBe(200);
    const anular = await http()
      .post(`/api/v1/servicios/${v.body.id}/anular`)
      .set(adm.auth)
      .send({ version: lle.body.version, motivo: 'Servicio de prueba que no se realizó' });
    expect(anular.status, JSON.stringify(anular.body)).toBe(200);
    // La anulación deja la novedad de devolución del cobro: la resuelve el jefe de playa.
    const dev = await e.db.query<{ id: string }>(
      `SELECT id FROM alquiler.novedad WHERE servicio_id = $1 AND estado = 'reportada'`,
      [v.body.id],
    );
    for (const n of dev.rows) {
      const r = await http()
        .post(`/api/v1/novedades/${n.id}/resolver`)
        .set(f.jefe.auth)
        .send({ decision: 'aprobar', comentario: 'Se devolvió el dinero al cliente' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
  });

  it('el jefe de playa no inicia el cierre; la secretaria sí, con la versión vigente', async () => {
    const jefe = await iniciar(f.jefe);
    expect(jefe.status).toBe(403);
    const vieja = await http().post(ruta('/cierre/iniciar')).set(sec.auth).send({ version: 1 });
    expect(vieja.status).toBe(409);
    const r = await iniciar(sec);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(EstadoCierreRespuesta.parse(r.body).estado).toBe('en_cierre');
    // La operación ya no admite ventas.
    const venta = await http()
      .post('/api/v1/servicios')
      .set(f.jefe.auth)
      .send({ id: randomUUID(), moto_id: f.motos[0]!.id, plan_tarifa_id: p.de15 });
    expect(venta.status).toBe(409);
  });
});

describe('cadena de firmas (RF-043, CP-17)', () => {
  it('rechaza la firma fuera de orden y la de otro rol', async () => {
    const conciliar = await firmar(sec, 'conciliacion');
    expect(conciliar.status).toBe(409);
    expect(conciliar.body.codigo).toBe('FIRMA_FUERA_DE_ORDEN');
    const secRevisa = await firmar(sec, 'revision_jefe');
    expect(secRevisa.status).toBe(403);
  });

  it('una contraseña errada responde 401 y queda en los eventos de seguridad', async () => {
    const v = await verificacion(f.jefe);
    const r = await http()
      .post(ruta('/cierre/firmas'))
      .set(f.jefe.auth)
      .send({
        etapa: 'revision_jefe',
        credencial: { contrasena: 'otra' },
        hash_resumen: v.hash_resumen,
      });
    expect(r.status).toBe(401);
    expect(r.body.codigo).toBe('CREDENCIAL_INCORRECTA');
    const ev = await e.db.query(
      `SELECT 1 FROM auditoria.evento_seguridad WHERE tipo = 'firma_fallida' AND usuario_id = $1`,
      [f.jefe.id],
    );
    expect(ev.rowCount).toBe(1);
  });

  it('una huella desactualizada se rechaza', async () => {
    const r = await firmar(f.jefe, 'revision_jefe', { hash_resumen: '0'.repeat(64) });
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('RESUMEN_DESACTUALIZADO');
  });

  it('el jefe firma la revisión y la jornada queda «revisada»', async () => {
    const r = await firmar(f.jefe, 'revision_jefe', { comentario: 'Tiempos y tanqueos revisados' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.estado).toBe('revisada');
    const v = await verificacion(sec);
    expect(v.firmas).toHaveLength(1);
    expect(v.firmas[0]).toMatchObject({ etapa: 'revision_jefe', excepcion: false });
    expect(v.siguiente_etapa).toBe('conciliacion');
  });

  it('CP-17: un gasto nuevo invalida la firma del jefe y la jornada vuelve a «en cierre»', async () => {
    const g = await gasto('5000');
    expect(g.status, JSON.stringify(g.body)).toBe(201);
    expect((await estado()).estado).toBe('en_cierre');
    const firmas = await e.db.query(
      `SELECT vigente, invalidada_motivo FROM alquiler.firma_jornada WHERE jornada_id = $1`,
      [jornadaId],
    );
    expect(firmas.rows).toEqual([
      { vigente: false, invalidada_motivo: 'Cambio de datos posterior a la firma' },
    ]);
    const aviso = await e.db.query(
      `SELECT 1 FROM alquiler.notificacion WHERE usuario_id = $1 AND tipo = 'firma_cierre_invalidada'`,
      [f.jefe.id],
    );
    expect(aviso.rowCount).toBe(1);
    // Se anula para no alterar la caja del ejemplo y el jefe firma de nuevo.
    const anular = await http()
      .post(`/api/v1/gastos/${g.body.id}/anular`)
      .set(adm.auth)
      .send({ motivo: 'Gasto registrado por error en la prueba' });
    expect(anular.status, JSON.stringify(anular.body)).toBe(200);
    expect((await firmar(f.jefe, 'revision_jefe')).status).toBe(200);
  });

  it('sin arqueo la secretaria no puede conciliar', async () => {
    const v = await verificacion(sec);
    expect(v.bloqueantes.map((b) => b.codigo)).toContain('ARQUEO_INCOMPLETO');
    expect(v.acciones.firmar).toBeNull();
    const r = await firmar(sec, 'conciliacion');
    expect(r.status).toBe(422);
  });

  it('en «revisada», el arqueo no invalida la revisión; la secretaria concilia', async () => {
    expect(
      (
        await arqueo(e, sec, jornadaId, m, {
          efectivo: '677000',
          nequi: '150000',
          datafono: '120000',
        })
      ).status,
    ).toBe(200);
    expect((await estado()).estado).toBe('revisada');
    const v = await verificacion(sec);
    expect(v.acciones.firmar).toBe('conciliacion');
    expect(v.resumen_final).toMatchObject({ control_caja: true, total_recaudado: '947000.00' });
    const r = await firmar(sec, 'conciliacion');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.estado).toBe('conciliada');
  });

  it('cualquier firmante devuelve con motivo; solo el administrador devuelve a operación', async () => {
    const jefe = await http()
      .post(ruta('/cierre/devolver'))
      .set(f.jefe.auth)
      .send({ destino: 'abierta', motivo: 'Falta un servicio por registrar' });
    expect(jefe.status).toBe(403);
    const r = await http()
      .post(ruta('/cierre/devolver'))
      .set(f.jefe.auth)
      .send({ destino: 'en_cierre', motivo: 'Revisar de nuevo los tiempos' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.estado).toBe('en_cierre');
    expect((await firmar(f.jefe, 'revision_jefe')).status).toBe(200);
    expect((await firmar(sec, 'conciliacion')).status).toBe(200);
  });
});

describe('aprobación y bloqueo (RF-033, RF-044, RF-045, CP-11)', () => {
  it('el administrador aprueba: liquidación v1, servicios liquidados, jornada cerrada y PDF', async () => {
    const r = await aprobar(adm);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const a = AprobacionRespuesta.parse(r.body);
    expect(a).toMatchObject({ version: 1, jornada: { estado: 'cerrada' } });
    expect(await estado()).toEqual({ estado: 'cerrada', version_liquidacion: 1 });
    const s = await e.db.query(
      `SELECT DISTINCT estado FROM alquiler.servicio WHERE jornada_id = $1 AND estado <> 'anulado'`,
      [jornadaId],
    );
    expect(s.rows).toEqual([{ estado: 'liquidado' }]);
    const lineas = await e.db.query<{ total: string }>(
      `SELECT sum(valor)::text AS total FROM alquiler.liquidacion_beneficiario
       WHERE jornada_id = $1 AND version = 1 AND vigente`,
      [jornadaId],
    );
    expect(lineas.rows[0]!.total).toBe('972000.00');
    // Firmas vigentes de la v1: las tres etapas, aunque hubo devoluciones.
    const v = await verificacion(adm);
    expect(v.firmas.map((x) => x.etapa)).toEqual(['revision_jefe', 'conciliacion', 'aprobacion']);
    expect(v.pdf_listo).toBe(true);
    const html = e.pdf.paginas.join('\n');
    expect(html).toContain('Cierre diario');
    expect(html).toContain(f.motos[0]!.nombre);
    expect(a.pdf.duenos).toHaveLength(1);
    // El reporte del dueño muestra el aporte del día de su moto al fondo común y el saldo (P-K).
    expect(html).toContain('Fondo de mantenimiento');
    expect(html).toContain('Saldo de la bolsa común de la flota');
  });

  it('descarga los PDF con el alcance de cada rol', async () => {
    const cierre = await http()
      .get(ruta('/reportes/cierre.pdf'))
      .set(sec.auth)
      .buffer(true)
      .parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (c: Buffer) => partes.push(c));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      });
    expect(cierre.status).toBe(200);
    expect(cierre.headers['content-type']).toContain('application/pdf');
    expect(
      Buffer.from(cierre.body as Buffer)
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
    const mot = await http().get(ruta('/reportes/cierre.pdf')).set(f.motoristas[0]!.auth);
    expect(mot.status).toBe(403);
    const duenoId = (
      await e.db.query(`SELECT dueno_id FROM alquiler.moto WHERE id = $1`, [f.motos[0]!.id])
    ).rows[0]!.dueno_id as string;
    const dueno = await http()
      .get(ruta(`/reportes/duenos/${duenoId}.pdf`))
      .set(adm.auth);
    expect(dueno.status).toBe(200);
  });

  it('CP-11: la jornada cerrada no acepta cambios por la API ni por SQL', async () => {
    const g = await http().post(`/api/v1/gastos`).set(f.planillero.auth).send({
      id: randomUUID(),
      tipo_gasto_id: otrosPlaya,
      moto_id: f.motos[0]!.id,
      valor: '1000',
      descripcion: 'Intento tras el cierre',
      medio_pago_id: m.efectivo,
    });
    expect(g.status).toBe(409);
    await expect(
      e.db.query(`UPDATE alquiler.pago SET valor = valor WHERE jornada_id = $1`, [jornadaId]),
    ).rejects.toMatchObject({ code: 'P0001' });
    const arq = await arqueo(e, sec, jornadaId, m, { efectivo: '1', nequi: '1', datafono: '1' });
    expect(arq.status).toBe(409);
  });

  it('O-19 lista la jornada con sus cifras y quién la cerró', async () => {
    const r = await http().get('/api/v1/jornadas').set(adm.auth);
    expect(r.status).toBe(200);
    const j = JornadaHistorial.parse(r.body.datos.find((x: { id: string }) => x.id === jornadaId));
    expect(j).toMatchObject({ servicios: 3, vendido: '672000.00', diferencia_caja: '0.00' });
    expect(j.cerrada_por).toBe(`Usuario ${adm.usuario}`);
  });
});

describe('reapertura y versión 2 (RF-038, RN-19, CP-18)', () => {
  it('solo el administrador, con su contraseña y motivo de 30 caracteres', async () => {
    const cuerpo = {
      motivo: 'Corregir el tanqueo de ESCORPION II: fueron 7 galones',
      contrasena: CLAVE_PRUEBA,
    };
    expect((await http().post(ruta('/reabrir')).set(sec.auth).send(cuerpo)).status).toBe(403);
    const corto = await http()
      .post(ruta('/reabrir'))
      .set(adm.auth)
      .send({ ...cuerpo, motivo: 'Corto' });
    expect(corto.status).toBe(400);
    const clave = await http()
      .post(ruta('/reabrir'))
      .set(adm.auth)
      .send({ ...cuerpo, contrasena: 'x' });
    expect(clave.status).toBe(401);
    const r = await http().post(ruta('/reabrir')).set(adm.auth).send(cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ estado: 'en_cierre', version_liquidacion: 1 });
    const viejas = await e.db.query(
      `SELECT count(*)::int AS n FROM alquiler.liquidacion_beneficiario WHERE jornada_id = $1 AND version = 1 AND vigente`,
      [jornadaId],
    );
    expect(viejas.rows[0]!.n).toBe(0);
    const s = await e.db.query(
      `SELECT DISTINCT estado FROM alquiler.servicio WHERE jornada_id = $1 AND estado <> 'anulado'`,
      [jornadaId],
    );
    expect(s.rows).toEqual([{ estado: 'finalizado' }]);
  });

  it('CP-18: corregir 8 → 7 galones y volver a aprobar da la v2 con los deltas', async () => {
    const op = await http()
      .post(ruta('/cierre/devolver'))
      .set(adm.auth)
      .send({ destino: 'abierta', motivo: 'Corregir el tanqueo del día' });
    expect(op.status, JSON.stringify(op.body)).toBe(200);
    const an = await http()
      .post(`/api/v1/tanqueos/${tanqueoId}/anular`)
      .set(adm.auth)
      .send({ motivo: 'Fueron 7 galones, no 8' });
    expect(an.status, JSON.stringify(an.body)).toBe(200);
    await tanqueo(e, f, '7');
    expect((await iniciar(sec)).status).toBe(200);
    expect((await firmar(f.jefe, 'revision_jefe')).status).toBe(200);
    expect((await firmar(sec, 'conciliacion')).status).toBe(200);
    const r = await aprobar(adm);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.version).toBe(2);

    const d = await e.db.query<{ tipo: string; delta: string }>(
      `SELECT tipo::text, sum(delta_version_anterior)::text AS delta
       FROM alquiler.liquidacion_beneficiario WHERE jornada_id = $1 AND version = 2
       GROUP BY tipo`,
      [jornadaId],
    );
    const delta = Object.fromEntries(d.rows.map((x) => [x.tipo, x.delta]));
    expect(delta).toMatchObject({
      motorista: '3150.00',
      fondo_mantenimiento: '350.00',
      dueno: '14000.00',
      costos_operacion: '-16500.00',
      diferencia_gasolina: '-1000.00',
    });
    expect(d.rows.reduce((t, x) => t + Number(x.delta), 0)).toBe(0);
    // La v1 sigue consultable.
    const v1 = await http().get(ruta('/liquidacion?version=1')).set(adm.auth);
    expect(v1.status).toBe(200);
    expect(v1.body).toMatchObject({ version: 1, vigente: false });
  });
});

describe('excepción del administrador (RF-043)', () => {
  it('sin otra secretaria activa, el administrador concilia y aprueba, y queda marcado', async () => {
    const cuerpo = {
      motivo: 'Revisión de la excepción de firmas del administrador',
      contrasena: CLAVE_PRUEBA,
    };
    expect((await http().post(ruta('/reabrir')).set(adm.auth).send(cuerpo)).status).toBe(200);
    expect((await firmar(f.jefe, 'revision_jefe')).status).toBe(200);
    // Con la secretaria activa, el administrador no concilia.
    expect((await firmar(adm, 'conciliacion')).status).toBe(403);
    await e.db.query(`UPDATE alquiler.usuario SET activo = false WHERE rol = 'secretaria'`);
    try {
      const c = await firmar(adm, 'conciliacion');
      expect(c.status, JSON.stringify(c.body)).toBe(200);
      // Con otro administrador activo, el mismo no firma dos etapas.
      const otro = await conSesion(e, 'administrador');
      const mismo = await aprobar(adm);
      expect(mismo.status).toBe(409);
      expect(mismo.body.codigo).toBe('MISMO_FIRMANTE');
      const v = await verificacion(adm);
      expect(v.firmas.find((x) => x.etapa === 'conciliacion')!.excepcion).toBe(true);
      const ev = await e.db.query(
        `SELECT 1 FROM auditoria.evento_seguridad WHERE tipo = 'firma_excepcion' AND usuario_id = $1`,
        [adm.id],
      );
      expect(ev.rowCount).toBe(1);
      expect((await aprobar(otro)).status).toBe(200);
      expect(await estado()).toEqual({ estado: 'cerrada', version_liquidacion: 3 });
    } finally {
      await e.db.query(`UPDATE alquiler.usuario SET activo = true WHERE rol = 'secretaria'`);
    }
  });
});
