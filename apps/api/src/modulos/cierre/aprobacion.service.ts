// T136 · Aprobación del cierre (SRS 6.4, RF-033, RF-043, RF-044): en una transacción SERIALIZABLE,
// con reintentos, verifica la lista y la huella, guarda la liquidación definitiva vN (con deltas si
// N > 1), pasa los servicios finalizados a «liquidado», registra la firma del administrador y cierra
// la jornada. Después del COMMIT encola los PDF del cierre y de cada dueño y avisa «Jornada cerrada».
import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import type { AprobacionEntrada, AprobacionRespuesta } from '@malibu/contratos';
import {
  type ContextoAuditoria,
  UnidadDeTrabajo,
  conReintentoSerializable,
} from '../../bd/unidad-trabajo.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { TrabajosService } from '../../trabajos/trabajos.service.js';
import type { Origen } from '../auth/auth.service.js';
import { DefinitivaService } from '../liquidacion/definitiva.service.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { FirmasCierre, PRECONDICIONES, RESUMEN_DESACTUALIZADO } from './firmas.service.js';
import { VerificacionService } from './verificacion.service.js';

export const TRABAJO_PDF_CIERRE = 'pdf-cierre';

@Injectable()
export class AprobacionCierre {
  private readonly log = new Logger(AprobacionCierre.name);

  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly firmas: FirmasCierre,
    private readonly verificacion: VerificacionService,
    private readonly definitiva: DefinitivaService,
    private readonly notificaciones: NotificacionesService,
    private readonly trabajos: TrabajosService,
  ) {}

  async aprobar(
    usuario: UsuarioSesion,
    jornadaId: string,
    e: AprobacionEntrada,
    origen: Pick<Origen, 'ip' | 'userAgent'>,
    auditoria: ContextoAuditoria,
  ): Promise<AprobacionRespuesta> {
    // La contraseña se revisa fuera de la transacción: el intento fallido queda registrado.
    await this.firmas.verificarCredencial(
      usuario,
      'aprobacion',
      { contrasena: e.contrasena },
      origen,
    );

    const r = await conReintentoSerializable(() =>
      this.unidad.ejecutar(
        auditoria,
        async () => {
          const bd = this.unidad.bd;
          const j = await this.firmas.bloquear(jornadaId);
          const excepcion = await this.firmas.exigirFirmante(usuario, j, 'aprobacion');
          const s = await this.verificacion.situacion(jornadaId, 'aprobacion');
          if (s.bloqueantes.length > 0) throw PRECONDICIONES(s.bloqueantes);
          if (s.hash !== e.hash_resumen) throw RESUMEN_DESACTUALIZADO();

          // Los cambios propios de la aprobación no invalidan las firmas (trigger de T131).
          await sql`SELECT set_config('app.aprobando_cierre', 'on', true)`.execute(bd);
          const version = j.versionLiquidacion + 1;
          // Reutiliza el cálculo ya validado por `verificacion.situacion` (evita doble liquidación, PERF-07).
          const calculo = await this.definitiva.guardar(jornadaId, version, s.calculo ?? undefined);
          await bd
            .updateTable('servicio')
            .set((eb) => ({
              estado: 'liquidado',
              version: eb('version', '+', 1),
              actualizado_por: usuario.id,
            }))
            .where('jornada_id', '=', jornadaId)
            .where('estado', '=', 'finalizado')
            .execute();
          await bd
            .insertInto('firma_jornada')
            .values({
              jornada_id: jornadaId,
              version_liquidacion: version,
              etapa: 'aprobacion',
              usuario_id: usuario.id,
              hash_resumen: s.hash,
              comentario: e.comentario ?? null,
            })
            .execute();
          if (excepcion)
            await this.firmas.marcarExcepcion(usuario, jornadaId, 'aprobacion', origen);
          const jornada = await this.firmas.cambiarEstado(jornadaId, 'cerrada', {
            cerrada_en: new Date(),
            version_liquidacion: version,
          });

          const duenos = [
            ...new Map(calculo.datos.motos.map((m) => [m.duenoId, m.duenoNombre])).entries(),
          ].map(([id, nombre]) => ({ id, nombre }));
          const fecha = jornada.fecha;
          for (const rol of ['administrador', 'secretaria', 'jefe_playa'] as const) {
            await this.notificaciones.crear({
              rol_destino: rol,
              tipo: 'jornada_cerrada',
              titulo: `Jornada cerrada · ${fecha}`,
              cuerpo: `El administrador aprobó el cierre (versión ${version}).`,
              enlace: '/admin/cierre',
              datos: { jornada_id: jornadaId, version },
              jornada_id: jornadaId,
            });
          }
          const usuariosDuenos = duenos.length
            ? await bd
                .selectFrom('dueno as d')
                .innerJoin('usuario as u', 'u.id', 'd.usuario_id')
                .select('u.id')
                .where(
                  'd.id',
                  'in',
                  duenos.map((d) => d.id),
                )
                .where('u.activo', '=', true)
                .execute()
            : [];
          for (const u of usuariosDuenos) {
            await this.notificaciones.crear({
              usuario_id: u.id,
              tipo: 'liquidacion_dueno',
              titulo: `Su liquidación del ${fecha}`,
              cuerpo: 'La jornada se cerró: su reporte diario está disponible.',
              enlace: `/dueno/liquidaciones/${jornadaId}`,
              datos: { jornada_id: jornadaId, version },
              jornada_id: jornadaId,
            });
          }
          return { jornada, version, duenos };
        },
        { serializable: true },
      ),
    );

    // Después del COMMIT: los PDF (RF-045). Un fallo aquí no deshace el cierre; se puede reintentar.
    try {
      await this.trabajos.encolar(TRABAJO_PDF_CIERRE, {
        jornada_id: jornadaId,
        version: r.version,
      });
    } catch (error) {
      this.log.error({ err: error, jornadaId }, 'No se pudieron preparar los PDF del cierre');
    }

    const base = `/api/v1/jornadas/${jornadaId}/reportes`;
    return {
      jornada: { id: r.jornada.id, fecha: r.jornada.fecha, estado: r.jornada.estado },
      version: r.version,
      pdf: {
        cierre: `${base}/cierre.pdf?version=${r.version}`,
        duenos: r.duenos.map((d) => ({
          dueno: d,
          ruta: `${base}/duenos/${d.id}.pdf?version=${r.version}`,
        })),
      },
    };
  }
}
