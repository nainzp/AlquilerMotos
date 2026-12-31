// T039 · Liquidación de la jornada completa (RN-10, RN-12, RN-15, RN-23, RN-24, P-L).
import { Decimal as DecimalBase } from 'decimal.js';
import { repartirAlmuerzos } from './almuerzos.js';
import { type EntradaDecimal, Decimal, aMonto, aTexto, sumar } from './decimal.js';
import { liquidarDron } from './dron.js';
import { EntradaInvalida } from './errores.js';
import { diferenciaGasolina } from './gasolina.js';
import { huella } from './hash.js';
import { liquidarMoto, type SalidaMoto, type ServicioLiquidacion } from './liquidacion-moto.js';
import type { ParametrosJornada } from './parametros.js';
import { pagoPlanillera, repartirPlanillera } from './planillera.js';
import {
  type RepartoCosto,
  almuerzosPorMoto,
  aplicarAjuste,
  repartirEnMultiplos,
} from './reparto-costos.js';
import { repartirBolsa } from './reparto-motoristas.js';

export type TipoBeneficiario =
  | 'empresa'
  | 'diferencia_gasolina'
  | 'costos_operacion'
  | 'dueno'
  | 'motorista'
  | 'planillero'
  | 'operador_dron'
  | 'fondo_mantenimiento'
  /** Ahorro voluntario que la empresa retiene a nombre del motorista (P-L). */
  | 'ahorro_motorista';

export type EstadoTransferencia = 'pendiente' | 'transferido' | 'retenido' | 'no_aplica';

/** Línea de liquidacion_beneficiario (RN-23). */
export interface LineaBeneficiario {
  tipo: TipoBeneficiario;
  duenoId?: string;
  empleadoId?: string;
  /** Moto del fondo de mantenimiento. */
  motoId?: string;
  operadorNombre?: string;
  valor: string;
  estadoTransferencia: EstadoTransferencia;
  motivoRetencion?: string;
  /** valor(N) − valor(N−1) en una reliquidación (RN-19); 0 en la primera versión. */
  deltaVersionAnterior: string;
}

export interface EntradaMotoJornada {
  motoId: string;
  duenoId: string;
  servicios: readonly ServicioLiquidacion[];
  galones: EntradaDecimal;
  otrosPlaya: EntradaDecimal;
  /** Almuerzo anotado a mano. No cuenta si la jornada tiene `almuerzo.valor_motorista`: se calcula solo. */
  almuerzo: EntradaDecimal;
  /** Lo que la oficina ajustó a mano para esta moto (RN-28), si lo hizo. */
  planilleraAjustada?: EntradaDecimal | null;
  almuerzoAjustado?: EntradaDecimal | null;
}

export interface EntradaDron {
  operadorNombre: string;
  valorProducido: EntradaDecimal;
  recaudoEnCaja: boolean;
  /** Porcentaje copiado en el registro; si falta, el del snapshot. */
  pctEmpresa?: EntradaDecimal;
}

export interface EntradaJornada {
  motos: readonly EntradaMotoJornada[];
  drones: readonly EntradaDron[];
  /** Precio real del galón confirmado para la jornada (RF-025). */
  precioRealGalon: EntradaDecimal;
  /** Motoristas que trabajan ese día: con `partes_iguales`, entre ellos se divide la bolsa de comisiones. */
  motoristasDelDia: readonly string[];
  /** Planillera de la jornada (jornada.planillero_id). */
  planilleroId: string | null;
  /**
   * Aporte voluntario de cada motorista (RN-24). Con `motorista.retiene_ahorro` (P-L) se descuenta de
   * su transferencia y la empresa lo guarda; si no, solo se anota.
   */
  ahorros: readonly { motoristaId: string; valor: EntradaDecimal }[];
  snapshot: ParametrosJornada;
  /** Arqueo, si ya se hizo: Σ esperado, Σ contado y Σ egresos de caja de todos los medios. */
  caja?: {
    esperado: EntradaDecimal;
    contado: EntradaDecimal;
    egresos: EntradaDecimal;
  };
  /**
   * Σ recargos cobrados por el medio de pago (8 % del datáfono). Entra a la caja, pero no es venta: no pasa por
   * la liquidación de las motos, ni por el pago de motoristas y dueños.
   */
  recargos?: EntradaDecimal;
}

