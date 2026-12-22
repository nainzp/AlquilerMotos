// Contrato en la venta: firma dibujada, qué falta por llenar, ampliación de tiempo y recargo del datáfono.
import { describe, expect, it } from 'vitest';
import { ContratoEntrada, type Firma, type SnapshotEstadoJornada } from '@malibu/contratos';
import { empezarTrazo, firmaCompleta, puntoDe, seguirTrazo } from '../src/comun/contrato/firma.js';
import {
  acompananteNuevo,
  type ContratoForm,
  contratoVacio,
  cuerpoContrato,
  pideContrato,
  problemaContrato,
  sinFirmas,
  tieneFirmas,
} from '../src/playa/contrato.js';
import { ampliacionDe, recargoDePago } from '../src/playa/logica.js';

const firma: Firma = [Array.from({ length: 10 }, (_, i) => [i * 20, 50] as [number, number])];
const lleno = (): ContratoForm => {
  const f = contratoVacio();
  return {
    ...f,
    titular: {
      ...f.titular,
      nombre: 'Laura Prueba',
      numero_documento: '1020304050',
      celular: '3001234567',
      firma,
    },
    usaDron: false,
    instrucciones: true,
  };
};

describe('firma dibujada', () => {
  it('pasa la posición de la pantalla al recuadro de 600 × 200 y no se sale', () => {
    const caja = { left: 10, top: 20, width: 300, height: 100 };
    expect(puntoDe(160, 70, caja)).toEqual([300, 100]);
    expect(puntoDe(-50, 900, caja)).toEqual([0, 200]);
  });

  it('descarta puntos casi iguales y separa los trazos', () => {
    let f = empezarTrazo([], [10, 10]);
    expect(seguirTrazo(f, [11, 11])).toBe(f);
    f = seguirTrazo(f, [20, 10]);
    f = empezarTrazo(f, [100, 100]);
    expect(f).toEqual([
      [
        [10, 10],
        [20, 10],
      ],
      [[100, 100]],
    ]);
    expect(firmaCompleta(f)).toBe(false);
    expect(firmaCompleta(firma)).toBe(true);
  });

  it('una firma interminable se detiene en el máximo que acepta el servidor', () => {
    let f = empezarTrazo([], [0, 0]);
    for (let i = 1; i < 2000; i++) f = seguirTrazo(f, [i % 2 ? 100 : 0, i % 200]);
    f = empezarTrazo(f, [5, 5]);
    expect(f.flat()).toHaveLength(800);
  });
});

describe('contrato', () => {
  it('dice lo que falta, primero los datos y al final la firma', () => {
    const vacio = contratoVacio();
    expect(problemaContrato(vacio, 1)).toBe('Marque si se usará el dron');
    expect(problemaContrato({ ...vacio, usaDron: true }, 1)).toBe('Escriba el valor del dron');
    expect(problemaContrato({ ...vacio, usaDron: false }, 1)).toContain('instrucciones');
    expect(problemaContrato({ ...vacio, usaDron: false, instrucciones: true }, 1)).toBe(
      'Falta el nombre completo del cliente',
    );
    expect(problemaContrato(sinFirmas(lleno()), 1)).toBe('Falta la firma del cliente');
    expect(problemaContrato(lleno(), 1)).toBeNull();
  });

  it('señala al acompañante que tiene algo pendiente', () => {
    const a = { ...acompananteNuevo('a'), nombre: 'Ana Prueba', numero_documento: '55667788' };
    const con = (edad: string) => ({ ...lleno(), acompanantes: [{ ...a, edad }] });
    expect(problemaContrato(con(''), 1)).toBe('Falta la edad del acompañante 1');
    expect(problemaContrato(con('30'), 1)).toBe('Falta la firma del acompañante 1');
    expect(problemaContrato(con('10'), 1)).toBeNull();
  });

  it('lo que envía lo acepta el esquema de la API, sin el valor del dron si no se usa', () => {
    const c = cuerpoContrato({ ...lleno(), valorDron: '90000' }, 3, new Date());
    expect(ContratoEntrada.parse(c)).toMatchObject({ plantilla_id: 3, valor_dron: '0' });
  });

  it('cambiar la venta borra las firmas y conserva los datos', () => {
    const f = sinFirmas(lleno());
    expect(tieneFirmas(lleno())).toBe(true);
    expect(tieneFirmas(f)).toBe(false);
    expect(f.titular.nombre).toBe('Laura Prueba');
  });

  it('se pide según el parámetro; sin parámetro, si hay texto', () => {
    const con = (v?: boolean) =>
      ({ parametros: { 'contrato.obligatorio': v } }) as unknown as SnapshotEstadoJornada;
    const texto = { id: 1 } as never;
    expect(pideContrato(con(true), null)).toBe(true);
    expect(pideContrato(con(false), texto)).toBe(false);
    expect(pideContrato(con(), texto)).toBe(true);
    expect(pideContrato(con(), null)).toBe(false);
  });
});

describe('ampliación de tiempo', () => {
  const snapshot = {
    parametros: { 'tarifa.repite_bloque_60': true },
  } as unknown as SnapshotEstadoJornada;
  const s = {
    plan: { id: 1, nombre: '15 min', minutos: 15 },
    minutos_adicionales: 0,
    valor_plan: '120000.00',
    valor_adicional: '0.00',
    valor_minuto: '8000.00',
  };

  it('15 minutos más sobre un bloque de 15 suman $120.000', () => {
    expect(ampliacionDe(snapshot, s, 15)).toEqual({
      adicionales: 15,
      total: 30,
      diferencia: '120000.00',
    });
  });

  it('no acepta cero ni más de 480 adicionales', () => {
    expect(ampliacionDe(snapshot, s, 0)).toBeNull();
    expect(ampliacionDe(snapshot, { ...s, minutos_adicionales: 470 }, 15)).toBeNull();
  });
});

describe('recargo del datáfono', () => {
  it('8 % sobre lo que abona; los demás medios no cambian', () => {
    expect(recargoDePago('120000', { recargo_pct: '8.00' })).toEqual({
      recargo: '9600.00',
      total: '129600.00',
    });
    expect(recargoDePago('120000', { recargo_pct: '0.00' })).toBeNull();
    expect(recargoDePago('', { recargo_pct: '8.00' })).toBeNull();
  });
});
