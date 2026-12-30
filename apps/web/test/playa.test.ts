// T096 a T102 · Lógica pura de la operación de playa y del listado de servicios: cronómetro y avisos
// (CP-09), acción de cada tarjeta, total de la venta con el snapshot (RF-010), cobro mixto y cambio
// (CP-08), apertura de la jornada, rango de fechas (RF-015) y cuerpos de anulación (RF-014).
import { describe, expect, it } from 'vitest';
import type {
  MedioPagoBreve,
  MotoJornada,
  ServicioRespuesta,
  SnapshotJornada,
} from '@malibu/contratos';
import { problemaArchivo } from '../src/comun/archivos.js';
import { cuerpoAnulacion } from '../src/oficina/servicios/PanelServicio.js';
import { diasDelRango, problemaRango } from '../src/oficina/servicios/Servicios.js';
import { cuerpoApertura } from '../src/playa/AbrirJornada.js';
import {
  LECTURA_VACIA,
  type LecturaForm,
  problemaLectura,
} from '../src/playa/componentes/Horometro.js';
import { decisionExceso } from '../src/playa/componentes/ExcesoSinCobro.js';
import {
  accionDe,
  alternarMedio,
  cambioDe,
  CobroParcial,
  conceptoDe,
  conValor,
  cuadrar,
  cuerpoPago,
  enviarLineas,
  estadoCronometro,
  fechaNegocio,
  instanteLocal,
  type LineaCobro,
  type MemoriaAviso,
  montoDigitado,
  pasaFiltro,
  planesDeVenta,
  problemaLinea,
  problemasCobro,
  rotacion,
  saldoRestante,
  servicioDeTarjeta,
  siguienteAviso,
  totalVenta,
} from '../src/playa/logica.js';

const SALIDA = Date.parse('2026-12-09T15:00:00Z');
const MIN = 60_000;

describe('cronómetro (RF-018, CP-09)', () => {
  it('15 min con 3 previos: 11:59 normal, 12:00 ámbar, 15:00 carmesí', () => {
    const en = (ms: number) => estadoCronometro(SALIDA, 15, SALIDA + ms, 3);
    expect(en(11 * MIN + 59_000)).toMatchObject({
      tono: 'normal',
      transcurridoS: 719,
      restanteS: 181,
    });
    expect(en(12 * MIN)).toMatchObject({ tono: 'por_vencer', restanteS: 180, excesoMin: 0 });
    expect(en(15 * MIN)).toMatchObject({
      tono: 'vencido',
      restanteS: 0,
      progreso: 1,
      excesoMin: 0,
    });
    expect(en(18 * MIN + 30_000)).toMatchObject({ tono: 'vencido', excesoMin: 3, restanteS: -210 });
    expect(en(7 * MIN + 30_000).progreso).toBe(0.5);
  });

  it('acepta el instante ISO de la API y no da negativos antes de la salida', () => {
    const e = estadoCronometro('2026-12-09T15:00:00.000Z', 60, SALIDA - 5_000, 3);
    expect(e).toMatchObject({ transcurridoS: 0, tono: 'normal', progreso: 0 });
  });

  it('desde la primera alerta suena cada N minutos y otra vez al vencer; ampliar la reinicia', () => {
    let memoria: MemoriaAviso | null = null;
    const paso = (tono: 'normal' | 'por_vencer' | 'vencido', ms: number) => {
      const r = siguienteAviso(memoria, tono, SALIDA + ms, 2);
      memoria = r.memoria;
      return r.aviso;
    };
    expect(paso('normal', 11 * MIN)).toBeNull();
    expect(paso('por_vencer', 12 * MIN)).toBe('por_vencer');
    expect(paso('por_vencer', 13 * MIN + 59_000)).toBeNull();
    expect(paso('por_vencer', 14 * MIN)).toBe('por_vencer');
    // Al vencer suena de una vez, sin esperar la repetición.
    expect(paso('vencido', 15 * MIN)).toBe('vencido');
    expect(paso('vencido', 16 * MIN + 59_000)).toBeNull();
    expect(paso('vencido', 17 * MIN)).toBe('vencido');
    expect(paso('normal', 18 * MIN)).toBeNull();
    expect(paso('por_vencer', 18 * MIN + 1_000)).toBe('por_vencer');
  });
});