/** Fila de la tabla de motoristas que reemplaza «Funcionario / Comisión / Ahorro / Firma» (RN-24). */
export interface FilaMotorista {
  motoristaId: string;
  comision: string;
  mantenimiento: string;
  neto: string;
  ahorro: string;
  /** Lo que se le transfiere: el neto menos el ahorro retenido (P-L), o el neto si no se retiene. */
  transferencia: string;
}

/** RN-15. Los conceptos de caja son `null` mientras no haya arqueo. */
export interface ResumenFinal {
  totalVendido: string;
  producidoDron: string;
  ingresoDuenos: string;
  ingresoEmpresaMotos: string;
  ingresoEmpresaDron: string;
  diferenciaGasolina: string;
  comisionMotoristas: string;
  fondoMantenimiento: string;
  pagoNetoMotoristas: string;
  ahorroEmpleados: string;
  /** Σ transferencias a motoristas: el pago neto menos el ahorro retenido (P-L). */
  transferenciaMotoristas: string;
  pagoPlanillera: string;
  costosOperacion: string;
  novedadesConAjuste: string;
  /** Recargo cobrado por el medio de pago, aparte de la venta y de la liquidación. */
  recargoMedios: string;
  descuadreCaja: string | null;
  totalRecaudado: string | null;
  /** Total vendido + dron en caja + recargos − egresos + descuadre = total recaudado. */
  controlCaja: boolean | null;
}

export interface SalidaJornada {
  porMoto: SalidaMoto[];
  motoristas: FilaMotorista[];
  beneficiarios: LineaBeneficiario[];
  resumenFinal: ResumenFinal;
  /** Comisión que no le tocó a nadie (sin motoristas en el día o sin saber quién atendió): impide cerrar. */
  comisionSinRepartir: string;
  /** Reparto entre las motos, en el orden de `porMoto`; `null` si ese costo no se reparte en la jornada. */
  repartos: { planillera: RepartoCosto | null; almuerzo: RepartoCosto | null };
  hashCalculo: string;
}

const MOTIVO_RETENCION = 'Base de cálculo negativa: saldo a cargo del dueño (RN-22)';

/** Acumula valores por clave conservando el orden de aparición. */
class Acumulador {
  private readonly valores = new Map<string, DecimalBase>();

  sumar(clave: string, valor: DecimalBase): void {
    this.valores.set(clave, (this.valores.get(clave) ?? new Decimal(0)).plus(valor));
  }

  entradas(): [string, DecimalBase][] {
    return [...this.valores];
  }
}

/** ¿El almuerzo se calcula por motorista (y no se anota como gasto de cada moto)? */
export function almuerzoAutomatico(p: {
  readonly 'almuerzo.valor_motorista'?: string | undefined;
}): boolean {
  return new Decimal(p['almuerzo.valor_motorista'] ?? 0).gt(0);
}

/** RN-07 y RN-28: parte de cada moto en el pago del día, o `null` si la planillera se paga por moto. */
function planilleraDelDia(e: EntradaJornada): RepartoCosto | null {
  const p = e.snapshot.parametros;
  if (p['planillera.base'] !== 'jornada') return null;
  const minutos = e.motos.map((m) =>
    m.servicios.reduce((t, s) => t + s.minutosContratados + s.minutosExceso, 0),
  );
  const pago = pagoPlanillera({
    minutosFacturados: minutos.reduce((t, m) => t + m, 0),
    tramos: e.snapshot.tramos_planillera,
    params: {
      valorHoraAdicional: p['planillera.valor_hora_adicional'],
      redondeoHora: p['planillera.redondeo_hora'],
    },
  });
  const activas = minutos.map((m) => m > 0);
  return aplicarAjuste({
    propuestos:
      p['planillera.reparto'] === 'iguales_por_moto'
        ? repartirEnMultiplos({
            total: pago,
            multiplo: p['planillera.reparto_multiplo'] ?? '1',
            activas,
          })
        : repartirPlanillera({ pago, minutos }),
    ajustes: e.motos.map((m) => m.planilleraAjustada),
    activas,
  });
}

