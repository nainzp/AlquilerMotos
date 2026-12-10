// T137 · Reapertura auditada de una jornada cerrada (RF-038, RN-17, SEC 6.4): solo el administrador,
// con motivo de al menos 30 caracteres, su contraseña y dentro de `reapertura.dias_maximos`. La
// versión vN de la liquidación y sus firmas quedan consultables pero sin vigencia; los servicios
// vuelven a «finalizado» y el nuevo cierre genera vN+1 con los deltas frente a vN (RN-19).
import { Inject, Injectable } from '@nestjs/common';
import type { EstadoCierreRespuesta, ReaperturaEntrada } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import type { Origen } from '../auth/auth.service.js';
import { FirmasCierre } from '../cierre/firmas.service.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { jornadaPorId } from './jornada-actual.js';

const DIA_MS = 86_400_000;

@Injectable()
export class ReaperturaService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly firmas: FirmasCierre,
    private readonly notificaciones: NotificacionesService,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async reabrir(
    usuario: UsuarioSesion,
    jornadaId: string,
    e: ReaperturaEntrada,
    origen: Pick<Origen, 'ip' | 'userAgent'>,
  ): Promise<EstadoCierreRespuesta> {
    const bd = this.unidad.bd;
    await this.firmas.verificarCredencial(
      usuario,
      'aprobacion',
      { contrasena: e.contrasena },
      origen,
    );
    const j = await this.firmas.bloquear(jornadaId);
    if (j.estado !== 'cerrada') {
      throw new ErrorNegocio(409, 'ESTADO_INVALIDO', 'Solo se reabre una jornada cerrada');
    }
    const vigente = await jornadaPorId(bd, jornadaId);
    const maximo = Number(vigente.snapshot.parametros['reapertura.dias_maximos'] ?? 30);
    const dias = Math.round(
      (Date.parse(fechaLocal(this.config.TZ_NEGOCIO)) - Date.parse(vigente.fecha)) / DIA_MS,
    );
    if (dias > maximo) {
      throw new ErrorNegocio(
        422,
        'REAPERTURA_VENCIDA',
        `La jornada tiene ${dias} días: solo se reabren las de los últimos ${maximo} días`,
      );
    }

    const anterior = j.versionLiquidacion;
    // Primero la jornada: con ella cerrada los triggers no aceptan cambios en sus tablas (RF-044).
    const r = await this.firmas.cambiarEstado(jornadaId, 'en_cierre', { cerrada_en: null });
    await bd
      .insertInto('jornada_reapertura')
      .values({
        jornada_id: jornadaId,
        version_anterior: anterior,
        motivo: e.motivo,
        autorizado_por: usuario.id,
      })
      .execute();
    await bd
      .updateTable('firma_jornada')
      .set({
        vigente: false,
        invalidada_en: new Date(),
        invalidada_motivo: `Reapertura: ${e.motivo}`.slice(0, 500),
      })
      .where('jornada_id', '=', jornadaId)
      .where('version_liquidacion', '=', anterior)
      .where('vigente', '=', true)
      .execute();
    for (const tabla of ['liquidacion_moto', 'liquidacion_beneficiario'] as const) {
      await bd
        .updateTable(tabla)
        .set({ vigente: false })
        .where('jornada_id', '=', jornadaId)
        .where('version', '=', anterior)
        .execute();
    }
    await bd
      .updateTable('servicio')
      .set((eb) => ({
        estado: 'finalizado',
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('jornada_id', '=', jornadaId)
      .where('estado', '=', 'liquidado')
      .execute();
    for (const rol of ['secretaria', 'jefe_playa'] as const) {
      await this.notificaciones.crear({
        rol_destino: rol,
        tipo: 'jornada_reabierta',
        titulo: `Jornada reabierta · ${vigente.fecha}`,
        cuerpo: e.motivo.slice(0, 200),
        enlace: '/admin/cierre',
        datos: { jornada_id: jornadaId, version_anterior: anterior },
        jornada_id: jornadaId,
      });
    }
    return r;
  }
}
