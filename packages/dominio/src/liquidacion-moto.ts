// T037 · Liquidación de una moto en la jornada (RN-05 a RN-09, RN-22).
import { Decimal as DecimalBase } from 'decimal.js';
import {
  type EntradaDecimal,
  Decimal,
  R,
  aGalones,
  aMonto,
  aPct,
  aTexto,
  porcentaje,
  sumar,
} from './decimal.js';
import { EntradaInvalida, entero } from './errores.js';
import { huella } from './hash.js';
import { pagoPlanillera, type RedondeoHora, type TramoPlanillera } from './planillera.js';
import {
  repartirMotoristas,
  type ParteMotorista,
  type VentasMotorista,
} from './reparto-motoristas.js';

/** Servicio no anulado de la moto en la jornada. */
export interface ServicioLiquidacion {
  /** VT(s) = plan + adicional + exceso + ajuste. */
  valorTotal: EntradaDecimal;
  /** Incluye los minutos adicionales contratados. */
  minutosContratados: number;
  minutosExceso: number;
  /** Quien lo atendió; `null` mientras no se sepa. */
  motoristaId: string | null;
  /** Ajuste aprobado por novedades, ya incluido en `valorTotal` (solo para el resumen final). */
  valorAjuste?: EntradaDecimal;
}

export interface ParametrosMoto {
  /** Porcentaje de la empresa para esta moto: el propio de la moto o el global (RN-06). */
  pctEmpresa: EntradaDecimal;
  pctMotorista: EntradaDecimal;
  pctMantenimiento: EntradaDecimal;
  precioFijoGalon: EntradaDecimal;
  baseNegativa: 'cargo_dueno';
  tramos: readonly TramoPlanillera[];
  valorHoraAdicional: EntradaDecimal;
  redondeoHora: RedondeoHora;
}

export interface EntradaMotoLiquidacion {
  motoId: string;
  servicios: readonly ServicioLiquidacion[];
  /** Galones de los tanqueos aprobados y no anulados. */
  galones: EntradaDecimal;
  /** Σ gastos no anulados de la moto de tipo «otros_playa». */
  otrosPlaya: EntradaDecimal;
  /** Σ gastos no anulados de la moto de tipo «almuerzo». */
  almuerzo: EntradaDecimal;
  /** Parte de la moto en el pago de la planillera del día. Sin ella, se calcula con los minutos de la moto. */
  planillera?: EntradaDecimal;
  /** La comisión va a la bolsa del día: la moto no la reparte entre quienes la atendieron. */
  comisionEnBolsa?: boolean;
  params: ParametrosMoto;
}

/** Resultado del reparto: lo que va a la empresa, al motorista, al fondo y al dueño. */
export interface RepartoMoto {
  ingresoEmpresa: string;
  neto: string;
  baseCalculo: string;
  motorista: string;
  mantenimiento: string;
  motoristaNeto: string;
  ingresoDueno: string;
  /** RN-22: base negativa; la línea del dueño queda retenida con el saldo a su cargo. */
  duenoRetenido: boolean;
  porMotorista: ParteMotorista[];
}

export interface SalidaMoto extends RepartoMoto {
  motoId: string;
  servicios: number;
  minutosFacturados: number;
  valorVenta: string;
  pctEmpresa: string;
  galones: string;
  gasolina: string;
  otrosPlaya: string;
  planillera: string;
  almuerzo: string;
  /** SHA-256 del cálculo de la moto (liquidacion_moto.hash_calculo). */
  hashCalculo: string;
}

/**
 * Fórmulas de RN-06, RN-08, RN-09 y RN-22 en su orden, con la gasolina ya calculada:
 * EMPRESA = R(V × pE / 100); NETO = V − EMPRESA; BASE = NETO − G − O − PL − A;
 * MOTORISTA = R(max(BASE, 0) × pM / 100); DUENO = BASE − MOTORISTA (por diferencia, RN-20).
 */
export function repartirLiquidacion(e: {
  valorVenta: EntradaDecimal;
  gasolina: EntradaDecimal;
  otrosPlaya: EntradaDecimal;
  planillera: EntradaDecimal;
  almuerzo: EntradaDecimal;
  pctEmpresa: EntradaDecimal;
  pctMotorista: EntradaDecimal;
  pctMantenimiento: EntradaDecimal;
  ventasPorMotorista: readonly VentasMotorista[];
}): RepartoMoto {
  const venta = aMonto(e.valorVenta, 'valorVenta');
  const empresa = porcentaje(venta, aPct(e.pctEmpresa, 'pctEmpresa'));
  const neto = venta.minus(empresa);
  const base = neto
    .minus(aMonto(e.gasolina, 'gasolina'))
    .minus(aMonto(e.otrosPlaya, 'otrosPlaya'))
    .minus(aMonto(e.planillera, 'planillera'))
    .minus(aMonto(e.almuerzo, 'almuerzo'));
  const motorista = porcentaje(DecimalBase.max(base, 0), aPct(e.pctMotorista, 'pctMotorista'));

  const porMotorista = repartirMotoristas({
    motorista,
    pctMantenimiento: e.pctMantenimiento,
    ventas: e.ventasPorMotorista,
  });
  // Con varios motoristas, el mantenimiento de la moto es Σ MANTENIM._k (RN-11).
  const mantenimiento =
    porMotorista.length > 0
      ? sumar(porMotorista.map((p) => new Decimal(p.mantenimiento)))
      : porcentaje(motorista, aPct(e.pctMantenimiento, 'pctMantenimiento'));

  return {
    ingresoEmpresa: aTexto(empresa),
    neto: aTexto(neto),
    baseCalculo: aTexto(base),
    motorista: aTexto(motorista),
    mantenimiento: aTexto(mantenimiento),
    motoristaNeto: aTexto(motorista.minus(mantenimiento)),
    ingresoDueno: aTexto(base.minus(motorista)),
    duenoRetenido: base.lt(0),
    porMotorista,
  };
}

