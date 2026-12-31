// El sistema da lo mismo que la planilla de papel del 27 de diciembre (31-dic-2026): corregir la moto de un alquiler
// terminado (RF-075), ajustar el reparto de los costos (RF-076) y los cuadros de la planilla en el resumen (RF-077).
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LiquidacionJornada,
  type RepartoCostosEntrada,
  ServicioDetalle,
  VerificacionCierre,
} from '@malibu/contratos';
import { FILA_CABECERA } from '../../src/modulos/reportes/hojas.js';
import { binario } from '../apoyo/cierre.js';
import { cargarSemillas, conSesion, type Entorno, levantarEntorno } from '../apoyo/entorno.js';
import { abrirJornada, medio, planes, prepararFlota, type Sesion } from '../apoyo/operacion.js';

const MOTOS = ['CELI', 'CHLOE', 'DEMATHIAS', 'DEREK', 'MISS NATALY II'] as const;
type Moto = (typeof MOTOS)[number];

let e: Entorno;
let jefe: Sesion;
let planillero: Sesion;
let adm: Sesion;
let sec: Sesion;
let motorista: Sesion;
let jornadaId: string;
let efectivo: number;
let de15: number;
const id = {} as Record<Moto, string>;
const http = () => e.http();
/** Los tres alquileres que en la prueba del 29 de diciembre quedaron en la moto que no era. */
const malMarcados: string[] = [];

async function alquiler(moto: Moto, medioId = efectivo): Promise<string> {
  const s = randomUUID();
  const enviar = async (ruta: string, cuerpo: object) => {
    const r = await http().post(`/api/v1${ruta}`).set(jefe.auth).send(cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    return r.body as { version: number };
  };
  await enviar('/servicios', { id: s, plan_tarifa_id: de15 });
  await enviar('/pagos', {
    id: randomUUID(),
    servicio_id: s,
    concepto: 'plan',
    medio_pago_id: medioId,
    valor: '120000',
    ...(medioId === efectivo ? {} : { referencia: 'REF-0001' }),
  });
  const { version } = await enviar(`/servicios/${s}/salida`, { version: 2, moto_id: id[moto] });
  await enviar(`/servicios/${s}/llegada`, { version });
  return s;
}

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e, { almuerzo: '15000' });
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  const f = await prepararFlota(e, MOTOS.length);
  ({ jefe, planillero } = f);
  motorista = f.motoristas[0]!;
  for (const [i, nombre] of MOTOS.entries()) {
    id[nombre] = f.motos[i]!.id;
    await e.db.query(`UPDATE alquiler.moto SET nombre = $1 WHERE id = $2`, [nombre, id[nombre]]);
  }
  jornadaId = await abrirJornada(e, { ...f, motoristas: f.motoristas.slice(0, 3) });
  efectivo = await medio(e, 'efectivo');
  const nequi = await medio(e, 'nequi');
  de15 = (await planes(e)).de15;
  // 15 alquileres de 15 minutos: 4, 5, 5 y 1; uno de cada una de las tres primeras quedó en NATALY.
  const bien: [Moto, number][] = [
    ['CELI', 3],
    ['CHLOE', 4],
    ['DEMATHIAS', 4],
    ['MISS NATALY II', 1],
  ];
  for (const [moto, n] of bien) for (let i = 0; i < n; i++) await alquiler(moto);
  malMarcados.push(await alquiler('MISS NATALY II', nequi));
  for (let i = 0; i < 2; i++) malMarcados.push(await alquiler('MISS NATALY II'));
  for (const [moto, galones] of [
    ['CELI', '3'],
    ['CHLOE', '4'],
    ['DEMATHIAS', '4'],
    ['MISS NATALY II', '1'],
  ] as const) {
    const t = await http()
      .post('/api/v1/tanqueos')
      .set(planillero.auth)
      .send({ id: randomUUID(), moto_id: id[moto], galones })
      .expect(201);
    await http().post(`/api/v1/tanqueos/${t.body.id}/aprobar`).set(jefe.auth).expect(200);
  }
  await http()
    .put(`/api/v1/jornadas/${jornadaId}/precio-real-galon`)
    .set(sec.auth)
    .send({ precio: '16230' })
    .expect(200);
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const liquidacion = async (quien = adm) =>
  LiquidacionJornada.parse(
    (await http().get(`/api/v1/jornadas/${jornadaId}/liquidacion`).set(quien.auth).expect(200))
      .body,
  );
