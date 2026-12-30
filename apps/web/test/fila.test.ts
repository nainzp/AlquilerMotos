// Fila de espera, tiempo de uso de las motos, dron en el total y acompañantes de un contrato (27-dic-2026).
import { describe, expect, it } from 'vitest';
import type { MotoJornada, ServicioRespuesta } from '@malibu/contratos';
import { duracionAviso } from '../src/comun/sonido.js';
import { retirable } from '../src/playa/componentes/RetirarDeLaFila.js';
import {
  type AcompananteForm,
  acompananteNuevo,
  acompanantesDe,
  problemaAcompanantes,
} from '../src/playa/contrato.js';
import {
  duracion,
  fila,
  motosLibres,
  nombreServicio,
  totalDe,
  turnosDeFila,
  usoPorMoto,
} from '../src/playa/fila.js';

const AHORA = Date.parse('2026-12-27T15:00:00.000Z');
const MIN = 60_000;
const hace = (min: number) => new Date(AHORA - min * MIN).toISOString();

const servicio = (id: string, cambios: Partial<ServicioRespuesta> = {}): ServicioRespuesta =>
  ({
    id,
    estado: 'vendido',
    moto: null,
    cliente_nombre: `Cliente ${id}`,
    minutos_contratados: 15,
    valor_total: '120000.00',
    pagado: '0.00',
    saldo: '120000.00',
    dron: null,
    es_reserva: true,
    salida_en: null,
    llegada_en: null,
    minutos_reales: null,
    cambios_moto: [],
    creado_en: hace(30),
    ...cambios,
  }) as ServicioRespuesta;

const moto = (id: string, cambios: Partial<MotoJornada> = {}): MotoJornada =>
  ({
    moto_id: id,
    nombre: `MOTO ${id}`,
    estado: 'disponible',
    servicio_actual_id: null,
    ...cambios,
  }) as MotoJornada;

