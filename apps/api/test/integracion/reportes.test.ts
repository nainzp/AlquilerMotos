// T155 · Reportes (RF-046, RF-048 a RF-050, RNF-04, CP-14): la pantalla, el Excel del resumen y los PDF
// tienen las mismas cifras; lo preliminar va marcado; los reportes por rango suman las definitivas
// vigentes, pasan a segundo plano si tardan y solo los ve quien los pidió; y el enlace del dueño.
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EnlaceDueno,
  HistorialExportaciones,
  LiquidacionJornada,
  type LiquidacionMoto,
  Tablero,
  TrabajoReporte,
} from '@malibu/contratos';
import { FILA_CABECERA } from '../../src/modulos/reportes/hojas.js';
import { TrabajosReporte } from '../../src/modulos/reportes/trabajos-reporte.service.js';
import { binario, cerrarJornada, medios, type Medios, sembrarEjemplo3 } from '../apoyo/cierre.js';
import {
  cargarSemillas,
  conSesion,
  type Entorno,
  fechaLocal,
  levantarEntorno,
} from '../apoyo/entorno.js';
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
let m: Medios;
let jornadaId: string;
let duenoId: string;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
  f = await prepararFlota(e, 1);
  m = await medios(e);
  jornadaId = await abrirJornada(e, f);
  await sembrarEjemplo3(e, f, await planes(e), m, sec, jornadaId);
  const { rows } = await e.db.query<{ dueno_id: string }>(
    `SELECT dueno_id FROM alquiler.moto WHERE id = $1`,
    [f.motos[0]!.id],
  );
  duenoId = rows[0]!.dueno_id;
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const hoy = fechaLocal();
const ruta = (r: string) => `/api/v1/jornadas/${jornadaId}${r}`;
const descargar = (r: string, s: Sesion = sec) =>
  e.http().get(r).set(s.auth).buffer(true).parse(binario);
const pedir = (tipo: string, cuerpo: Record<string, unknown> = {}, s: Sesion = sec) =>
  e
    .http()
    .post(`/api/v1/reportes/${tipo}`)
    .set(s.auth)
    .send({ desde: hoy, hasta: hoy, formato: 'xlsx', ...cuerpo });
const pedirArchivo = (tipo: string, cuerpo: Record<string, unknown> = {}) =>
  pedir(tipo, cuerpo).buffer(true).parse(binario);
const liquidacion = async () =>
  LiquidacionJornada.parse((await e.http().get(ruta('/liquidacion')).set(sec.auth)).body);

async function libro(bytes: unknown): Promise<ExcelJS.Workbook> {
  const l = new ExcelJS.Workbook();
  await l.xlsx.load(bytes as never);
  return l;
}

/** Valor de la columna `titulo` en la fila cuya primera celda es `rotulo`. */
function celda(l: ExcelJS.Workbook, hoja: string, rotulo: string, titulo: string) {
  const h = l.getWorksheet(hoja)!;
  const titulos = (h.getRow(FILA_CABECERA).values as unknown[]).map(String);
  const columna = titulos.indexOf(titulo);
  expect(columna, `${hoja}: ${titulo}`).toBeGreaterThan(0);
  for (let n = FILA_CABECERA + 1; n <= h.rowCount; n++) {
    if (h.getCell(n, 1).value !== rotulo) continue;
    const v = h.getCell(n, columna).value;
    // ExcelJS no guarda el resultado de una fórmula cuando es 0.
    return typeof v === 'object' && v !== null && 'formula' in v ? (v.result ?? 0) : v;
  }
  throw new Error(`${hoja}: no hay una fila «${rotulo}»`);
}

/** El PDF «como texto»: el HTML que se imprime, sin estilos ni etiquetas. */
const textoPdf = (html: string) =>
  html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, '|');