const servicio = (cambios: Partial<ServicioRespuesta> = {}): ServicioRespuesta =>
  ({
    id: 's1',
    jornada_id: 'j1',
    version: 3,
    estado: 'vendido',
    moto: { id: 'm1', nombre: 'DEREK' },
    plan: { id: 2, nombre: '60 min', minutos: 60 },
    minutos_adicionales: 0,
    minutos_contratados: 60,
    valor_total: '400000.00',
    pagado: '0.00',
    saldo: '400000.00',
    minutos_exceso: 0,
    creado_en: '2026-12-09T15:00:00.000Z',
    ...cambios,
  }) as ServicioRespuesta;

const moto = (cambios: Partial<MotoJornada> = {}): MotoJornada => ({
  moto_id: 'm1',
  nombre: 'DEREK',
  codigo: 'DRK',
  estado: 'disponible',
  gasolina_inicial_pct: 100,
  motorista: { id: 'e1', nombre: 'Motorista' },
  observacion: null,
  servicio_actual_id: null,
  horometro: null,
  ...cambios,
});

describe('tarjetas de M-02', () => {
  it('acción según el estado y el saldo', () => {
    expect(accionDe(null)).toBeNull();
    expect(accionDe(servicio())).toBe('cobrar');
    expect(accionDe(servicio({ estado: 'pagado', saldo: '0.00' }))).toBe('salida');
    expect(accionDe(servicio({ estado: 'pagado', saldo: '280000.00' }))).toBe('cobrar');
    expect(accionDe(servicio({ estado: 'en_agua', saldo: '0.00' }))).toBe('llegada');
    expect(accionDe(servicio({ estado: 'finalizado', saldo: '24000.00' }))).toBe('cobrar');
    expect(accionDe(servicio({ estado: 'finalizado', saldo: '0.00' }))).toBeNull();
    expect(accionDe(servicio({ estado: 'anulado' }))).toBeNull();
  });

  it('muestra el servicio que ocupa la moto o el último finalizado con saldo', () => {
    const actual = servicio({ id: 'a', estado: 'en_agua' });
    const viejo = servicio({
      id: 'v',
      estado: 'finalizado',
      saldo: '8000.00',
      creado_en: '2026-12-09T14:00:00Z',
    });
    const nuevo = servicio({
      id: 'n',
      estado: 'finalizado',
      saldo: '24000.00',
      creado_en: '2026-12-09T16:00:00Z',
    });
    expect(servicioDeTarjeta(moto({ servicio_actual_id: 'a' }), [viejo, actual])?.id).toBe('a');
    expect(servicioDeTarjeta(moto(), [viejo, nuevo])?.id).toBe('n');
    expect(
      servicioDeTarjeta(moto(), [servicio({ estado: 'finalizado', saldo: '0.00' })]),
    ).toBeNull();
  });

  it('filtros por estado', () => {
    expect(pasaFiltro('disponible', moto(), null)).toBe(true);
    expect(pasaFiltro('en_agua', moto(), null)).toBe(false);
    expect(pasaFiltro('por_vencer', moto({ estado: 'en_agua' }), 'vencido')).toBe(true);
    expect(pasaFiltro('por_vencer', moto({ estado: 'en_agua' }), 'normal')).toBe(false);
    expect(pasaFiltro('mantenimiento', moto({ estado: 'fuera_servicio' }), null)).toBe(true);
    expect(pasaFiltro('todas', moto({ estado: 'tanqueando' }), null)).toBe(true);
  });
});

const snapshot = {
  parametros: { 'tarifa.valor_minuto': '8000', 'tarifa.repite_bloque_60': true },
  planes: [
    { id: 2, nombre: '60 min', minutos: 60, valor: '400000.00' },
    { id: 1, nombre: '15 min', minutos: 15, valor: '120000.00' },
  ],
} as unknown as SnapshotJornada;

