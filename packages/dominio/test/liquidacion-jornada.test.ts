// T032 · Liquidación de la jornada (RN-15, RN-23, RN-24): ejemplo 3, CP-25 y huella.
import { describe, expect, it } from 'vitest';
import { EntradaInvalida, liquidarJornada, type LineaBeneficiario } from '../src/index.js';
import { EJEMPLO_2, EJEMPLO_3, SNAPSHOT } from './fixtures.js';

const resumir = (l: LineaBeneficiario) => [
  l.tipo,
  l.duenoId ?? l.empleadoId ?? l.motoId ?? l.operadorNombre ?? null,
  l.valor,
  l.estadoTransferencia,
];

describe('liquidarJornada', () => {
  it('ejemplo 3: ocho líneas de beneficiario que suman $972.000', () => {
    const r = liquidarJornada(EJEMPLO_3);
    expect(r.beneficiarios.map(resumir)).toEqual([
      ['empresa', null, '194400.00', 'no_aplica'],
      ['diferencia_gasolina', null, '8000.00', 'no_aplica'],
      ['costos_operacion', null, '157000.00', 'no_aplica'],
      ['dueno', 'dueno-1', '270080.00', 'pendiente'],
      ['motorista', 'mot-1', '60768.00', 'pendiente'],
      ['fondo_mantenimiento', 'moto-esc2', '6752.00', 'no_aplica'],
      ['planillero', 'pla-1', '35000.00', 'pendiente'],
      ['operador_dron', 'Operador del dron', '240000.00', 'pendiente'],
    ]);
    const suma = r.beneficiarios.reduce((s, l) => s + Math.round(+l.valor), 0);
    expect(suma).toBe(972000);
  });

  it('cumple las comprobaciones de RN-23', () => {
    const r = liquidarJornada(EJEMPLO_3);
    const valor = (tipo: string) =>
      r.beneficiarios.filter((l) => l.tipo === tipo).reduce((s, l) => s + Math.round(+l.valor), 0);
    const moto = r.porMoto[0]!;
    // diferencia_gasolina + costos_operacion = Σ (G + O + A)
    expect(valor('diferencia_gasolina') + valor('costos_operacion')).toBe(
      Math.round(+moto.gasolina) + Math.round(+moto.otrosPlaya) + Math.round(+moto.almuerzo),
    );
    // motorista + fondo_mantenimiento = Σ MOTORISTA
    expect(valor('motorista') + valor('fondo_mantenimiento')).toBe(Math.round(+moto.motorista));
  });

  it('resumen final (RN-15) y control de caja', () => {
    const r = liquidarJornada(EJEMPLO_3);
    expect(r.resumenFinal).toEqual({
      totalVendido: '672000.00',
      producidoDron: '300000.00',
      ingresoDuenos: '270080.00',
      ingresoEmpresaMotos: '134400.00',
      ingresoEmpresaDron: '60000.00',
      diferenciaGasolina: '8000.00',
      comisionMotoristas: '67520.00',
      fondoMantenimiento: '6752.00',
      pagoNetoMotoristas: '60768.00',
      ahorroEmpleados: '0.00',
      transferenciaMotoristas: '60768.00',
      pagoPlanillera: '35000.00',
      costosOperacion: '157000.00',
      novedadesConAjuste: '0.00',
      descuadreCaja: '0.00',
      recargoMedios: '0.00',
      totalRecaudado: '947000.00',
      controlCaja: true,
    });
  });

  it('el control de caja falla si lo esperado no cubre lo vendido', () => {
    const r = liquidarJornada({
      ...EJEMPLO_3,
      caja: { esperado: '937000', contado: '937000', egresos: '25000' },
    });
    expect(r.resumenFinal.controlCaja).toBe(false);
    expect(r.resumenFinal.descuadreCaja).toBe('0.00');
  });

  it('sin datos de caja el control queda sin evaluar', () => {
    const r = liquidarJornada(EJEMPLO_2);
    expect(r.resumenFinal.controlCaja).toBeNull();
    expect(r.resumenFinal.totalRecaudado).toBeNull();
    expect(r.resumenFinal.descuadreCaja).toBeNull();
  });

  it('CP-25 (P-L): la empresa retiene el ahorro; sale de la transferencia y queda en su línea', () => {
    const r = liquidarJornada({
      ...EJEMPLO_3,
      ahorros: [{ motoristaId: 'mot-1', valor: '10000' }],
    });
    expect(r.resumenFinal.ahorroEmpleados).toBe('10000.00');
    expect(r.resumenFinal.pagoNetoMotoristas).toBe('60768.00');
    expect(r.resumenFinal.transferenciaMotoristas).toBe('50768.00');
    expect(r.beneficiarios.filter((l) => l.empleadoId === 'mot-1').map(resumir)).toEqual([
      ['motorista', 'mot-1', '50768.00', 'pendiente'],
      ['ahorro_motorista', 'mot-1', '10000.00', 'no_aplica'],
    ]);
    // Las líneas siguen sumando lo vendido más el dron (RN-23).
    expect(r.beneficiarios.reduce((s, l) => s + Math.round(+l.valor), 0)).toBe(972000);
    expect(r.motoristas).toEqual([
      {
        motoristaId: 'mot-1',
        comision: '67520.00',
        mantenimiento: '6752.00',
        neto: '60768.00',
        ahorro: '10000.00',
        transferencia: '50768.00',
      },
    ]);
  });

  it('no retiene un ahorro mayor que el pago neto del motorista', () => {
    expect(() =>
      liquidarJornada({ ...EJEMPLO_3, ahorros: [{ motoristaId: 'mot-1', valor: '60769' }] }),
    ).toThrow(EntradaInvalida);
    // Igual al neto sí: la transferencia queda en $0 y no genera línea de motorista.
    const r = liquidarJornada({
      ...EJEMPLO_3,
      ahorros: [{ motoristaId: 'mot-1', valor: '60768' }],
    });
    expect(r.beneficiarios.filter((l) => l.empleadoId === 'mot-1').map((l) => l.tipo)).toEqual([
      'ahorro_motorista',
    ]);
    // Quien no manejó en el día no tiene de dónde retener.
    expect(() =>
      liquidarJornada({ ...EJEMPLO_2, ahorros: [{ motoristaId: 'mot-9', valor: '5000' }] }),
    ).toThrow(EntradaInvalida);
  });

  describe('sin retención (motorista.retiene_ahorro = false)', () => {
    const sinRetencion = {
      ...SNAPSHOT,
      parametros: { ...SNAPSHOT.parametros, 'motorista.retiene_ahorro': false },
    };

    it('el ahorro solo se anota: va al resumen y a la tabla, sin línea propia', () => {
      const r = liquidarJornada({
        ...EJEMPLO_3,
        snapshot: sinRetencion,
        ahorros: [{ motoristaId: 'mot-1', valor: '10000' }],
      });
      expect(r.resumenFinal.ahorroEmpleados).toBe('10000.00');
      expect(r.resumenFinal.transferenciaMotoristas).toBe('60768.00');
      expect(r.beneficiarios.find((l) => l.tipo === 'motorista')?.valor).toBe('60768.00');
      expect(r.beneficiarios).toHaveLength(8);
      expect(r.motoristas[0]).toMatchObject({ ahorro: '10000.00', transferencia: '60768.00' });
    });

    it('un motorista que solo registra ahorro aparece en la tabla con comisión $0', () => {
      const r = liquidarJornada({
        ...EJEMPLO_2,
        snapshot: sinRetencion,
        ahorros: [{ motoristaId: 'mot-9', valor: '5000' }],
      });
      expect(r.motoristas).toContainEqual({
        motoristaId: 'mot-9',
        comision: '0.00',
        mantenimiento: '0.00',
        neto: '0.00',
        ahorro: '5000.00',
        transferencia: '0.00',
      });
    });
  });

  it('rechaza un ahorro con centavos', () => {
    expect(() =>
      liquidarJornada({ ...EJEMPLO_2, ahorros: [{ motoristaId: 'mot-1', valor: '100.50' }] }),
    ).toThrow(EntradaInvalida);
  });

  it('suma las motos de un mismo dueño en una sola línea y retiene la que queda negativa', () => {
    const r = liquidarJornada({
      ...EJEMPLO_2,
      motos: [
        ...EJEMPLO_2.motos,
        {
          motoId: 'moto-cel',
          duenoId: 'dueno-2',
          servicios: [
            {
              valorTotal: '120000',
              minutosContratados: 15,
              minutosExceso: 0,
              motoristaId: 'mot-2',
            },
          ],
          galones: '5',
          otrosPlaya: '20000',
          almuerzo: '0',
        },
        {
          motoId: 'moto-mel1',
          duenoId: 'dueno-1',
          servicios: [
            {
              valorTotal: '400000',
              minutosContratados: 60,
              minutosExceso: 0,
              motoristaId: 'mot-2',
              valorAjuste: '-10000',
            },
          ],
          galones: '2',
          otrosPlaya: '0',
          almuerzo: '0',
        },
      ],
      snapshot: { ...SNAPSHOT, porcentaje_empresa_por_moto: { 'moto-mel1': '25' } },
    });
    const duenos = r.beneficiarios.filter((l) => l.tipo === 'dueno');
    expect(duenos.map((l) => [l.duenoId, l.estadoTransferencia])).toEqual([
      ['dueno-1', 'pendiente'],
      ['dueno-2', 'retenido'],
    ]);
    expect(duenos[1]!.valor).toBe('-46500.00');
    expect(duenos[1]!.motivoRetencion).toMatch(/RN-22/);
    expect(r.porMoto.find((m) => m.motoId === 'moto-mel1')?.pctEmpresa).toBe('25.00');
    expect(r.resumenFinal.novedadesConAjuste).toBe('-10000.00');
    // La planillera cobra por cada moto: $35.000 × 3.
    expect(r.resumenFinal.pagoPlanillera).toBe('105000.00');
    // Sin línea de fondo ni de motorista para la moto con base negativa.
    expect(
      r.beneficiarios.filter((l) => l.tipo === 'fondo_mantenimiento').map((l) => l.motoId),
    ).toEqual(['moto-esc2', 'moto-mel1']);
  });

  it('un dron que no entra a la caja no genera transferencia al operador pero su parte empresa sí entra a caja (RN-10)', () => {
    // Vendido $672.000 + parte empresa del dron $75.000 (25 % de $300.000) − egresos $25.000 = $722.000.
    const r = liquidarJornada({
      ...EJEMPLO_2,
      drones: [
        {
          operadorNombre: 'Operador del dron',
          valorProducido: '300000',
          recaudoEnCaja: false,
          pctEmpresa: '25',
        },
      ],
      caja: { esperado: '722000', contado: '722000', egresos: '25000' },
    });
    const operador = r.beneficiarios.find((l) => l.tipo === 'operador_dron');
    expect(operador).toMatchObject({ valor: '225000.00', estadoTransferencia: 'no_aplica' });
    expect(r.resumenFinal.ingresoEmpresaDron).toBe('75000.00');
    expect(r.resumenFinal.controlCaja).toBe(true);
  });

  it('agrupa los registros de dron por operador', () => {
    const r = liquidarJornada({
      ...EJEMPLO_2,
      drones: [
        { operadorNombre: 'Operador A', valorProducido: '100000', recaudoEnCaja: true },
        { operadorNombre: 'Operador A', valorProducido: '50000', recaudoEnCaja: true },
      ],
    });
    expect(r.beneficiarios.filter((l) => l.tipo === 'operador_dron').map((l) => l.valor)).toEqual([
      '120000.00',
    ]);
  });

  it('exige la planillera de la jornada si hay pago de planillera', () => {
    expect(() => liquidarJornada({ ...EJEMPLO_2, planilleroId: null })).toThrow(EntradaInvalida);
    const sinServicios = liquidarJornada({
      ...EJEMPLO_2,
      planilleroId: null,
      motos: [
        { ...EJEMPLO_2.motos[0]!, servicios: [], galones: '0', otrosPlaya: '0', almuerzo: '0' },
      ],
    });
    expect(sinServicios.beneficiarios.map((l) => l.tipo)).toEqual([
      'empresa',
      'diferencia_gasolina',
      'costos_operacion',
    ]);
  });

  it('la misma entrada produce la misma huella', () => {
    expect(liquidarJornada(EJEMPLO_3).hashCalculo).toBe(liquidarJornada(EJEMPLO_3).hashCalculo);
    expect(liquidarJornada(EJEMPLO_3).hashCalculo).not.toBe(liquidarJornada(EJEMPLO_2).hashCalculo);
  });
});

it('el recargo del datáfono entra al control de caja y no cambia a ningún beneficiario', () => {
  const caja = { contado: '956600', esperado: '956600', egresos: '25000' };
  const sin = liquidarJornada(EJEMPLO_3);
  const con = liquidarJornada({ ...EJEMPLO_3, recargos: '9600', caja });
  expect(con.resumenFinal).toMatchObject({
    recargoMedios: '9600.00',
    totalRecaudado: '956600.00',
    controlCaja: true,
  });
  expect(con.beneficiarios).toEqual(sin.beneficiarios);
});
