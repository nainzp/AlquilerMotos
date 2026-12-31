// RF-076 · Reparto de la planillera y de los almuerzos entre las motos (RN-28). El Sistema propone y la oficina
// puede cambiar cuánto asume cada moto mientras la jornada no esté cerrada. El total del día no cambia: lo fija el
// motor. Si después cambia un alquiler o la lista de motoristas y el ajuste ya no cuadra, hay que revisarlo.
import { Injectable } from '@nestjs/common';
import type { RepartoCostosEntrada } from '@malibu/contratos';
import { Decimal, type RepartoCosto } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorAcceso, ErrorNegocio } from '../../comun/errores.js';
import type { Alcance } from '../../comun/permisos.js';
import { pesos } from '../../comun/pesos.js';
import { CambiosLiquidacion } from './cambios.service.js';
import { type Calculo, CargadorLiquidacion } from './cargador.service.js';

const COSTOS = {
  planillera: { nombre: 'la planillera', columna: 'planillera_ajuste' },
  almuerzo: { nombre: 'los almuerzos', columna: 'almuerzo_ajuste' },
} as const;
type Costo = keyof typeof COSTOS;
const LISTA = Object.keys(COSTOS) as Costo[];

/** Repartos ajustados a mano que ya no suman el total del día. */
export function repartosVencidos(c: Calculo): string[] {
  return LISTA.filter((k) => c.salida.repartos[k]?.estado === 'vencido').map(
    (k) => COSTOS[k].nombre,
  );
}

export const mensajeRepartoVencido = (costos: string[]) =>
  `El reparto de ${costos.join(' y de ')} hecho a mano ya no cuadra porque cambió el día: revíselo o vuelva al propuesto`;

@Injectable()
export class RepartoService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
    private readonly cambios: CambiosLiquidacion,
  ) {}

  async ajustar(
    alcance: Alcance | undefined,
    jornadaId: string,
    entrada: RepartoCostosEntrada,
  ): Promise<void> {
    if (alcance !== 'todo') {
      throw new ErrorAcceso('FUERA_DE_ALCANCE', 'El reparto entre las motos es de la oficina');
    }
    const bd = this.unidad.bd;
    // Un reparto a la vez, para que dos personas no mezclen sus valores.
    await bd.selectFrom('jornada').select('id').where('id', '=', jornadaId).forUpdate().execute();
    const calculo = await this.cargador.liquidar(jornadaId);
    if (calculo.datos.jornada.estado === 'cerrada') {
      throw new ErrorNegocio(
        409,
        'JORNADA_CERRADA',
        'La jornada está cerrada: use la reapertura auditada',
      );
    }
    for (const costo of LISTA) {
      const partes = entrada[costo];
      if (partes === undefined) continue;
      const nuevos = new Map(partes?.map((p) => [p.moto_id, p.valor]));
      const reparto = calculo.salida.repartos[costo];
      if (partes) this.exigirCuadre(calculo, costo, reparto, nuevos);
      // Igual a la propuesta no es un ajuste: así se sigue acomodando si cambia el día.
      const propuesta =
        !partes ||
        calculo.salida.porMoto.every((m, i) =>
          new Decimal(nuevos.get(m.motoId) ?? 0).eq(reparto!.propuestos[i]!),
        );
      for (const m of calculo.salida.porMoto) {
        const valor = propuesta ? null : (nuevos.get(m.motoId) ?? '0');
        await bd
          .updateTable('jornada_moto')
          .set(costo === 'planillera' ? { planillera_ajuste: valor } : { almuerzo_ajuste: valor })
          .where('jornada_id', '=', jornadaId)
          .where('moto_id', '=', m.motoId)
          .where(COSTOS[costo].columna, 'is distinct from', valor)
          .execute();
      }
    }
    await this.cambios.registrar(jornadaId);
  }

  private exigirCuadre(
    { datos, salida }: Calculo,
    costo: Costo,
    reparto: RepartoCosto | null,
    nuevos: Map<string, string>,
  ): asserts reparto is RepartoCosto {
    const { nombre } = COSTOS[costo];
    const rechazo = (mensaje: string) =>
      new ErrorNegocio(422, 'REPARTO_INVALIDO', mensaje, [{ campo: costo, mensaje }]);
    if (!reparto) throw rechazo(`En esta jornada no se reparte ${nombre} entre las motos`);
    for (const [motoId, valor] of nuevos) {
      const fila = salida.porMoto.find((m) => m.motoId === motoId);
      if (!fila) throw rechazo('Hay una moto que no es de esta jornada');
      if (fila.servicios === 0 && Number(valor) > 0) {
        const moto = datos.motos.find((m) => m.id === motoId)!.nombre;
        throw rechazo(`${moto} no trabajó: no puede asumir parte de ${nombre}`);
      }
    }
    const suma = [...nuevos.values()].reduce((t, v) => t.plus(v), new Decimal(0));
    if (!suma.eq(reparto.total)) {
      throw rechazo(
        `El reparto de ${nombre} suma ${pesos(suma.toFixed(2))} y debe sumar ${pesos(reparto.total)}`,
      );
    }
  }
}