describe('venta de M-04 (RF-010, P-I)', () => {
  it('los bloques salen del snapshot, en orden de minutos', () => {
    expect(planesDeVenta(snapshot).map((p) => p.minutos)).toEqual([15, 60]);
  });

  it('90 min = $640.000; 120 min = $800.000; sugiere el de 60 a los 55 min', () => {
    expect(totalVenta(snapshot, 2, 30)).toMatchObject({
      minutosContratados: 90,
      valorContratado: '640000.00',
    });
    expect(totalVenta(snapshot, 2, 60)?.valorContratado).toBe('800000.00');
    expect(totalVenta(snapshot, 1, 40)).toMatchObject({
      valorContratado: '440000.00',
      sugerirBloque60: true,
    });
    expect(totalVenta(snapshot, 1, 0)?.sugerirBloque60).toBe(false);
    expect(totalVenta(snapshot, null, 0)).toBeNull();
    expect(totalVenta(snapshot, 2, -10)?.valorContratado).toBe('400000.00');
  });
});

const medios: MedioPagoBreve[] = [
  { id: 1, nombre: 'Efectivo', es_efectivo: true, requiere_referencia: false, recargo_pct: '0.00' },
  { id: 2, nombre: 'Nequi', es_efectivo: false, requiere_referencia: true, recargo_pct: '0.00' },
];
const linea = (cambios: Partial<LineaCobro>): LineaCobro => ({
  clave: 'p1',
  medioId: 1,
  valor: '',
  referencia: '',
  recibido: '',
  comprobanteId: null,
  ...cambios,
});

describe('cobro de M-05 (RF-012, CP-08)', () => {
  it('montos digitados y cambio en efectivo', () => {
    expect(montoDigitado('250000')).toBe('250000.00');
    expect(montoDigitado('250.000')).toBe('250000.00');
    expect(montoDigitado('0')).toBeNull();
    expect(montoDigitado('abc')).toBeNull();
    expect(cambioDe('300000', '400000')).toBe('100000.00');
    expect(cambioDe('300000', '200000')).toBeNull();
    expect(cambioDe('300000', '')).toBeNull();
  });

  it('pago mixto $250.000 + $150.000 «M123456» cubre el saldo de $400.000', () => {
    const lineas = [
      linea({ valor: '250000' }),
      linea({ clave: 'p2', medioId: 2, valor: '150000', referencia: 'M123456' }),
    ];
    expect(problemasCobro('400000.00', lineas, medios)).toEqual([]);
    expect(saldoRestante('400000.00', lineas).isZero()).toBe(true);
    expect(cuerpoPago(servicio(), lineas[1]!, medios[1]!)).toEqual({
      id: 'p2',
      servicio_id: 's1',
      concepto: 'plan',
      medio_pago_id: 2,
      valor: '150000.00',
      referencia: 'M123456',
      comprobante_id: null,
      recibido: null,
    });
  });

  it('referencia obligatoria, recibido insuficiente y suma mayor que el saldo', () => {
    expect(problemaLinea(linea({ medioId: 2, valor: '1000' }), medios[1])).toMatch(/referencia/);
    expect(problemaLinea(linea({ valor: '300000', recibido: '200000' }), medios[0])).toMatch(
      /recibido/,
    );
    expect(problemaLinea(linea({ valor: '' }), medios[0])).toMatch(/mayor que cero/);
    expect(problemaLinea(linea({ medioId: null, valor: '1' }), undefined)).toMatch(/medio/);
    expect(problemasCobro('80000.00', [linea({ valor: '90000' })], medios)).toEqual([
      'Los pagos suman $10.000 más que el saldo',
    ]);
    expect(problemasCobro('80000.00', [linea({ valor: '70000' })], medios)).toEqual([
      'Faltan $10.000 para completar el saldo',
    ]);
  });

  it('combinar: la forma que nadie ha escrito toma el resto, y una sola cubre todo', () => {
    const una = cuadrar('120000.00', [linea({})]);
    expect(una[0]!.valor).toBe('120000');
    const dos = alternarMedio('120000.00', una, 2);
    expect(dos.map((l) => [l.medioId, l.valor])).toEqual([
      [1, '120000'],
      [2, ''],
    ]);
    // 60 en efectivo: el resto queda por Nequi.
    const mitad = conValor('120000.00', dos, 'p1', '60000');
    expect(mitad.map((l) => l.valor)).toEqual(['60000', '60000']);
    // Lo que la persona escribió no se toca.
    const libre = conValor('120000.00', mitad, dos[1]!.clave, '50000');
    expect(libre.map((l) => l.valor)).toEqual(['60000', '50000']);
    expect(problemasCobro('120000.00', libre, medios)).toContain(
      'Faltan $10.000 para completar el saldo',
    );
    // Al quitar una, la otra vuelve a cubrir el saldo; la última no se quita.
    expect(alternarMedio('120000.00', libre, 1).map((l) => [l.medioId, l.valor])).toEqual([
      [2, '120000'],
    ]);
    expect(alternarMedio('120000.00', una, 1)).toHaveLength(1);
  });

  it('si una parte falla, dice cuál quedó registrada para no cobrarla otra vez', async () => {
    const lineas = [
      linea({ valor: '60000' }),
      linea({ clave: 'p2', medioId: 2, valor: '60000', referencia: 'M1234' }),
    ];
    const error = await enviarLineas(lineas, medios, (l) =>
      l.clave === 'p2' ? Promise.reject(new Error('La referencia ya se usó')) : Promise.resolve(1),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CobroParcial);
    expect((error as CobroParcial).registradas).toEqual(['p1']);
    expect((error as Error).message).toBe(
      'Ya quedó registrado Efectivo $60.000. Falta Nequi: La referencia ya se usó',
    );
    await expect(
      enviarLineas(lineas, medios, () => Promise.reject(new Error('Sin permiso'))),
    ).rejects.toThrow(/^Sin permiso$/);
    await expect(enviarLineas(lineas, medios, (_l, _m, i) => Promise.resolve(i))).resolves.toEqual([
      0, 1,
    ]);
  });

  it('el exceso se descarta después de la llegada y se puede volver a cobrar', () => {
    const s = { estado: 'finalizado', minutos_exceso: 3, exceso_exonerado: false } as const;
    expect(decisionExceso(s)).toBe('descartar');
    expect(decisionExceso({ ...s, minutos_exceso: 0 })).toBeNull();
    expect(decisionExceso({ ...s, minutos_exceso: 0, exceso_exonerado: true })).toBe('cobrar');
    expect(decisionExceso({ ...s, estado: 'liquidado' })).toBeNull();
    expect(decisionExceso({ ...s, estado: 'en_agua' })).toBeNull();
  });

  it('el saldo después de llegar se cobra como exceso', () => {
    expect(conceptoDe(servicio({ estado: 'finalizado', minutos_exceso: 3 }))).toBe('exceso');
    expect(conceptoDe(servicio({ estado: 'pagado' }))).toBe('plan');
    const efectivo = cuerpoPago(
      servicio({ estado: 'finalizado', minutos_exceso: 3 }),
      linea({ valor: '24000', recibido: '50000' }),
      medios[0]!,
    );
    expect(efectivo).toMatchObject({ concepto: 'exceso', recibido: '50000.00', referencia: null });
  });
});