const filas = (l: LiquidacionJornada) =>
  l.por_moto
    .filter((m) => m.servicios > 0)
    .map((m) => [
      m.moto.nombre,
      m.minutos_facturados,
      ...[m.valor_venta, m.planillera, m.almuerzo, m.motorista, m.ingreso_dueno].map(Number),
    ]);
const ver = async (s: string) =>
  ServicioDetalle.parse(
    (await http().get(`/api/v1/servicios/${s}`).set(jefe.auth).expect(200)).body,
  );
const corregir = async (
  s: string,
  moto: Moto,
  quien = jefe,
  motivo = 'Quedó marcada otra moto en la salida',
) =>
  http()
    .patch(`/api/v1/servicios/${s}/moto`)
    .set(quien.auth)
    .send({ version: (await ver(s)).version, moto_id: id[moto], motivo });
const repartir = (cuerpo: RepartoCostosEntrada, quien = sec) =>
  http().put(`/api/v1/jornadas/${jornadaId}/reparto-costos`).set(quien.auth).send(cuerpo);
const partes = (valores: Partial<Record<Moto, string>>) =>
  Object.entries(valores).map(([moto, valor]) => ({ moto_id: id[moto as Moto], valor }));
const bloqueantes = async () =>
  VerificacionCierre.parse(
    (
      await http()
        .get(`/api/v1/jornadas/${jornadaId}/cierre/verificacion`)
        .set(sec.auth)
        .expect(200)
    ).body,
  ).bloqueantes.map((b) => b.codigo);

describe('corregir la moto de un alquiler terminado (RF-075)', () => {
  it('lo hacen el jefe de playa y el administrador, con motivo, a otra moto de la jornada', async () => {
    const [s] = malMarcados as [string];
    expect((await corregir(s, 'CELI', planillero)).status).toBe(403);
    expect((await corregir(s, 'CELI', sec)).status).toBe(403);
    expect((await corregir(s, 'CELI', jefe, 'error')).status).toBe(400);
    expect((await corregir(s, 'MISS NATALY II')).body.codigo).toBe('MISMA_MOTO');
    const ajena = await http()
      .patch(`/api/v1/servicios/${s}/moto`)
      .set(jefe.auth)
      .send({
        version: (await ver(s)).version,
        moto_id: randomUUID(),
        motivo: 'Una moto que no trabajó hoy',
      });
    expect(ajena.body.codigo).toBe('MOTO_SIN_JORNADA');
    const vieja = await http()
      .patch(`/api/v1/servicios/${s}/moto`)
      .set(jefe.auth)
      .send({ version: 1, moto_id: id.CELI, motivo: 'Con una versión anterior' });
    expect(vieja.body.codigo).toBe('VERSION_DESACTUALIZADA');
  });

  it('no aplica antes de la llegada', async () => {
    const s = randomUUID();
    await http()
      .post('/api/v1/servicios')
      .set(jefe.auth)
      .send({ id: s, plan_tarifa_id: de15, es_reserva: true })
      .expect(201);
    expect((await corregir(s, 'CELI')).body.codigo).toBe('ESTADO_INVALIDO');
    await http()
      .post(`/api/v1/servicios/${s}/retirar`)
      .set(jefe.auth)
      .send({ version: (await ver(s)).version, motivo: 'El cliente no llegó a tiempo' })
      .expect(200);
  });

  it('la venta y los minutos pasan a la moto correcta y queda en la auditoría', async () => {
    const novedad = await http()
      .post('/api/v1/novedades')
      .set(jefe.auth)
      .send({
        id: randomUUID(),
        tipo_novedad_id: (
          await e.db.query(`SELECT id FROM alquiler.tipo_novedad WHERE codigo = 'otra' LIMIT 1`)
        ).rows[0]?.id,
        servicio_id: malMarcados[0],
        descripcion: 'El cliente pidió un chaleco más grande',
      });
    const destinos: Moto[] = ['CELI', 'CHLOE', 'DEMATHIAS'];
    for (const [i, moto] of destinos.entries()) {
      const r = await corregir(malMarcados[i]!, moto, i === 0 ? adm : jefe);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ moto: { id: id[moto] }, estado: 'finalizado', saldo: '0.00' });
    }
    if (novedad.status === 201) {
      const { rows } = await e.db.query(`SELECT moto_id FROM alquiler.novedad WHERE id = $1`, [
        novedad.body.id,
      ]);
      expect(rows[0].moto_id).toBe(id.CELI);
      await e.db.query(`DELETE FROM alquiler.novedad WHERE id = $1`, [novedad.body.id]);
    }
    const s = await ver(malMarcados[0]!);
    expect(s.auditoria.some((a) => a.motivo === 'Quedó marcada otra moto en la salida')).toBe(true);
  });
});

