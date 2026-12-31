// T164, T166 a T168 · Lógica pura de O-02 Tablero, O-15 Reportes, la campana y la consulta del dueño.
import { describe, expect, it } from 'vitest';
import { type LiquidacionDueno, TipoReporte } from '@malibu/contratos';
import {
  bytesDeClave,
  destinoDe,
  ROLES_PUSH,
  saleComoToast,
  textoContador,
} from '../src/comun/avisos.js';
import { cuentaDeMoto, moverMes, nombreMes } from '../src/dueno/dueno.js';
import {
  nombreReporte,
  problemaRango,
  rangosRapidos,
  REPORTES,
} from '../src/oficina/reportes/catalogo.js';
import {
  COLORES_MEDIO,
  minutosEnAgua,
  porcionesMedios,
  textoDuracion,
} from '../src/oficina/tablero/datos.js';

describe('tablero', () => {
  it('suma los minutos terminados y los que van corriendo', () => {
    const salida = '2026-12-16T15:00:00.000Z';
    const t = {
      kpis: { minutos_agua_terminados: 62 },
      en_agua: [{ salida_en: salida }, { salida_en: '2026-12-16T15:20:30.000Z' }],
    } as never;
    expect(minutosEnAgua(t, Date.parse(salida) + 30 * 60_000)).toBe(62 + 30 + 9);
    expect([textoDuracion(45), textoDuracion(65), textoDuracion(0)]).toEqual([
      '45 min',
      '1 h 05 min',
      '0 min',
    ]);
  });

  it('los porcentajes por medio suman 100 y el color es del medio, no de su puesto', () => {
    const medios = [
      { id: 3, nombre: 'Datáfono', valor: '100.00' },
      { id: 1, nombre: 'Efectivo', valor: '100.00' },
      { id: 2, nombre: 'Nequi', valor: '100.00' },
    ];
    const p = porcionesMedios(medios);
    expect(p.map((x) => x.nombre)).toEqual(['Efectivo', 'Nequi', 'Datáfono']);
    expect(p.reduce((s, x) => s + x.pct, 0)).toBe(100);
    const otro = porcionesMedios(medios.map((m) => (m.id === 1 ? { ...m, valor: '0.00' } : m)));
    expect(otro.map((x) => x.color)).toEqual(p.map((x) => x.color));
    expect(p[0]!.color).toBe(COLORES_MEDIO[0]);
    expect(porcionesMedios([{ id: 1, nombre: 'Efectivo', valor: '0.00' }])[0]!.pct).toBe(0);
  });
});

describe('reportes por rango', () => {
  it('hay una tarjeta por cada reporte del contrato', () => {
    expect(Object.keys(REPORTES).sort()).toEqual([...TipoReporte.options].sort());
    expect(nombreReporte('resumen-diario')).toBe('Resumen diario');
    expect(nombreReporte('ventas-medio')).toBe('Ventas por medio de pago');
    expect(nombreReporte('otro_listado')).toBe('Otro listado');
  });

  it('calcula los rangos frecuentes, también al cambiar de año', () => {
    const r = Object.fromEntries(rangosRapidos('2026-12-16').map((x) => [x.texto, x.rango]));
    expect(r).toEqual({
      Hoy: { desde: '2026-12-16', hasta: '2026-12-16' },
      // El 16 de diciembre de 2026 es miércoles.
      'Esta semana': { desde: '2026-12-14', hasta: '2026-12-16' },
      'Este mes': { desde: '2026-12-01', hasta: '2026-12-16' },
      'Mes anterior': { desde: '2026-11-01', hasta: '2026-11-30' },
    });
    expect(rangosRapidos('2027-01-03')[3]!.rango).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-31',
    });
    // Domingo: la semana sigue siendo la que empezó el lunes.
    expect(rangosRapidos('2027-01-03')[1]!.rango.desde).toBe('2026-12-28');
  });

  it('avisa los problemas del rango', () => {
    expect(problemaRango({ desde: '2026-12-01', hasta: '2026-12-16' })).toBeNull();
    expect(problemaRango({ desde: '2026-12-02', hasta: '2026-12-01' })).toMatch(/anterior/);
    expect(problemaRango({ desde: '2025-01-01', hasta: '2026-12-01' })).toMatch(/366 días/);
    expect(problemaRango({ desde: '', hasta: '2026-12-01' })).toMatch(/dos fechas/);
  });
});

describe('campana', () => {
  it('las novedades salen como toast solo al jefe de playa y al administrador', () => {
    expect(saleComoToast('novedad', 'jefe_playa')).toBe(true);
    expect(saleComoToast('novedad', 'administrador')).toBe(true);
    expect(saleComoToast('novedad', 'secretaria')).toBe(false);
    expect(saleComoToast('vencido', 'jefe_playa')).toBe(false);
  });

  it('solo lleva a pantallas de la aplicación a las que entra el rol', () => {
    expect(destinoDe({ enlace: '/admin/cierre' }, 'jefe_playa')).toBe('/admin/cierre');
    expect(destinoDe({ enlace: '/admin/cierre' }, 'motorista')).toBeNull();
    expect(destinoDe({ enlace: 'https://ejemplo.co/admin' }, 'administrador')).toBeNull();
    expect(destinoDe({ enlace: null }, 'administrador')).toBeNull();
    // Una novedad se abre en la playa si la persona está en la playa.
    const novedad = '/admin/gastos-novedades?fecha=2026-12-29&novedad=1f0c';
    expect(destinoDe({ enlace: novedad }, 'jefe_playa')).toBe(novedad);
    expect(destinoDe({ enlace: novedad }, 'jefe_playa', true)).toBe(
      '/playa/por-aprobar?novedad=1f0c',
    );
    expect(destinoDe({ enlace: novedad }, 'motorista', true)).toBeNull();
  });

  it('el contador tiene tope y la clave VAPID se decodifica de base64url', () => {
    expect([textoContador(7), textoContador(120)]).toEqual(['7', '99+']);
    expect([...bytesDeClave('-_8B')]).toEqual([251, 255, 1]);
    expect([...bytesDeClave('AQ')]).toEqual([1]);
    expect(ROLES_PUSH).toEqual(['jefe_playa', 'planillero']);
  });
});

describe('consulta del dueño', () => {
  it('navega por meses y los nombra', () => {
    expect(nombreMes('2026-12')).toBe('diciembre de 2026');
    expect(moverMes('2026-12', 1)).toBe('2027-01');
    expect(moverMes('2026-01', -1)).toBe('2025-12');
  });

  it('la cuenta de la moto cuadra: los renglones que restan llevan al ingreso del dueño', () => {
    // Ejemplo del cliente: una salida de 60 minutos.
    const moto = {
      valor_venta: '400000.00',
      pct_empresa: '20.00',
      ingreso_empresa: '80000.00',
      neto: '320000.00',
      galones: '1.50',
      gasolina: '30000.00',
      otros_playa: '10000.00',
      planillera: '35000.00',
      almuerzo: '15000.00',
      base_calculo: '230000.00',
      motorista: '46000.00',
      ingreso_dueno: '184000.00',
    } as unknown as LiquidacionDueno['por_moto'][number];
    const filas = cuentaDeMoto(moto);
    const suma = filas.filter((f) => !f.total).reduce((s, f) => s + Number(f.valor), 0);
    expect(suma).toBe(184_000);
    expect(filas.at(-1)).toEqual({
      rotulo: 'Ingreso del dueño',
      valor: '184000.00',
      total: true,
    });
  });
});
