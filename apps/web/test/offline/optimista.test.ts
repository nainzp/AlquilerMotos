// T152 · Vista optimista: un día completo sin señal da en pantalla los mismos valores que el servidor, y no
// cuenta dos veces lo que este ya tiene.
import { describe, expect, it } from 'vitest';
import type { EstadoJornadaActual, MiDia, TipoOperacion } from '@malibu/contratos';
import { nuevoId, type OperacionLocal } from '../../src/offline/cola.js';
import { aplicarAhorro, aplicarOperaciones, visibles } from '../../src/offline/optimista.js';
import { exigirJornadaDeHoy } from '../../src/offline/useOperacion.js';

const base = {
  jornada: { id: 'j1', fecha: '2026-12-16' },
  motos: [
    {
      moto_id: 'm1',
      nombre: 'DEREK',
      codigo: 'DRK',
      estado: 'disponible',
      gasolina_inicial_pct: 100,
      motorista: { id: 'e1', nombre: 'Motorista' },
      observacion: null,
      servicio_actual_id: null,
    },
    {
      moto_id: 'm2',
      nombre: 'CELI',
      codigo: 'CEL',
      estado: 'disponible',
      gasolina_inicial_pct: 100,
      motorista: null,
      observacion: null,
      servicio_actual_id: null,
    },
  ],
  motoristas: [{ id: 'e1', nombre: 'Motorista' }],
  servicios: [],
  snapshot: {
    planes: [
      { id: 1, nombre: '15 min', minutos: 15, valor: '120000.00' },
      { id: 2, nombre: '60 min', minutos: 60, valor: '400000.00' },
    ],
    parametros: {
      'tarifa.valor_minuto': '8000.00',
      'tarifa.repite_bloque_60': true,
      'exceso.tolerancia_minutos': 0,
      'exceso.redondeo': 'arriba',
    },
  },
  hora_servidor: '2026-12-16T15:00:00.000Z',
} as unknown as EstadoJornadaActual;

const op = (
  tipo: TipoOperacion,
  entidad_id: string,
  carga: Record<string, unknown>,
  creada_en_disp: string,
  version_previa: number | null = null,
): OperacionLocal => ({
  id: nuevoId(),
  secuencia: 1,
  tipo,
  entidad_id,
  servicio_id: typeof carga.servicio_id === 'string' ? carga.servicio_id : null,
  carga,
  creada_en_disp,
  desfase_ms: 0,
  version_previa,
  situacion: 'pendiente',
  en_espera: false,
  usuario_id: 'u1',
  archivos: [],
  estado_visto_en: null,
  intentos: 0,
  codigo: null,
  mensaje: null,
  opciones: [],
});

const venta = op(
  'servicio.crear',
  's1',
  { id: 's1', moto_id: 'm1', plan_tarifa_id: 2, minutos_adicionales: 30, personas: 2 },
  '2026-12-16T15:00:00.000Z',
);
const cobro = op('pago.crear', 's1', { valor: '640000' }, '2026-12-16T15:01:00.000Z', 1);
const salida = op('servicio.salida', 's1', { version: 2 }, '2026-12-16T15:02:00.000Z', 2);
const llegada = op('servicio.llegada', 's1', { version: 3 }, '2026-12-16T16:35:00.000Z', 3);

