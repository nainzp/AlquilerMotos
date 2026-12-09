// T122 (base de T136) · Guarda la liquidación definitiva versión N de una jornada: una fila por moto en
// `liquidacion_moto` y una línea por beneficiario en `liquidacion_beneficiario` (RN-23), con el delta
// contra la versión anterior si N > 1 (RN-19, T040). La llama la aprobación del cierre (fase 7) dentro
// de su transacción; las restricciones de la tabla verifican la identidad de cuadre (RN-09).
import { Injectable } from '@nestjs/common';
import { type LineaBeneficiario, deltaBeneficiarios } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { type Calculo, CargadorLiquidacion } from './cargador.service.js';
import { monto } from './lineas.js';

@Injectable()
export class DefinitivaService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
  ) {}

  async guardar(jornadaId: string, version: number): Promise<Calculo> {
    const bd = this.unidad.bd;
    const calculo = await this.cargador.liquidar(jornadaId);
    if (calculo.excedidos.size > 0) {
      throw new ErrorNegocio(
        422,
        'AHORRO_SUPERA_NETO',
        'Hay motoristas con un ahorro mayor que su pago neto: corríjalo antes de liquidar',
      );
    }
    const { salida, datos } = calculo;

    let lineas: LineaBeneficiario[] = salida.beneficiarios;
    if (version > 1) {
      const anteriores = await bd
        .selectFrom('liquidacion_beneficiario')
        .select(['tipo', 'dueno_id', 'empleado_id', 'moto_id', 'operador_nombre', 'valor'])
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
          estadoTransferencia: 'pendiente',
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
    return calculo;
  }
}