describe('fila de espera', () => {
  it('son los alquileres sin moto que no han salido, en orden de llegada', () => {
    const servicios = [
      servicio('b', { creado_en: hace(10), estado: 'pagado' }),
      servicio('a', { creado_en: hace(20) }),
      servicio('x', { estado: 'anulado' }),
      servicio('y', { estado: 'en_agua', moto: { id: '1', nombre: 'MOTO 1' } }),
    ];
    expect(fila(servicios).map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('las motos libres atienden los primeros turnos y los demás esperan a la que vuelva antes', () => {
    const enAgua = (id: string, m: string, salio: number) =>
      servicio(id, { estado: 'en_agua', moto: { id: m, nombre: m }, salida_en: hace(salio) });
    const turnos = turnosDeFila(
      {
        motos: [
          moto('1'),
          moto('2', { estado: 'en_agua', servicio_actual_id: 'p' }),
          moto('3', { estado: 'en_agua', servicio_actual_id: 'q' }),
          moto('4', { estado: 'mantenimiento' }),
        ],
        servicios: [
          enAgua('p', '2', 5),
          enAgua('q', '3', 11),
          servicio('a', { creado_en: hace(4), minutos_contratados: 60 }),
          servicio('b', { creado_en: hace(3) }),
          servicio('c', { creado_en: hace(2) }),
          servicio('d', { creado_en: hace(1) }),
        ],
      },
      AHORA,
    );
    expect(
      turnos.map((t) => [t.turno, t.servicio.id, t.puedeSalir, (t.estimada! - AHORA) / MIN]),
    ).toEqual([
      [1, 'a', true, 0],
      [2, 'b', false, 4],
      [3, 'c', false, 10],
      // Detrás de «b», que sale a los 4 y vuelve a los 19.
      [4, 'd', false, 19],
    ]);
  });

  it('una moto vencida puede llegar en cualquier momento, y sin motos no hay hora', () => {
    const vencida = servicio('p', {
      estado: 'en_agua',
      moto: { id: '1', nombre: '1' },
      salida_en: hace(40),
    });
    const [t] = turnosDeFila(
      { motos: [moto('1', { estado: 'en_agua' })], servicios: [vencida, servicio('a')] },
      AHORA,
    );
    expect(t).toMatchObject({ puedeSalir: false, estimada: AHORA + MIN });
    const [u] = turnosDeFila({ motos: [], servicios: [servicio('a')] }, AHORA);
    expect(u).toMatchObject({ puedeSalir: false, estimada: null });
  });

  it('una moto libre no está ocupada ni en mantenimiento', () => {
    const motos = [
      moto('1'),
      moto('2', { servicio_actual_id: 's' }),
      moto('3', { estado: 'tanqueando' }),
    ];
    expect(motosLibres(motos).map((m) => m.moto_id)).toEqual(['1']);
  });

  it('solo se retira sin autorización una reserva sin pagos', () => {
    expect(retirable(servicio('a'))).toBe(true);
    expect(retirable(servicio('a', { pagado: '50000.00' }))).toBe(false);
    expect(retirable(servicio('a', { es_reserva: false }))).toBe(false);
    expect(retirable(servicio('a', { estado: 'anulado' }))).toBe(false);
  });
});

describe('totales y tiempo de uso', () => {
  it('el total del cliente suma el dron', () => {
    const dron = { registro_id: 'd', valor: '200000.00', pagado: '0.00' };
    expect(totalDe(servicio('a', { dron }))).toBe('320000.00');
    expect(totalDe(servicio('a'))).toBe('120000.00');
  });

  it('se nombra por la moto o, en la fila, por el cliente', () => {
    expect(nombreServicio(servicio('a'))).toBe('Cliente a');
    expect(nombreServicio(servicio('a', { moto: { id: '1', nombre: 'DEREK' } }))).toBe('DEREK');
    expect(nombreServicio(servicio('a', { cliente_nombre: null }))).toBe('Sin moto');
  });

  it('suma los minutos de cada moto, con la que sigue en el agua contada hasta ahora', () => {
    const derek = { id: '1', nombre: 'DEREK' };
    const celi = { id: '2', nombre: 'CELI' };
    const usos = usoPorMoto(
      [
        servicio('a', {
          moto: derek,
          estado: 'finalizado',
          salida_en: hace(100),
          llegada_en: hace(37),
          minutos_reales: 63,
        }),
        servicio('b', { moto: derek, estado: 'en_agua', salida_en: hace(12) }),
        servicio('c', {
          moto: celi,
          estado: 'finalizado',
          salida_en: hace(50),
          llegada_en: hace(34),
          minutos_reales: 16,
        }),
        servicio('d', { moto: celi, estado: 'anulado', salida_en: hace(50), minutos_reales: 16 }),
        servicio('e'),
      ],
      AHORA,
    );
    expect(usos).toEqual([
      { ...derek, salidas: 2, minutos: 75, enAgua: true },
      { ...celi, salidas: 1, minutos: 16, enAgua: false },
    ]);
    // Si cambió de moto en el agua, cada una responde por su tramo.
    const cambio = { id: 'c', anterior: derek, nueva: celi, motivo: 'OTRA', nota: null };
    expect(
      usoPorMoto(
        [
          servicio('f', {
            moto: celi,
            estado: 'en_agua',
            salida_en: hace(12),
            cambios_moto: [{ ...cambio, en: hace(7) }],
          }),
        ],
        AHORA,
      ),
    ).toEqual([
      { ...celi, salidas: 1, minutos: 7, enAgua: true },
      { ...derek, salidas: 1, minutos: 5, enAgua: false },
    ]);
    expect([duracion(16), duracion(60), duracion(75)]).toEqual(['16 min', '1 h', '1 h 15 min']);
  });
});

describe('acompañantes de un contrato ya firmado', () => {
  const firma: AcompananteForm['firma'] = [
    Array.from({ length: 20 }, (_, i) => [20 + i * 20, i % 2 ? 40 : 150] as [number, number]),
  ];
  const persona = {
    nombre: 'Ana Prueba',
    tipo_documento: 'CC' as const,
    numero_documento: '99887766',
    expedido_en: '',
    edad: 30,
    celular: '',
    direccion: null,
    ciudad: null,
    hospedaje: null,
    firma,
  };

  it('se cargan sin el titular y dicen lo que falta', () => {
    let n = 0;
    const lista = acompanantesDe(
      {
        personas: [
          { ...persona, orden: 0 },
          { ...persona, orden: 1 },
        ],
      },
      () => `k${++n}`,
    );
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ clave: 'k1', nombre: 'Ana Prueba', edad: '30' });
    expect(problemaAcompanantes(lista)).toBeNull();
    expect(problemaAcompanantes([])).toBeNull();
    expect(problemaAcompanantes([{ ...lista[0]!, firma: [] }])).toMatch(/firma/i);
    expect(problemaAcompanantes([...lista, acompananteNuevo('k2')])).toBe(
      'Falta el nombre completo del acompañante 2',
    );
    // El menor de edad puede ir sin firma.
    expect(
      problemaAcompanantes([{ ...lista[0]!, edad: '12', tipo_documento: 'TI', firma: [] }]),
    ).toBeNull();
  });
});

describe('sonido de las alertas', () => {
  it('dura varios segundos: 3 por vencer y 6 vencido', () => {
    expect(duracionAviso('por_vencer')).toBeCloseTo(3);
    expect(duracionAviso('vencido')).toBeCloseTo(6);
  });
});