describe('reparto como en la planilla (RN-28)', () => {
  it('la planilla del 27 de diciembre sale igual, moto por moto', async () => {
    const l = await liquidacion();
    expect(filas(l)).toEqual([
      ['CELI', 60, 480000, 15000, 15000, 60300, 241200],
      ['CHLOE', 75, 600000, 15000, 15000, 76000, 304000],
      ['DEMATHIAS', 75, 600000, 10000, 15000, 77000, 308000],
      ['MISS NATALY II', 15, 120000, 10000, 0, 13700, 54800],
    ]);
    expect(l.resumen_final).toMatchObject({
      total_vendido: '1800000.00',
      pago_planillera: '50000.00',
      ingreso_duenos: '908000.00',
      diferencia_gasolina: '15240.00',
      fondo_mantenimiento: '22700.00',
    });
    expect(l.repartos!.planillera).toMatchObject({ total: '50000.00', estado: 'propuesto' });
    expect(l.repartos!.planillera!.por_moto.find((p) => p.moto.id === id.DEREK)).toMatchObject({
      activa: false,
      valor: '0.00',
    });
  });

  it('la oficina lo ajusta sin cambiar el total; los demás no', async () => {
    const nuevo = partes({
      CELI: '10000',
      CHLOE: '15000',
      DEMATHIAS: '15000',
      'MISS NATALY II': '10000',
    });
    expect((await repartir({ planillera: nuevo }, planillero)).status).toBe(403);
    expect((await repartir({ planillera: nuevo }, motorista)).status).toBe(403);
    expect((await repartir({})).status).toBe(400);
    const corto = await repartir({ planillera: partes({ CELI: '10000' }) });
    expect(corto.status).toBe(422);
    expect(corto.body.mensaje).toBe(
      'El reparto de la planillera suma $10.000 y debe sumar $50.000',
    );
    const quieta = await repartir({ planillera: partes({ CELI: '40000', DEREK: '10000' }) });
    expect(quieta.body.mensaje).toContain('DEREK no trabajó');
    const ajena = await repartir({ planillera: [{ moto_id: randomUUID(), valor: '50000' }] });
    expect(ajena.status).toBe(422);

    const r = await repartir({ planillera: nuevo });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const l = LiquidacionJornada.parse(r.body);
    expect(filas(l).map((x) => [x[3], x[4]])).toEqual([
      [10000, 15000],
      [15000, 15000],
      [15000, 15000],
      [10000, 0],
    ]);
    expect(l.repartos!.planillera!.estado).toBe('ajustado');
    expect(l.repartos!.almuerzo!.estado).toBe('propuesto');
    expect(l.resumen_final!.ingreso_duenos).toBe('908000.00');
    expect(await bloqueantes()).not.toContain('REPARTO_POR_REVISAR');
  });

  it('si después cambia el día y ya no cuadra, no se puede cerrar hasta revisarlo', async () => {
    const extra = await alquiler('DEREK');
    // 240 minutos: ahora son $50.000 entre cinco motos, y el ajuste todavía suma.
    expect((await liquidacion()).repartos!.planillera!.estado).toBe('ajustado');
    await alquiler('DEREK');
    const l = await liquidacion();
    expect(l.repartos!.planillera).toMatchObject({ estado: 'vencido', total: '57500.00' });
    expect(l.advertencias.map((a) => a.codigo)).toContain('REPARTO_POR_REVISAR');
    expect(await bloqueantes()).toContain('REPARTO_POR_REVISAR');

    const propuesto = await repartir({ planillera: null }, jefe);
    expect(propuesto.body.repartos.planillera.estado).toBe('propuesto');
    expect(await bloqueantes()).not.toContain('REPARTO_POR_REVISAR');
    // Guardar lo mismo que se propone no es un ajuste.
    const igual = await repartir({
      planillera: propuesto.body.repartos.planillera.por_moto.map(
        (p: { moto: { id: string }; propuesto: string }) => ({
          moto_id: p.moto.id,
          valor: String(Number(p.propuesto)),
        }),
      ),
    });
    expect(igual.body.repartos.planillera.estado).toBe('propuesto');
    expect(extra).toBeTruthy();
  });

  it('cambiar el reparto deja sin efecto las firmas del cierre', async () => {
    await e.db.query(`UPDATE alquiler.jornada SET estado = 'revisada' WHERE id = $1`, [jornadaId]);
    await repartir({
      almuerzo: partes({ CELI: '45000' }),
    }).expect(200);
    const { rows } = await e.db.query(`SELECT estado FROM alquiler.jornada WHERE id = $1`, [
      jornadaId,
    ]);
    expect(rows[0].estado).toBe('en_cierre');
    // Con el cierre iniciado, la moto ya no se corrige.
    expect((await corregir(malMarcados[0]!, 'CHLOE')).body.codigo).toBe('JORNADA_NO_ABIERTA');
    await repartir({ almuerzo: null }).expect(200);
  });
});

