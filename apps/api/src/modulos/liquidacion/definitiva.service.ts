// T122 (base de T136) · Guarda la liquidación definitiva versión N de una jornada: una fila por moto en
// `liquidacion_moto`, una línea por beneficiario en `liquidacion_beneficiario` (RN-23), con el delta
// contra la versión anterior si N > 1 (RN-19, T040), y la instantánea inmutable en `liquidacion_version`
// (NEG-04, PERF-03). La llama la aprobación del cierre (fase 7) dentro de su transacción.
import { Injectable } from '@nestjs/common';
import type { LiquidacionMoto, LiquidacionMotorista, ParteMotoristaMoto } from '@malibu/contratos';
import { type LineaBeneficiario, deltaBeneficiarios } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { iso } from '../../comun/listados.js';
import {
  type Calculo,
  CargadorLiquidacion,
  MENSAJE_SIN_REPARTIR,
  ahorroDe,
  sinRepartir,
} from './cargador.service.js';
import { monto } from './lineas.js';
import { resumenFinal } from './liquidacion.service.js';

const CERO = '0.00';

export type MotoristaInstantanea = Omit<LiquidacionMotorista, 'saldo_ahorro'>;

export interface DetalleMotoInstantanea {
  dueno_retenido: boolean;
  por_motorista: LiquidacionMoto['por_motorista'];
}

function construirInstantanea(calculo: Calculo): {
  motoristas: MotoristaInstantanea[];
  porMotoristaMoto: Record<string, DetalleMotoInstantanea>;
} {
  const { datos, salida } = calculo;
  const nombreEmp = (id: string) => datos.empleados.get(id) ?? '';
  const porMotoristaMoto: Record<string, DetalleMotoInstantanea> = {};
  for (const m of salida.porMoto) {
    porMotoristaMoto[m.motoId] = {
      dueno_retenido: m.duenoRetenido,
      por_motorista: m.porMotorista.map((p) => ({
        motorista: { id: p.motoristaId, nombre: nombreEmp(p.motoristaId) },
        ventas: p.ventas,
        comision: p.motorista,
        mantenimiento: p.mantenimiento,
        neto: p.motoristaNeto,
      })),
    };
  }
  const ids = [
    ...new Set([...salida.motoristas.map((m) => m.motoristaId), ...datos.motoristas.keys()]),
  ];
  const motoristas: MotoristaInstantanea[] = ids
    .map((id) => {
      const fila = salida.motoristas.find((m) => m.motoristaId === id);
      const registrado = datos.motoristas.get(id);
      const neto = fila?.neto ?? CERO;
      const por_moto: ParteMotoristaMoto[] = salida.porMoto.flatMap((m) => {
        const info = datos.motos.find((x) => x.id === m.motoId)!;
        return m.porMotorista
          .filter((p) => p.motoristaId === id)
          .map((p) => ({
            moto: { id: info.id, nombre: info.nombre },
            ventas: p.ventas,
            comision: p.motorista,
            mantenimiento: p.mantenimiento,
            neto: p.motoristaNeto,
          }));
      });
      return {
        motorista: { id, nombre: nombreEmp(id) },
        por_moto,
        comision: fila?.comision ?? CERO,
        mantenimiento: fila?.mantenimiento ?? CERO,
        neto,
        ahorro: ahorroDe(datos, id),
        ahorro_excede_neto: calculo.excedidos.has(id),
        transferencia: fila?.transferencia ?? neto,
        firma: {
          estado: registrado?.hashFirma ? ('firmada' as const) : ('pendiente' as const),
          firmado_en: registrado?.hashFirma ? iso(registrado.firmadoEn) : null,
        },
      };
    })
    .sort((a, b) => a.motorista.nombre.localeCompare(b.motorista.nombre, 'es'));
  return { motoristas, porMotoristaMoto };
}