describe('fechas del negocio', () => {
  it('hora local de Bogotá (UTC−5) → instante, y de vuelta a la fecha local', () => {
    expect(instanteLocal('2026-12-09', '10:58')).toBe('2026-12-09T15:58:00.000Z');
    expect(instanteLocal('2026-12-09', '9:58')).toBeNull();
    expect(fechaNegocio('2026-12-10T03:00:00Z')).toBe('2026-12-09');
  });

  it('rango de O-04: ≤ 31 días en pantalla y ≤ 366 al exportar (RF-015)', () => {
    expect(diasDelRango('2026-12-01', '2026-12-31')).toBe(31);
    expect(problemaRango({ desde: '2026-12-01', hasta: '2026-12-31' })).toBeNull();
    expect(problemaRango({ desde: '2026-11-30', hasta: '2026-12-31' })).toMatch(/31 días/);
    expect(problemaRango({ desde: '2026-01-01', hasta: '2026-12-31' }, 366)).toBeNull();
    expect(problemaRango({ desde: '2026-12-09', hasta: '2026-12-08' })).toMatch(/anterior/);
    expect(problemaRango({ desde: '', hasta: '2026-12-08' })).toMatch(/rango/);
  });
});

describe('apertura de M-03 (RF-006)', () => {
  it('solo las motos incluidas, los motoristas del día y la planillera', () => {
    const elegidas = {
      a: { incluida: true, gasolina: 80, horometro: LECTURA_VACIA },
      b: { incluida: false, gasolina: 100, horometro: LECTURA_VACIA },
    };
    expect(cuerpoApertura(elegidas, ['e1', 'e2'], 'p1', false)).toEqual({
      cuerpo: {
        motos: [{ moto_id: 'a', gasolina_inicial_pct: 80 }],
        motoristas: ['e1', 'e2'],
        planillero_id: 'p1',
      },
    });
    expect(cuerpoApertura(elegidas, ['e1'], '', false)).toEqual({
      problema: 'Elija la planillera de la jornada',
    });
    expect(cuerpoApertura(elegidas, [], 'p1', false)).toEqual({
      problema: 'Marque los motoristas que trabajan hoy',
    });
    expect(cuerpoApertura({ b: elegidas.b }, ['e1'], 'p1', true)).toEqual({
      problema: 'Seleccione al menos una moto',
    });
  });

  it('con el horómetro obligatorio exige la lectura y la foto de cada moto', () => {
    const con = (horometro: LecturaForm) =>
      cuerpoApertura({ a: { incluida: true, gasolina: 80, horometro } }, ['e1'], 'p1', true);
    const foto = { id: 'f1', vista: 'blob:x' };
    expect(con(LECTURA_VACIA)).toHaveProperty('problema');
    expect(con({ lectura: '811,9', foto: null })).toHaveProperty('problema');
    expect(con({ lectura: '811,955', foto })).toHaveProperty('problema');
    expect(con({ lectura: '811,9', foto })).toMatchObject({
      cuerpo: { motos: [{ moto_id: 'a', horometro: '811,9', horometro_foto_id: 'f1' }] },
    });
    expect(problemaLectura({ lectura: '', foto })).toBe('Escriba el horómetro');
  });
});