/** RN-26 y RN-28: almuerzos de los motoristas del día, o `null` si se anotan como gasto de cada moto. */
function almuerzosDelDia(e: EntradaJornada, motoristas: number): RepartoCosto | null {
  const p = e.snapshot.parametros;
  if (!almuerzoAutomatico(p)) return null;
  const valorPorMotorista = p['almuerzo.valor_motorista']!;
  const servicios = e.motos.map((m) => m.servicios.length);
  const activas = servicios.map((n) => n > 0);
  return aplicarAjuste({
    propuestos:
      p['almuerzo.reparto'] === 'uno_por_moto'
        ? almuerzosPorMoto({ valorPorMotorista, motoristas, activas })
        : repartirAlmuerzos({ valorPorMotorista, motoristas, servicios }),
    ajustes: e.motos.map((m) => m.almuerzoAjustado),
    activas,
  });
}

export function liquidarJornada(e: EntradaJornada): SalidaJornada {
  const p = e.snapshot.parametros;
  const tramos = e.snapshot.tramos_planillera;
  const enBolsa = p['motorista.reparto'] === 'partes_iguales';

  const motoristasDelDia = [...new Set(e.motoristasDelDia)];
  const almuerzos = almuerzosDelDia(e, motoristasDelDia.length);
  const planilleras = planilleraDelDia(e);

  const porMoto = e.motos.map((m, i) =>
    liquidarMoto({
      motoId: m.motoId,
      servicios: m.servicios,
      galones: m.galones,
      otrosPlaya: m.otrosPlaya,
      almuerzo: almuerzos ? almuerzos.valores[i]! : m.almuerzo,
      comisionEnBolsa: enBolsa,
      ...(planilleras ? { planillera: planilleras.valores[i]! } : {}),
      params: {
        pctEmpresa: e.snapshot.porcentaje_empresa_por_moto[m.motoId] ?? p['empresa.porcentaje'],
        pctMotorista: p['motorista.porcentaje'],
        pctMantenimiento: p['mantenimiento.porcentaje'],
        precioFijoGalon: p['gasolina.precio_fijo_galon'],
        baseNegativa: p['liquidacion.base_negativa'],
        tramos,
        valorHoraAdicional: p['planillera.valor_hora_adicional'],
        redondeoHora: p['planillera.redondeo_hora'],
      },
    }),
  );
  const drones = e.drones.map((d) => ({
    ...d,
    ...liquidarDron({
      valorProducido: d.valorProducido,
      pctEmpresa: d.pctEmpresa ?? p['dron.porcentaje_empresa'],
    }),
  }));

  const total = (f: (m: SalidaMoto) => string) => sumar(porMoto.map((m) => new Decimal(f(m))));
  const totalVendido = total((m) => m.valorVenta);
  const empresaMotos = total((m) => m.ingresoEmpresa);
  const sumaGasolina = total((m) => m.gasolina);
  const otrosYAlmuerzo = total((m) => m.otrosPlaya).plus(total((m) => m.almuerzo));
  const planillera = total((m) => m.planillera);
  const comision = total((m) => m.motorista);
  const fondo = total((m) => m.mantenimiento);
  const netoMotoristas = total((m) => m.motoristaNeto);
  const duenos = total((m) => m.ingresoDueno);
  const producidoDron = sumar(drones.map((d) => aMonto(d.valorProducido)));
  const empresaDron = sumar(drones.map((d) => new Decimal(d.empresa)));

  const gasolina = diferenciaGasolina({
    sumaGasolinaMotos: sumaGasolina,
    galonesTotales: total((m) => m.galones),
    precioRealGalon: e.precioRealGalon,
  });
  const costosOperacion = new Decimal(gasolina.costoReal).plus(otrosYAlmuerzo);

  // Líneas de beneficiario (RN-23). Las de la empresa no se transfieren; las demás, solo si no son $0.
  const beneficiarios: LineaBeneficiario[] = [];
  const linea = (
    l: Omit<LineaBeneficiario, 'valor' | 'deltaVersionAnterior'>,
    valor: DecimalBase,
  ) => beneficiarios.push({ ...l, valor: aTexto(valor), deltaVersionAnterior: '0.00' });
  const lineaSiNoCero = (
    l: Omit<LineaBeneficiario, 'valor' | 'deltaVersionAnterior'>,
    valor: DecimalBase,
  ) => {
    if (!valor.isZero()) linea(l, valor);
  };

  linea({ tipo: 'empresa', estadoTransferencia: 'no_aplica' }, empresaMotos.plus(empresaDron));
  linea(
    { tipo: 'diferencia_gasolina', estadoTransferencia: 'no_aplica' },
    new Decimal(gasolina.diferencia),
  );
  linea({ tipo: 'costos_operacion', estadoTransferencia: 'no_aplica' }, costosOperacion);

  const porDueno = new Acumulador();
  e.motos.forEach((m, i) => porDueno.sumar(m.duenoId, new Decimal(porMoto[i]!.ingresoDueno)));
  for (const [duenoId, valor] of porDueno.entradas()) {
    lineaSiNoCero(
      valor.isNegative()
        ? {
            tipo: 'dueno',
            duenoId,
            estadoTransferencia: 'retenido',
            motivoRetencion: MOTIVO_RETENCION,
          }
        : { tipo: 'dueno', duenoId, estadoTransferencia: 'pendiente' },
      valor,
    );
  }

  const comisiones = new Acumulador();
  const mantenimientos = new Acumulador();
  const netos = new Acumulador();
  const partes = enBolsa
    ? repartirBolsa({
        comision,
        mantenimiento: fondo,
        motoristas: motoristasDelDia,
      })
    : porMoto.flatMap((m) =>
        m.porMotorista.map((x) => ({
          motoristaId: x.motoristaId,
          comision: x.motorista,
          mantenimiento: x.mantenimiento,
          neto: x.motoristaNeto,
        })),
      );
  for (const parte of partes) {
    comisiones.sumar(parte.motoristaId, new Decimal(parte.comision));
    mantenimientos.sumar(parte.motoristaId, new Decimal(parte.mantenimiento));
    netos.sumar(parte.motoristaId, new Decimal(parte.neto));
  }
  const sinRepartir = comision.minus(sumar(comisiones.entradas().map(([, v]) => v)));
  const ahorros = new Acumulador();
  e.ahorros.forEach((a, i) => {
    const valor = aMonto(a.valor, `ahorros[${i}].valor`);
    if (!valor.isInteger())
      throw new EntradaInvalida(`ahorros[${i}].valor`, 'el ahorro va en pesos enteros');
    ahorros.sumar(a.motoristaId, valor);
  });
  const valorDe = (acc: Acumulador, id: string) =>
    acc.entradas().find(([k]) => k === id)?.[1] ?? new Decimal(0);

  // P-L: el ahorro retenido sale de la transferencia del motorista y queda en una línea propia que
  // no se transfiere (se entrega cuando el motorista lo pide). Las dos suman su pago neto (RN-23).
  const retiene = p['motorista.retiene_ahorro'];
  const retenidoDe = (id: string) => (retiene ? valorDe(ahorros, id) : new Decimal(0));
  if (retiene) {
    for (const [id, ahorro] of ahorros.entradas()) {
      if (ahorro.gt(valorDe(netos, id))) {
        throw new EntradaInvalida(
          'ahorros',
          `el ahorro de ${id} supera su pago neto del día y no se le puede descontar`,
        );
      }
    }
  }
  for (const [empleadoId, neto] of netos.entradas()) {
    const retenido = retenidoDe(empleadoId);
    lineaSiNoCero(
      { tipo: 'motorista', empleadoId, estadoTransferencia: 'pendiente' },
      neto.minus(retenido),
    );
    lineaSiNoCero(
      { tipo: 'ahorro_motorista', empleadoId, estadoTransferencia: 'no_aplica' },
      retenido,
    );
  }
  for (const m of porMoto) {
    lineaSiNoCero(
      { tipo: 'fondo_mantenimiento', motoId: m.motoId, estadoTransferencia: 'no_aplica' },
      new Decimal(m.mantenimiento),
    );
  }
  if (!planillera.isZero()) {
    if (!e.planilleroId) {
      throw new EntradaInvalida(
        'planilleroId',
        'hay pago de planillera y la jornada no tiene planillera',
      );
    }
    linea(
      { tipo: 'planillero', empleadoId: e.planilleroId, estadoTransferencia: 'pendiente' },
      planillera,
    );
  }
  // Si el dron no entra a la caja, el operador ya tiene su parte: la línea no se transfiere (RN-10).
  const operadores = new Acumulador();
  for (const d of drones)
    operadores.sumar(`${d.recaudoEnCaja}|${d.operadorNombre}`, new Decimal(d.operador));
  for (const [clave, valor] of operadores.entradas()) {
    const [enCaja, operadorNombre] = [
      clave.startsWith('true|'),
      clave.slice(clave.indexOf('|') + 1),
    ];
    linea(
      {
        tipo: 'operador_dron',
        operadorNombre,
        estadoTransferencia: enCaja ? 'pendiente' : 'no_aplica',
      },
      valor,
    );
  }

  // Tabla de motoristas (RN-24): todos los que manejaron y los que solo anotaron ahorro.
  const ids = [...new Set([...comisiones.entradas(), ...ahorros.entradas()].map(([id]) => id))];
  const motoristas: FilaMotorista[] = ids.map((id) => ({
    motoristaId: id,
    comision: aTexto(valorDe(comisiones, id)),
    mantenimiento: aTexto(valorDe(mantenimientos, id)),
    neto: aTexto(valorDe(netos, id)),
    ahorro: aTexto(valorDe(ahorros, id)),
    transferencia: aTexto(valorDe(netos, id).minus(retenidoDe(id))),
  }));
  const ahorroTotal = sumar(ahorros.entradas().map(([, v]) => v));
  const transferenciaMotoristas = netoMotoristas.minus(retiene ? ahorroTotal : 0);

  const ajustes = sumar(
    e.motos.flatMap((m) =>
      m.servicios.map((s, i) => aMonto(s.valorAjuste ?? '0', `servicios[${i}].valorAjuste`)),
    ),
  );

  const recargos = aMonto(e.recargos ?? '0', 'recargos');
  let caja: Pick<ResumenFinal, 'descuadreCaja' | 'totalRecaudado' | 'controlCaja'> = {
    descuadreCaja: null,
    totalRecaudado: null,
    controlCaja: null,
  };
  if (e.caja) {
    const contado = aMonto(e.caja.contado, 'caja.contado');
    const descuadre = contado.minus(aMonto(e.caja.esperado, 'caja.esperado'));
    // Con recaudo en caja entra el total producido; si cobra el operador, entra a caja el porcentaje empresa.
    const dronEnCaja = sumar(
      drones.map((d) => (d.recaudoEnCaja ? aMonto(d.valorProducido) : new Decimal(d.empresa))),
    );
    const control = totalVendido
      .plus(dronEnCaja)
      .plus(recargos)
      .minus(aMonto(e.caja.egresos, 'caja.egresos'))
      .plus(descuadre);
    caja = {
      descuadreCaja: aTexto(descuadre),
      totalRecaudado: aTexto(contado),
      controlCaja: control.eq(contado),
    };
  }

  const resumenFinal: ResumenFinal = {
    totalVendido: aTexto(totalVendido),
    producidoDron: aTexto(producidoDron),
    ingresoDuenos: aTexto(duenos),
    ingresoEmpresaMotos: aTexto(empresaMotos),
    ingresoEmpresaDron: aTexto(empresaDron),
    diferenciaGasolina: gasolina.diferencia,
    comisionMotoristas: aTexto(comision),
    fondoMantenimiento: aTexto(fondo),
    pagoNetoMotoristas: aTexto(netoMotoristas),
    ahorroEmpleados: aTexto(ahorroTotal),
    transferenciaMotoristas: aTexto(transferenciaMotoristas),
    pagoPlanillera: aTexto(planillera),
    costosOperacion: aTexto(costosOperacion),
    novedadesConAjuste: aTexto(ajustes),
    recargoMedios: aTexto(recargos),
    ...caja,
  };

  return {
    porMoto,
    motoristas,
    beneficiarios,
    resumenFinal,
    comisionSinRepartir: aTexto(sinRepartir),
    repartos: { planillera: planilleras, almuerzo: almuerzos },
    hashCalculo: huella({
      fecha: e.snapshot.fecha,
      porMoto,
      motoristas,
      beneficiarios,
      resumenFinal,
    }),
  };
}