describe('operaciones sin señal sobre la última copia', () => {
  it('venta de 90 min, cobro, salida y llegada con 3 min de exceso', () => {
    const uno = aplicarOperaciones(base, [venta]);
    expect(uno.servicios[0]).toMatchObject({
      estado: 'vendido',
      minutos_contratados: 90,
      valor_total: '640000.00',
      saldo: '640000.00',
    });
    expect(uno.motos[0]).toMatchObject({ estado: 'disponible', servicio_actual_id: 's1' });

    const dos = aplicarOperaciones(base, [venta, cobro]);
    expect(dos.servicios[0]).toMatchObject({ estado: 'pagado', saldo: '0.00', version: 2 });

    const tres = aplicarOperaciones(base, [venta, cobro, salida]);
    expect(tres.servicios[0]).toMatchObject({
      estado: 'en_agua',
      salida_en: '2026-12-16T15:02:00.000Z',
    });
    expect(tres.motos[0]).toMatchObject({ estado: 'en_agua', servicio_actual_id: 's1' });

    const fin = aplicarOperaciones(base, [venta, cobro, salida, llegada]);
    expect(fin.servicios[0]).toMatchObject({
      estado: 'finalizado',
      minutos_reales: 93,
      minutos_exceso: 3,
      valor_exceso: '24000.00',
      saldo: '24000.00',
      version: 4,
    });
    expect(fin.motos[0]).toMatchObject({ estado: 'disponible', servicio_actual_id: null });
    expect(base.servicios).toHaveLength(0);
  });

  it('la venta no lleva motorista: lo pone la salida, y puede quedar por definir', () => {
    expect(aplicarOperaciones(base, [venta]).servicios[0]!.motorista).toBeNull();
    const con = { ...salida, carga: { version: 2, motorista_id: 'e1' } };
    const fuera = aplicarOperaciones(base, [venta, cobro, con]);
    expect(fuera.servicios[0]!.motorista).toEqual({ id: 'e1', nombre: 'Motorista' });
    expect(fuera.motos[0]!.motorista).toEqual({ id: 'e1', nombre: 'Motorista' });
    const sin = { ...salida, carga: { version: 2, motorista_id: null } };
    expect(aplicarOperaciones(base, [venta, cobro, sin]).servicios[0]!.motorista).toBeNull();
    // Una copia guardada antes de la rotación no trae la lista del día.
    const vieja = { ...base, motoristas: undefined } as unknown as EstadoJornadaActual;
    expect(aplicarOperaciones(vieja, [venta, cobro, con]).servicios[0]).toMatchObject({
      estado: 'en_agua',
      motorista: null,
    });
    // Al volver, la moto queda sin motorista.
    expect(aplicarOperaciones(base, [venta, cobro, con, llegada]).motos[0]!.motorista).toBeNull();
  });

  it('en la fila no ocupa moto: la elige la salida, con el motorista del menor y el dron en el saldo', () => {
    const reserva = op(
      'servicio.crear',
      's1',
      {
        id: 's1',
        plan_tarifa_id: 1,
        es_reserva: true,
        contrato: {
          titular: { nombre: 'Laura' },
          acompanantes: [{ edad: 12 }],
          usa_dron: true,
          valor_dron: '200000',
        },
      },
      '2026-12-16T15:00:00.000Z',
    );
    const enFila = aplicarOperaciones(base, [reserva]);
    expect(enFila.servicios[0]).toMatchObject({
      moto: null,
      es_reserva: true,
      con_menor: true,
      motorista_menor: null,
      valor_total: '120000.00',
      saldo: '320000.00',
    });
    expect(enFila.motos.map((m) => m.servicio_actual_id)).toEqual([null, null]);
    const alquiler = op('pago.crear', 's1', { valor: '120000' }, '2026-12-16T15:01:00.000Z', 1);
    const dron = op('pago.crear', 's1', { valor: '200000' }, '2026-12-16T15:01:10.000Z', 2);
    expect(aplicarOperaciones(base, [reserva, alquiler]).servicios[0]).toMatchObject({
      estado: 'vendido',
      saldo: '200000.00',
    });
    const sale = op(
      'servicio.salida',
      's1',
      { version: 3, moto_id: 'm2', motorista_menor_id: 'e1' },
      '2026-12-16T15:02:00.000Z',
      3,
    );
    const e = aplicarOperaciones(base, [reserva, alquiler, dron, sale]);
    expect(e.servicios[0]).toMatchObject({
      estado: 'en_agua',
      moto: { id: 'm2', nombre: 'CELI' },
      motorista_menor: { id: 'e1' },
      saldo: '0.00',
    });
    expect(e.motos.map((m) => m.estado)).toEqual(['disponible', 'en_agua']);
  });

  it('no repite lo que el servidor ya tiene', () => {
    const servidor = aplicarOperaciones(base, [venta, cobro]);
    expect(aplicarOperaciones(servidor, [venta, cobro])).toBe(servidor);
  });

  it('un pago parcial deja el servicio vendido con saldo', () => {
    const parcial = { ...cobro, carga: { valor: '400000' } };
    const e = aplicarOperaciones(base, [venta, parcial]);
    expect(e.servicios[0]).toMatchObject({ estado: 'vendido', saldo: '240000.00' });
  });

  it('el cambio de moto y de plan recalcula el valor y libera la moto anterior', () => {
    const cambio = op(
      'servicio.modificar',
      's1',
      { version: 1, moto_id: 'm2', plan_tarifa_id: 1, minutos_adicionales: 0 },
      '2026-12-16T15:01:00.000Z',
      1,
    );
    const e = aplicarOperaciones(base, [venta, cambio]);
    expect(e.servicios[0]).toMatchObject({ moto: { id: 'm2' }, valor_total: '120000.00' });
    expect(e.motos.map((m) => m.servicio_actual_id)).toEqual([null, 's1']);
  });

  it('ampliar en el agua suma tiempo y deja saldo; la llegada mide el exceso sobre el tiempo nuevo', () => {
    const ampliar = op(
      'servicio.ampliar',
      's1',
      { version: 3, minutos_adicionales: 45 },
      '2026-12-16T16:00:00.000Z',
      3,
    );
    const e = aplicarOperaciones(base, [venta, cobro, salida, ampliar]);
    expect(e.servicios[0]).toMatchObject({
      estado: 'en_agua',
      minutos_contratados: 105,
      valor_total: '760000.00',
      saldo: '120000.00',
      version: 4,
    });
    expect(aplicarOperaciones(e, [ampliar])).toBe(e);
    const fin = aplicarOperaciones(base, [
      venta,
      cobro,
      salida,
      ampliar,
      { ...llegada, version_previa: 4 },
    ]);
    expect(fin.servicios[0]).toMatchObject({ estado: 'finalizado', minutos_exceso: 0 });
  });

  it('el cambio de moto deja la nueva en el agua y la que falló en mantenimiento', () => {
    const cambio = op(
      'servicio.cambiar_moto',
      's1',
      { moto_id: 'm2', motivo_id: 1, a_mantenimiento: true, nota: 'No prende' },
      '2026-12-16T15:20:00.000Z',
      3,
    );
    const e = aplicarOperaciones(base, [venta, cobro, salida, cambio]);
    expect(e.servicios[0]).toMatchObject({
      estado: 'en_agua',
      moto: { id: 'm2', nombre: 'CELI' },
      version: 4,
      cambios_moto: [{ anterior: { id: 'm1' }, nueva: { id: 'm2' }, nota: 'No prende' }],
    });
    expect(e.motos.map((m) => [m.estado, m.servicio_actual_id])).toEqual([
      ['mantenimiento', null],
      ['en_agua', 's1'],
    ]);
    expect(aplicarOperaciones(e, [cambio])).toBe(e);
    // Con la moto ya devuelta no hay cambio.
    const fin = aplicarOperaciones(base, [venta, cobro, salida, llegada]);
    expect(aplicarOperaciones(fin, [{ ...cambio, version_previa: 4 }])).toBe(fin);
  });

  it('una novedad marca el servicio; lo que tuvo problema no se muestra', () => {
    const novedad = op('novedad.crear', 'n1', { servicio_id: 's1' }, '2026-12-16T15:01:00.000Z');
    expect(aplicarOperaciones(base, [venta, novedad]).servicios[0]!.con_novedad).toBe(true);
    const enConflicto = { ...venta, situacion: 'conflicto' as const };
    const espera = { ...cobro, en_espera: true };
    expect(aplicarOperaciones(base, visibles([enConflicto, espera]))).toBe(base);
  });
});