describe('rotación de los motoristas (RF-017)', () => {
  const ana = { id: 'a', nombre: 'Ana' };
  const beto = { id: 'b', nombre: 'Beto' };
  const caro = { id: 'c', nombre: 'Caro' };
  const salio = (id: string, motorista: typeof ana, salida: string, llegada: string | null) =>
    servicio({
      id,
      motorista,
      estado: llegada ? 'finalizado' : 'en_agua',
      salida_en: `2026-12-09T${salida}:00.000Z`,
      llegada_en: llegada && `2026-12-09T${llegada}:00.000Z`,
    });

  it('primero quien no ha salido, luego quien lleva más tiempo libre y al final los que están en el agua', () => {
    const turnos = rotacion(
      [ana, beto, caro],
      [salio('1', ana, '14:00', '14:15'), salio('2', beto, '14:05', null)],
    );
    expect(turnos.map((t) => [t.nombre, t.salidas, t.enAgua])).toEqual([
      ['Caro', 0, false],
      ['Ana', 1, false],
      ['Beto', 1, true],
    ]);
    const despues = rotacion(
      [ana, caro],
      [
        salio('1', ana, '14:00', '14:15'),
        salio('3', caro, '14:20', '14:35'),
        salio('4', ana, '14:16', '14:31'),
      ],
    );
    expect(despues.map((t) => [t.nombre, t.salidas])).toEqual([
      ['Ana', 2],
      ['Caro', 1],
    ]);
  });

  it('no cuentan los anulados ni los alquileres sin salida o sin motorista', () => {
    const anulado = { ...salio('1', ana, '14:00', '14:15'), estado: 'anulado' as const };
    const turnos = rotacion(
      [ana],
      [anulado, servicio({ motorista: ana, salida_en: null }), servicio({ motorista: null })],
    );
    expect(turnos).toEqual([{ id: 'a', nombre: 'Ana', salidas: 0, enAgua: false }]);
  });
});

describe('anulación y archivos', () => {
  it('la autorización del administrador va solo si se pidió (RF-014)', () => {
    expect(cuerpoAnulacion(' Cliente desistió antes de salir ', null, 4)).toEqual({
      version: 4,
      motivo: 'Cliente desistió antes de salir',
    });
    expect(
      cuerpoAnulacion('Se registró en el medio equivocado', {
        usuario: ' admin ',
        contrasena: 'x',
      }),
    ).toEqual({
      motivo: 'Se registró en el medio equivocado',
      autorizacion: { usuario: 'admin', contrasena: 'x' },
    });
  });

  it('el comprobante admite imágenes y PDF hasta 10 MB', () => {
    expect(problemaArchivo({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(problemaArchivo({ type: 'image/gif', size: 1000 })).toMatch(/Formato/);
    expect(problemaArchivo({ type: 'application/pdf', size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
  });
});
