// T123, T124 · Cambios que afectan la liquidación de una jornada. Toda escritura de servicios, tanqueos,
// gastos, novedades con ajuste, dron o precio real llama a `registrar` dentro de su transacción: si
// algún motorista ya firmó y su comisión o su ahorro cambiaron, la firma queda sin efecto y se le
// notifica (RF-065); después del COMMIT se programa la publicación de la preliminar (D-6).
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { huella } from '@malibu/dominio';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { type Calculo, CargadorLiquidacion, ahorroDe, comisionDe } from './cargador.service.js';
import { PreliminarPublicador } from './preliminar.publicador.js';

/** Jornadas ya revisadas por transacción (la clave es el objeto de la transacción). */
const revisadas = new WeakMap<object, Set<string>>();

/** Huella SHA-256 de lo que firma el motorista: su comisión y su ahorro del día (RF-065). */
export function huellaFirma(
  jornadaId: string,
  empleadoId: string,
  comision: string,
  ahorro: string,
): string {
  return huella({ jornada_id: jornadaId, empleado_id: empleadoId, comision, ahorro });
}

@Injectable()
export class CambiosLiquidacion {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly cargador: CargadorLiquidacion,
    private readonly notificaciones: NotificacionesService,
    private readonly publicador: PreliminarPublicador,
    private readonly tiempoReal: TiempoRealGateway,
  ) {}

  /** Revisa las firmas de la jornada y programa la publicación de la preliminar. */
  async registrar(jornadaId: string): Promise<void> {
    const firmados = await this.unidad.bd
      .selectFrom('jornada_motorista')
      .select(['empleado_id', 'hash_firma'])
      .where('jornada_id', '=', jornadaId)
      .where('hash_firma', 'is not', null)
      .execute();
    if (firmados.length > 0) {
      let calculo: Calculo | null = null;
      try {
        calculo = await this.cargador.liquidar(jornadaId);
      } catch (error) {
        // Sin un cálculo válido no se puede confirmar lo firmado: las firmas quedan sin efecto.
        if (!(error instanceof ErrorNegocio)) throw error;
      }
      for (const f of firmados) {
        const vigente =
          calculo !== null &&
          huellaFirma(
            jornadaId,
            f.empleado_id,
            comisionDe(calculo, f.empleado_id),
            ahorroDe(calculo.datos, f.empleado_id),
          ) === f.hash_firma;
        if (!vigente) await this.invalidarFirma(jornadaId, f.empleado_id, true);
      }
    }
    await this.revisarCierre(jornadaId);
    this.publicar(jornadaId);
  }

  /**
   * RF-043: si el trigger de la base dejó sin efecto firmas del cierre en esta transacción, avisa a
   * quienes habían firmado y emite el nuevo estado de la jornada después del COMMIT. Una sola vez por
   * jornada y transacción.
   */
  async revisarCierre(jornadaId: string): Promise<void> {
    const bd = this.unidad.bd;
    const enTrx = this.unidad.enTransaccion();
    const vistas = enTrx ? (revisadas.get(bd) ?? new Set<string>()) : null;
    if (vistas) {
      revisadas.set(bd, vistas);
      if (vistas.has(jornadaId)) return;
    }
    const firmas = await bd
      .selectFrom('firma_jornada')
      .select(['usuario_id', 'etapa'])
      .where('jornada_id', '=', jornadaId)
      .where('invalidada_en', '=', sql<Date>`now()`)
      .execute();
    if (firmas.length === 0) return;
    vistas?.add(jornadaId);
    const j = await bd
      .selectFrom('jornada')
      .select(['id', 'estado', 'version', 'version_liquidacion'])
      .where('id', '=', jornadaId)
      .executeTakeFirstOrThrow();
    for (const usuarioId of new Set(firmas.map((f) => f.usuario_id))) {
      await this.notificaciones.crear({
        usuario_id: usuarioId,
        tipo: 'firma_cierre_invalidada',
        titulo: 'Firma del cierre sin efecto',
        cuerpo:
          'Cambiaron datos de la jornada después de su firma: el cierre volvió a «En cierre».',
        enlace: '/admin/cierre',
        datos: { jornada_id: jornadaId },
        jornada_id: jornadaId,
      });
    }
    this.unidad.alConfirmar(() =>
      this.tiempoReal.emitir(
        'jornada.estado',
        {
          id: j.id,
          estado: j.estado,
          version: j.version,
          version_liquidacion: j.version_liquidacion,
        },
        { jornadaId },
      ),
    );
  }

  /** Programa la publicación de la preliminar después del COMMIT. */
  publicar(jornadaId: string): void {
    this.unidad.alConfirmar(() => this.publicador.programar(jornadaId));
  }

  /** Deja sin efecto la firma del motorista; con `notificar`, le pide firmar de nuevo. */
  async invalidarFirma(
    jornadaId: string,
    empleadoId: string,
    notificar: boolean,
  ): Promise<boolean> {
    const fila = await this.unidad.bd
      .updateTable('jornada_motorista')
      .set({ firmado_en: null, firmado_por: null, hash_firma: null, dispositivo_id: null })
      .where('jornada_id', '=', jornadaId)
      .where('empleado_id', '=', empleadoId)
      .where('hash_firma', 'is not', null)
      .returning('empleado_id')
      .executeTakeFirst();
    if (!fila) return false;
    if (notificar) {
      const e = await this.unidad.bd
        .selectFrom('empleado')
        .select('usuario_id')
        .where('id', '=', empleadoId)
        .executeTakeFirst();
      if (e?.usuario_id) {
        await this.notificaciones.crear({
          usuario_id: e.usuario_id,
          tipo: 'firma_invalidada',
          titulo: 'Firme de nuevo su día',
          cuerpo: 'Cambió su comisión o su ahorro de hoy: revise «Mi día» y vuelva a firmar.',
          enlace: '/playa/mi-dia',
          datos: { jornada_id: jornadaId },
          jornada_id: jornadaId,
        });
      }
    }
    return true;
  }
}
