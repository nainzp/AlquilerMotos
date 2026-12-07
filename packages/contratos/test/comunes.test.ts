// Esquemas comunes y snapshot (T026, T027).
import { describe, expect, it } from 'vitest';
import {
  ConsultaPaginada,
  ErrorApi,
  Instante,
  Monto,
  Paginado,
  Pct,
  SnapshotJornada,
  Uuid,
} from '../src/index.js';

describe('esquemas comunes', () => {
  it('Monto: texto decimal con hasta dos decimales', () => {
    for (const ok of ['0', '400000.00', '-46500', '16.5'])
      expect(Monto.safeParse(ok).success).toBe(true);
    for (const malo of ['', '1,5', '1e3', '10.123', ' 1'])
      expect(Monto.safeParse(malo).success).toBe(false);
  });

  it('Pct: entre 0 y 100', () => {
    for (const ok of ['0', '20', '25.5', '100', '100.00'])
      expect(Pct.safeParse(ok).success).toBe(true);
    for (const malo of ['100.01', '101', '-1', '1000'])
      expect(Pct.safeParse(malo).success).toBe(false);
  });

  it('Instante exige zona horaria y Uuid el formato', () => {
    expect(Instante.safeParse('2026-12-07T14:00:00-05:00').success).toBe(true);
    expect(Instante.safeParse('2026-12-07T14:00:00').success).toBe(false);
    expect(Uuid.safeParse('0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b').success).toBe(true);
  });

  it('paginación con tamaños 10, 25 o 50', () => {
    expect(ConsultaPaginada.parse({})).toEqual({ pagina: 1, tamano: 25 });
    expect(ConsultaPaginada.parse({ pagina: '2', tamano: '50' })).toEqual({
      pagina: 2,
      tamano: 50,
    });
    expect(ConsultaPaginada.safeParse({ tamano: '30' }).success).toBe(false);
    expect(Paginado(Monto).parse({ datos: ['1'], total: 1, pagina: 1, tamano: 25 }).datos).toEqual([
      '1',
    ]);
  });

  it('ErrorApi con código estable', () => {
    expect(
      ErrorApi.safeParse({ codigo: 'JORNADA_CERRADA', mensaje: 'La jornada está cerrada' }).success,
    ).toBe(true);
    expect(ErrorApi.safeParse({ codigo: 'jornada cerrada', mensaje: 'x' }).success).toBe(false);
  });
});

describe('SnapshotJornada', () => {
  const snapshot = {
    fecha: '2026-12-07',
    parametros: {
      'empresa.porcentaje': '20',
      'motorista.porcentaje': '20',
      'motorista.retiene_ahorro': true,
      'mantenimiento.porcentaje': '10',
      'tarifa.valor_minuto': '8000',
      'tarifa.repite_bloque_60': false,
      'exceso.tolerancia_minutos': 0,
      'exceso.redondeo': 'arriba',
      'gasolina.precio_fijo_galon': '17500',
      'dron.porcentaje_empresa': '20',
      'dron.recaudo_en_caja': true,
      'planillera.redondeo_hora': 'arriba',
      'planillera.valor_hora_adicional': '15000',
      'liquidacion.base_negativa': 'cargo_dueno',
      'caja.tolerancia': '0',
      'alerta.minutos_previos': 3,
      'salida.permite_sin_pago': false,
      'dueno.ve_preliminar': false,
      'reapertura.dias_maximos': 30,
    },
    planes: [
      { id: 1, nombre: '15 minutos', minutos: 15, valor: '120000' },
      { id: 2, nombre: '60 minutos', minutos: 60, valor: '400000' },
    ],
    tramos_planillera: [
      { desde: 1, hasta: 180, valor: '35000' },
      { desde: 181, hasta: 240, valor: '50000' },
    ],
    porcentaje_empresa_por_moto: { '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b': '25' },
  };

  it('acepta el ejemplo de data-model.md §6', () => {
    expect(SnapshotJornada.parse(snapshot)).toEqual(snapshot);
  });

  it('rechaza un parámetro de más, uno que falta o un valor fuera de rango', () => {
    expect(
      SnapshotJornada.safeParse({
        ...snapshot,
        parametros: { ...snapshot.parametros, 'otro.valor': 1 },
      }).success,
    ).toBe(false);
    const { 'caja.tolerancia': _, ...sinTolerancia } = snapshot.parametros;
    expect(SnapshotJornada.safeParse({ ...snapshot, parametros: sinTolerancia }).success).toBe(
      false,
    );
    expect(
      SnapshotJornada.safeParse({
        ...snapshot,
        parametros: { ...snapshot.parametros, 'tarifa.valor_minuto': '-1' },
      }).success,
    ).toBe(false);
  });
});