@Injectable()
export class DefinitivaService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
  ) {}

  async guardar(jornadaId: string, version: number, calculoPrevio?: Calculo): Promise<Calculo> {
    const bd = this.unidad.bd;
    const calculo = calculoPrevio ?? (await this.cargador.liquidar(jornadaId));
    if (calculo.excedidos.size > 0) {
      throw new ErrorNegocio(
        422,
        'AHORRO_SUPERA_NETO',
        'Hay motoristas con un ahorro mayor que su pago neto: corríjalo antes de liquidar',
      );
    }
    if (sinRepartir(calculo)) {
      throw new ErrorNegocio(422, 'COMISION_SIN_REPARTIR', MENSAJE_SIN_REPARTIR(calculo));
    }
    const { salida, datos } = calculo;

    let lineas: LineaBeneficiario[] = salida.beneficiarios;
    if (version > 1) {
      const anteriores = await bd
        .selectFrom('liquidacion_beneficiario')
        .select([
          'tipo',
          'dueno_id',
          'empleado_id',
          'moto_id',
          'operador_nombre',
          'valor',
          'estado_transferencia',
        ])
        .where('jornada_id', '=', jornadaId)
        .where('version', '=', version - 1)
        .execute();
      lineas = deltaBeneficiarios(
        anteriores.map((a) => ({
          tipo: a.tipo,
          duenoId: a.dueno_id ?? undefined,
          empleadoId: a.empleado_id ?? undefined,
          motoId: a.moto_id ?? undefined,
          operadorNombre: a.operador_nombre ?? undefined,
          valor: monto(a.valor),
          estadoTransferencia: a.estado_transferencia,
          deltaVersionAnterior: '0.00',
        })),
        salida.beneficiarios,
      );
    }

    if (salida.porMoto.length > 0) {
      await bd
        .insertInto('liquidacion_moto')
        .values(
          salida.porMoto.map((m) => ({
            jornada_id: jornadaId,
            moto_id: m.motoId,
            version,
            servicios: m.servicios,
            minutos_facturados: m.minutosFacturados,
            valor_venta: m.valorVenta,
            pct_empresa: m.pctEmpresa,
            ingreso_empresa: m.ingresoEmpresa,
            neto: m.neto,
            galones: m.galones,
            gasolina: m.gasolina,
            otros_playa: m.otrosPlaya,
            planillera: m.planillera,
            almuerzo: m.almuerzo,
            base_calculo: m.baseCalculo,
            motorista: m.motorista,
            mantenimiento: m.mantenimiento,
            motorista_neto: m.motoristaNeto,
            ingreso_dueno: m.ingresoDueno,
            parametros: JSON.stringify(datos.jornada.snapshot),
            hash_calculo: m.hashCalculo,
          })),
        )
        .execute();
    }
    if (lineas.length > 0) {
      await bd
        .insertInto('liquidacion_beneficiario')
        .values(
          lineas.map((l) => ({
            jornada_id: jornadaId,
            version,
            tipo: l.tipo,
            dueno_id: l.duenoId ?? null,
            empleado_id: l.empleadoId ?? null,
            moto_id: l.motoId ?? null,
            operador_nombre: l.operadorNombre ?? null,
            valor: l.valor,
            delta_version_anterior: l.deltaVersionAnterior,
            estado_transferencia: l.estadoTransferencia,
            motivo_retencion: l.motivoRetencion ?? null,
          })),
        )
        .execute();
    }
    const { motoristas, porMotoristaMoto } = construirInstantanea(calculo);
    await bd
      .insertInto('liquidacion_version')
      .values({
        jornada_id: jornadaId,
        version,
        hash_calculo: salida.hashCalculo,
        resumen_final: JSON.stringify(resumenFinal(calculo)),
        motoristas: JSON.stringify(motoristas),
        por_motorista_moto: JSON.stringify(porMotoristaMoto),
      })
      .execute();
    return calculo;
  }
}