describe('ahorro sin señal', () => {
  const dia = {
    motorista: {
      empleado_id: 'e1',
      neto: '41400.00',
      ahorro: '0.00',
      transferencia: '41400.00',
      firma: { estado: 'firmada', firmado_en: '2026-12-16T20:00:00.000Z' },
    },
  } as unknown as MiDia;

  it('baja la transferencia y deja la firma sin efecto', () => {
    const r = aplicarAhorro(dia, [op('motorista.ahorro', 'e1', { valor: '10000' }, '')]);
    expect(r.motorista).toMatchObject({
      ahorro: '10000.00',
      transferencia: '31400.00',
      firma: { estado: 'pendiente', firmado_en: null },
    });
    expect(aplicarAhorro(r, [op('motorista.ahorro', 'e1', { valor: '10000' }, '')])).toBe(r);
  });
});

describe('jornada guardada en el dispositivo', () => {
  it('solo sirve para registrar sin señal si es la de hoy', () => {
    expect(() => exigirJornadaDeHoy(base, new Date('2026-12-16T20:00:00Z'))).not.toThrow();
    expect(() => exigirJornadaDeHoy(base, new Date('2026-12-17T14:00:00Z'))).toThrow(/jornada/);
    expect(() => exigirJornadaDeHoy(null, new Date())).toThrow(/sin la jornada/i);
  });
});
