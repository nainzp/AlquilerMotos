// T125 · Transferencias y retenciones de las líneas por beneficiario (RF-037, RN-22): solo sobre la
// liquidación definitiva vigente, con referencia y valor > 0; la retención exige motivo. Las registran
// la secretaria y el administrador. La respuesta enmascara la cuenta según el rol (T045).
import { Injectable } from '@nestjs/common';
import type { LineaBeneficiario, RetencionEntrada, TransferenciaEntrada } from '@malibu/contratos';
import { Decimal } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { noEncontrado } from '../../comun/listados.js';
import { exigirAdjuntos, exigirRol } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { COLUMNAS_LINEA, armarLineas, desdeFila } from './lineas.js';

const REGISTRAN = ['administrador', 'secretaria'] as const;

@Injectable()
export class TransferenciasService {
  constructor(private readonly unidad: UnidadDeTrabajo) {}

  /** La línea, bloqueada para actualizar, de una definitiva vigente y transferible. */
  private async lineaTransferible(id: string) {
    const l = await this.unidad.bd
      .selectFrom('liquidacion_beneficiario as b')
      .innerJoin('jornada as j', 'j.id', 'b.jornada_id')
      .select(['b.id', 'b.vigente', 'b.valor', 'b.estado_transferencia', 'j.estado as jornada'])
      .where('b.id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!l) throw noEncontrado('La línea de liquidación');
    if (!l.vigente || l.jornada !== 'cerrada') {
      throw new ErrorNegocio(
        409,
        'LIQUIDACION_NO_VIGENTE',
        'Solo se registran pagos sobre la liquidación definitiva vigente',
      );
    }
    if (l.estado_transferencia === 'no_aplica') {
      throw new ErrorNegocio(
        422,
        'LINEA_NO_TRANSFERIBLE',
        'Esta línea no se transfiere: es un rubro de la empresa, del fondo o del ahorro retenido',
      );
    }
    if (l.estado_transferencia === 'transferido') {
      throw new ErrorNegocio(409, 'YA_TRANSFERIDA', 'La línea ya se marcó como transferida');
    }
    return l;
  }

  private async respuesta(usuario: UsuarioSesion, id: string): Promise<LineaBeneficiario> {
    const f = await this.unidad.bd
      .selectFrom('liquidacion_beneficiario')
      .select(COLUMNAS_LINEA)
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    const [linea] = await armarLineas(this.unidad.bd, usuario.rol, [desdeFila(f)]);
    return linea!;
  }

  async transferir(
    usuario: UsuarioSesion,
    id: string,
    t: TransferenciaEntrada,
  ): Promise<LineaBeneficiario> {
    exigirRol(usuario, REGISTRAN);
    const l = await this.lineaTransferible(id);
    if (new Decimal(l.valor).lte(0)) {
      throw new ErrorNegocio(
        422,
        'VALOR_NO_TRANSFERIBLE',
        'Una línea de $0 o negativa no se transfiere: retenga la línea con su motivo',
      );
    }
    await exigirAdjuntos(this.unidad.bd, [t.comprobante_id], 'soporte_transferencia');
    await this.unidad.bd
      .updateTable('liquidacion_beneficiario')
      .set({
        estado_transferencia: 'transferido',
        referencia: t.referencia,
        transferido_en: new Date(t.transferido_en),
        transferido_por: usuario.id,
        comprobante_id: t.comprobante_id ?? null,
      })
      .where('id', '=', id)
      .execute();
    return this.respuesta(usuario, id);
  }

  async retener(
    usuario: UsuarioSesion,
    id: string,
    r: RetencionEntrada,
  ): Promise<LineaBeneficiario> {
    exigirRol(usuario, REGISTRAN);
    await this.lineaTransferible(id);
    await this.unidad.bd
      .updateTable('liquidacion_beneficiario')
      .set({ estado_transferencia: 'retenido', motivo_retencion: r.motivo })
      .where('id', '=', id)
      .execute();
    return this.respuesta(usuario, id);
  }
}