/** Liquidación completa de una moto en la jornada (RN-05 a RN-09, RN-11, RN-22). */
export function liquidarMoto(e: EntradaMotoLiquidacion): SalidaMoto {
  if (e.params.baseNegativa !== 'cargo_dueno') {
    throw new EntradaInvalida(
      'baseNegativa',
      `regla desconocida «${String(e.params.baseNegativa)}»`,
    );
  }
  const ventasPorMotorista = new Map<string, DecimalBase>();
  let minutosFacturados = 0;
  const valores = e.servicios.map((s, i) => {
    const contratados = entero(s.minutosContratados, `servicios[${i}].minutosContratados`);
    const exceso = entero(s.minutosExceso, `servicios[${i}].minutosExceso`);
    const valor = aMonto(s.valorTotal, `servicios[${i}].valorTotal`);
    minutosFacturados += contratados + exceso;
    if (s.motoristaId !== null && !e.comisionEnBolsa) {
      ventasPorMotorista.set(
        s.motoristaId,
        (ventasPorMotorista.get(s.motoristaId) ?? new Decimal(0)).plus(valor),
      );
    }
    return valor;
  });

  const valorVenta = sumar(valores);
  const galones = aGalones(e.galones);
  const gasolina = R(galones.times(aMonto(e.params.precioFijoGalon, 'precioFijoGalon')));
  const otrosPlaya = aMonto(e.otrosPlaya, 'otrosPlaya');
  const almuerzo = aMonto(e.almuerzo, 'almuerzo');
  const planillera =
    e.planillera !== undefined
      ? aTexto(aMonto(e.planillera, 'planillera'))
      : pagoPlanillera({
          minutosFacturados,
          tramos: e.params.tramos,
          params: {
            valorHoraAdicional: e.params.valorHoraAdicional,
            redondeoHora: e.params.redondeoHora,
          },
        });
  const pctEmpresa = aPct(e.params.pctEmpresa, 'pctEmpresa');

  const reparto = repartirLiquidacion({
    valorVenta,
    gasolina,
    otrosPlaya,
    planillera,
    almuerzo,
    pctEmpresa,
    pctMotorista: e.params.pctMotorista,
    pctMantenimiento: e.params.pctMantenimiento,
    ventasPorMotorista: [...ventasPorMotorista].map(([motoristaId, ventas]) => ({
      motoristaId,
      ventas,
    })),
  });

  const salida: Omit<SalidaMoto, 'hashCalculo'> = {
    motoId: e.motoId,
    servicios: e.servicios.length,
    minutosFacturados,
    valorVenta: aTexto(valorVenta),
    pctEmpresa: pctEmpresa.toFixed(2),
    galones: galones.toFixed(2),
    gasolina: aTexto(gasolina),
    otrosPlaya: aTexto(otrosPlaya),
    planillera,
    almuerzo: aTexto(almuerzo),
    ...reparto,
  };
  const parametros = {
    pctMotorista: e.params.pctMotorista,
    pctMantenimiento: e.params.pctMantenimiento,
    precioFijoGalon: e.params.precioFijoGalon,
    baseNegativa: e.params.baseNegativa,
    tramos: e.params.tramos,
    valorHoraAdicional: e.params.valorHoraAdicional,
    redondeoHora: e.params.redondeoHora,
  };
  return { ...salida, hashCalculo: huella({ salida, parametros }) };
}

/** RN-09: V = EMPRESA + G + O + PL + A + MOTORISTA + DUENO, y MOTORISTA = MOTOR_NETO + MANTENIM. */
export function verificarIdentidad(
  m: Pick<
    SalidaMoto,
    | 'valorVenta'
    | 'ingresoEmpresa'
    | 'gasolina'
    | 'otrosPlaya'
    | 'planillera'
    | 'almuerzo'
    | 'motorista'
    | 'ingresoDueno'
    | 'mantenimiento'
    | 'motoristaNeto'
  >,
): boolean {
  const d = (x: string) => new Decimal(x);
  const partes = sumar(
    [
      m.ingresoEmpresa,
      m.gasolina,
      m.otrosPlaya,
      m.planillera,
      m.almuerzo,
      m.motorista,
      m.ingresoDueno,
    ].map(d),
  );
  return (
    partes.eq(d(m.valorVenta)) && d(m.motoristaNeto).plus(d(m.mantenimiento)).eq(d(m.motorista))
  );
}