describe('cuadros de la planilla en el resumen diario (RF-077)', () => {
  it('trae los mismos renglones del papel y la caja suma la venta', async () => {
    const l = await liquidacion();
    const r = await http()
      .get(`/api/v1/jornadas/${jornadaId}/reportes/resumen.xlsx`)
      .set(sec.auth)
      .buffer(true)
      .parse(binario);
    const x = new ExcelJS.Workbook();
    await x.xlsx.load(r.body as never);
    const tabla = (hoja: string) => {
      const h = x.getWorksheet(hoja)!;
      const datos: unknown[][] = [];
      for (let n = FILA_CABECERA; n <= h.rowCount; n++) {
        const v = (h.getRow(n).values as unknown[]).slice(1);
        datos.push(
          v.map((c) =>
            c && typeof c === 'object' && 'formula' in c
              ? ((c as { result?: number }).result ?? 0)
              : c,
          ),
        );
      }
      return datos;
    };
    const planilla = tabla('Planilla');
    expect(planilla[0]).toEqual([
      'Moto',
      'Minutos',
      'Valor venta',
      'Ingreso empresa (20 %)',
      'Neto valor de venta',
      'Galones',
      'Costo gasolina',
      'Otros gastos playa',
      'Planillera',
      'Almuerzo',
      'Motorista (20 %)',
      'Ingreso dueño',
    ]);
    expect(planilla[1]!.slice(0, 7)).toEqual(['CELI', 60, 480000, 96000, 384000, 3, 52500]);
    const caja = Object.fromEntries(tabla('Planilla - Resumen').map((f) => [f[0], f[1]]));
    // 17 alquileres: uno por Nequi y los demás en efectivo, menos los tres almuerzos.
    expect(caja).toMatchObject({
      Efectivo: 16 * 120000 - 45000,
      Almuerzo: 45000,
      Nequi: 120000,
      Total: 17 * 120000,
    });
    expect(Number(l.resumen_final!.total_vendido)).toBe(17 * 120000);
    expect(tabla('Planilla - Resumen final').map((f) => f[0])).toEqual([
      'Resumen final',
      'Ingreso dueño',
      'Ingreso empresa (20 %)',
      'Diferencia gasolina',
      'Dron',
      'Ahorro empleados',
      '10 % mantenimiento',
      'Total',
    ]);
    expect(tabla('Planilla - Funcionarios')).toHaveLength(5);
    expect(tabla('Planilla - Control de tiempo')).toHaveLength(MOTOS.length + 2);
  });
});