const enPesos = (v: string) => `$${String(Number(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

const COLUMNAS: [keyof LiquidacionMoto, string][] = [
  ['valor_venta', 'Venta'],
  ['ingreso_empresa', 'Empresa'],
  ['neto', 'Neto'],
  ['gasolina', 'Gasolina'],
  ['otros_playa', 'Otros gastos'],
  ['planillera', 'Planillera'],
  ['almuerzo', 'Almuerzo'],
  ['base_calculo', 'Base'],
  ['motorista', 'Motorista'],
  ['mantenimiento', 'Mantenimiento'],
  ['motorista_neto', 'Motorista neto'],
  ['ingreso_dueno', 'Ingreso dueño'],
];

describe('tablero (RF-046)', () => {
  it('muestra las cifras de la jornada en curso', async () => {
    const r = await e.http().get('/api/v1/tablero').set(f.jefe.auth);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const t = Tablero.parse(r.body);
    expect(t.jornada).toMatchObject({ id: jornadaId, estado: 'abierta' });
    expect(t.kpis).toMatchObject({
      ventas: '672000.00',
      cobrado: '672000.00',
      servicios: 3,
      caja: 'sin_arqueo',
    });
    expect(t.ventas_por_moto).toEqual([{ moto: f.motos[0], servicios: 3, valor: '672000.00' }]);
    // El efectivo incluye los $300.000 del dron recaudados en caja.
    expect(t.medios_pago.map((x) => [x.id, x.valor])).toEqual(
      expect.arrayContaining([
        [m.efectivo, '702000.00'],
        [m.nequi, '150000.00'],
        [m.datafono, '129600.00'],
      ]),
    );
    expect(t.actividad).toHaveLength(10);
    const horas = t.actividad.map((x) => Date.parse(x.en));
    expect(horas).toEqual([...horas].sort((a, b) => b - a));
  });

  it('un tanqueo por aprobar aparece en las alertas y avisa al jefe de playa', async () => {
    const id = randomUUID();
    const t = await e
      .http()
      .post('/api/v1/tanqueos')
      .set(f.planillero.auth)
      .send({ id, moto_id: f.motos[0]!.id, galones: '1' });
    expect(t.status).toBe(201);
    const tablero = Tablero.parse((await e.http().get('/api/v1/tablero').set(sec.auth)).body);
    expect(tablero.alertas).toContainEqual(
      expect.objectContaining({
        codigo: 'tanqueos_por_aprobar',
        cantidad: 1,
        detalle: [f.motos[0]!.nombre],
      }),
    );
    const n = await e.http().get('/api/v1/notificaciones').set(f.jefe.auth);
    expect(n.body.datos[0]).toMatchObject({ tipo: 'tanqueo_por_aprobar', leida: false });
    const anular = await e
      .http()
      .post(`/api/v1/tanqueos/${id}/anular`)
      .set(adm.auth)
      .send({ motivo: 'Tanqueo de prueba que no se hizo' });
    expect(anular.status, JSON.stringify(anular.body)).toBe(200);
  });

  it('el motorista, la planillera y el dueño no tienen tablero', async () => {
    const dueno = await conSesion(e, 'dueno');
    for (const s of [f.motoristas[0]!, dueno, f.planillero]) {
      expect((await e.http().get('/api/v1/tablero').set(s.auth)).status).toBe(403);
    }
  });
});

describe('resumen preliminar (RF-049)', () => {
  it('lleva «PRELIMINAR» en el nombre del archivo y en cada hoja', async () => {
    const r = await descargar(ruta('/reportes/resumen.xlsx'), f.jefe);
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toContain(`malibu-sky_resumen_${hoy}_PRELIMINAR.xlsx`);
    const l = await libro(r.body);
    expect(l.worksheets.map((h) => h.name)).toEqual([
      'Planilla',
      'Planilla - Control de tiempo',
      'Planilla - Funcionarios',
      'Planilla - Resumen',
      'Planilla - Resumen final',
      'Liquidación por moto',
      'Servicios',
      'Uso por moto',
      'Pagos por medio',
      'Gastos y tanqueos',
      'Novedades',
      'Dron',
      'Beneficiarios',
      'Resumen final',
    ]);
    for (const h of l.worksheets) expect(String(h.getCell(1, 1).value)).toMatch(/^PRELIMINAR/);
    const pdf = await descargar(ruta('/reportes/resumen.pdf'));
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-disposition']).toContain('_PRELIMINAR.pdf');
    expect(e.pdf.paginas.at(-1)).toContain('PRELIMINAR');
  });

  it('un rango sin jornadas cerradas sale vacío, y con «incluir preliminar» va marcado', async () => {
    const vacio = await libro((await pedirArchivo('ventas-moto-dia')).body);
    expect(vacio.getWorksheet('Por día')!.getCell(FILA_CABECERA + 1, 1).value).toBe(
      'Sin registros',
    );
    const r = await pedirArchivo('ventas-moto-dia', { incluir_preliminar: true });
    expect(r.headers['content-disposition']).toContain('PRELIMINAR');
    expect(celda(await libro(r.body), 'Por moto', 'Total', 'Venta')).toBe(672_000);
  });
});

describe('jornada cerrada', () => {
  beforeAll(() => cerrarJornada(e, jornadaId, m, { jefe: f.jefe, sec, adm }), 60_000);

  it('CP-14: pantalla, Excel y PDF coinciden al peso', async () => {
    const l = await liquidacion();
    expect(l.tipo).toBe('definitiva');
    const moto = l.por_moto[0]!;
    // Ejemplo 3 del SRS (5.8).
    expect(moto).toMatchObject({
      valor_venta: '672000.00',
      gasolina: '140000.00',
      base_calculo: '337600.00',
      motorista: '67520.00',
      ingreso_dueno: '270080.00',
    });

    const r = await descargar(ruta('/reportes/resumen.xlsx'));
    expect(r.headers['content-disposition']).toContain(`malibu-sky_resumen_${hoy}_v1.xlsx`);
    const x = await libro(r.body);
    expect(x.worksheets[0]!.getCell(1, 1).value).toBe('Resumen diario');
    for (const [campo, titulo] of COLUMNAS) {
      const valor = Number(moto[campo]);
      expect(celda(x, 'Liquidación por moto', moto.moto.nombre, titulo), titulo).toBe(valor);
      expect(celda(x, 'Liquidación por moto', 'Total', titulo), titulo).toBe(valor);
    }
    for (const titulo of ['Venta', 'Empresa', 'Motorista', 'Ingreso dueño']) {
      expect(celda(x, 'Liquidación por moto', 'Diferencia', titulo), titulo).toBe(0);
    }
    expect(x.getWorksheet('Liquidación por moto')!.getCell(FILA_CABECERA + 1, 5).numFmt).toBe(
      '"$"#,##0',
    );
    expect(celda(x, 'Servicios', 'Total', 'Total')).toBe(672_000);
    expect(celda(x, 'Beneficiarios', 'Total', 'Valor')).toBe(
      l.beneficiarios.reduce((t, b) => t + Number(b.valor), 0),
    );

    expect((await descargar(ruta('/reportes/resumen.pdf'))).status).toBe(200);
    const resumen = textoPdf(e.pdf.paginas.at(-1)!);
    e.pdf.paginas.length = 0;
    const { rows } = await e.db.query<{ clave_objeto: string }>(
      `DELETE FROM alquiler.archivo WHERE tipo IN ('pdf_cierre', 'pdf_dueno') RETURNING clave_objeto`,
    );
    expect(rows).toHaveLength(2);
    await descargar(ruta('/reportes/cierre.pdf'));
    const cierre = textoPdf(e.pdf.paginas.at(-1)!);
    await descargar(ruta(`/reportes/duenos/${duenoId}.pdf`));
    const dueno = textoPdf(e.pdf.paginas.at(-1)!);
    for (const [campo] of COLUMNAS) {
      const texto = enPesos(moto[campo] as string);
      expect(resumen, `resumen.pdf ${campo}`).toContain(texto);
      expect(cierre, `cierre.pdf ${campo}`).toContain(texto);
      // El del dueño no muestra el pago neto del motorista.
      if (campo !== 'motorista_neto') expect(dueno, `dueño.pdf ${campo}`).toContain(texto);
    }
    // RF-048: el del dueño trae sus servicios y el subtotal.
    expect(dueno).toContain('Subtotal');
  });

  it('RF-050: «Pagos por beneficiario» suma las definitivas vigentes', async () => {
    const r = await pedirArchivo('pagos-beneficiario', { desde: fechaLocal(-20) });
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).not.toContain('PRELIMINAR');
    const { rows } = await e.db.query<{ total: string; duenos: string }>(
      `SELECT sum(valor) AS total, sum(valor) FILTER (WHERE tipo = 'dueno') AS duenos
         FROM alquiler.liquidacion_beneficiario WHERE vigente`,
    );
    const x = await libro(r.body);
    expect(celda(x, 'Detalle', 'Total', 'Valor')).toBe(Number(rows[0]!.total));
    expect(celda(x, 'Por beneficiario', 'Total', 'Total')).toBe(Number(rows[0]!.total));
    const soloDuenos = await pedirArchivo('pagos-beneficiario', { tipo_beneficiario: 'dueno' });
    expect(celda(await libro(soloDuenos.body), 'Detalle', 'Total', 'Valor')).toBe(
      Number(rows[0]!.duenos),
    );
  });

  it('los demás reportes por rango salen con las cifras de la liquidación', async () => {
    const x = async (tipo: string) => libro((await pedirArchivo(tipo)).body);
    expect(celda(await x('ventas-moto-dia'), 'Por moto', 'Total', 'Ingreso dueño')).toBe(270_080);
    expect(celda(await x('ventas-medio'), 'Por medio', 'Total', 'Total')).toBe(981_600);
    expect(celda(await x('fondo-mantenimiento'), 'Por moto', 'Total', 'Aporte en el rango')).toBe(
      6_752,
    );
    expect(celda(await x('gasolina-moto'), 'Por moto', 'Total', 'Galones')).toBe(8);
    const dif = await x('diferencia-gasolina');
    expect(celda(dif, 'Diferencia de gasolina', 'Total', 'Diferencia del día')).toBe(8_000);
    const mot = await x('motoristas');
    expect(celda(mot, 'Por motorista', 'Total', 'Comisión')).toBe(67_520);
    expect(celda(mot, 'Por motorista', 'Total', 'Transferencia')).toBe(60_768);
    for (const tipo of ['novedades', 'descuadres']) {
      const r = await pedirArchivo(tipo, { formato: 'pdf' });
      expect(r.status, tipo).toBe(200);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect(r.headers['content-disposition']).toContain(`malibu-sky_${tipo}_${hoy}_${hoy}.pdf`);
    }
  });

  it('valida el rango y los roles', async () => {
    expect((await pedir('novedades', { hasta: fechaLocal(-1) })).status).toBe(400);
    expect((await pedir('novedades', { desde: fechaLocal(-400) })).status).toBe(400);
    const dueno = await conSesion(e, 'dueno');
    for (const s of [f.jefe, dueno, f.motoristas[0]!]) {
      expect((await pedir('novedades', {}, s)).status).toBe(403);
    }
  });

  it('RNF-04: si tarda más del límite, sigue en segundo plano y avisa a quien lo pidió', async () => {
    const servicio = e.app.get(TrabajosReporte, { strict: false });
    servicio.limiteMs = 0;
    const r = await pedir('pagos-beneficiario');
    servicio.limiteMs = 30_000;
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    const { id } = TrabajoReporte.parse(r.body);
    const consultar = (s: Sesion) => e.http().get(`/api/v1/reportes/trabajos/${id}`).set(s.auth);
    await expect
      .poll(async () => (await consultar(sec)).body.estado, { timeout: 20_000 })
      .toBe('listo');
    const t = TrabajoReporte.parse((await consultar(sec)).body);
    expect(t.nombre).toBe(`malibu-sky_pagos-beneficiario_${hoy}_${hoy}.xlsx`);
    expect(t.url).toBeTruthy();
    expect(await e.almacen.leer(`reportes/${sec.id}/${id}.xlsx`)).toBeTruthy();
    expect((await consultar(adm)).status).toBe(403);
    const n = await e.http().get('/api/v1/notificaciones').set(sec.auth);
    expect(n.body.datos[0]).toMatchObject({ tipo: 'reporte', enlace: '/admin/reportes' });

    const h = HistorialExportaciones.parse(
      (await e.http().get('/api/v1/reportes/exportaciones').set(sec.auth)).body,
    );
    expect(h.trabajos.map((x) => x.id)).toEqual([id]);
    expect(h.exportaciones[0]).toMatchObject({
      reporte: 'pagos-beneficiario',
      formato: 'xlsx',
      desde: hoy,
      hasta: hoy,
    });
  });

  it('RF-048: enlace de 7 días para el dueño, con WhatsApp y sin cifras en el mensaje', async () => {
    await e.db.query(`UPDATE alquiler.dueno SET telefono = '3001234567' WHERE id = $1`, [duenoId]);
    const pedirEnlace = (s: Sesion) =>
      e
        .http()
        .post(ruta(`/reportes/duenos/${duenoId}/enlace`))
        .set(s.auth);
    const r = await pedirEnlace(sec);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const enlace = EnlaceDueno.parse(r.body);
    const dias = (Date.parse(enlace.vence_en) - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.99);
    expect(dias).toBeLessThanOrEqual(7);
    expect(enlace.whatsapp).toMatch(/^https:\/\/wa\.me\/573001234567\?text=/);
    const texto = new URL(enlace.whatsapp).searchParams.get('text')!;
    expect(texto).toContain(enlace.url);
    expect(texto).not.toContain('270.080');
    expect((await pedirEnlace(f.jefe)).status).toBe(403);
    const ev = await e.db.query(
      `SELECT detalle FROM auditoria.evento_seguridad WHERE tipo = 'enlace_compartido'`,
    );
    expect(ev.rowCount).toBe(1);
    expect(JSON.stringify(ev.rows)).not.toContain(enlace.url);
  });
});
