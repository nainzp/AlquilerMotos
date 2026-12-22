// T149 · Estado de sincronización de los dispositivos (RF-063): latido con pendientes y versión.
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { DispositivoRespuesta, LatidoEntrada } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { iso } from '../../comun/listados.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';
import { exigirSesionEnDispositivo } from '../auth/dispositivos.js';

/** Quiénes ven el estado de sincronización en el cierre (O-10) y en la operación en vivo (O-03). */
const VEN_DISPOSITIVOS = ['administrador', 'secretaria', 'jefe_playa'] as const;

@Injectable()
export class DispositivosService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly tiempoReal: TiempoRealGateway,
  ) {}

  async latido(
    usuario: UsuarioSesion,
    e: LatidoEntrada,
    userAgent: string | null,
    dispositivoSecreto: string | null = null,
  ): Promise<void> {
    const bd = this.unidad.bd;
    await exigirSesionEnDispositivo(
      bd,
      { sesionId: usuario.sesionId, usuarioId: usuario.id, userAgent, dispositivoSecreto },
      e.dispositivo_id,
    );
    const ahora = new Date();
    const d = await bd
      .updateTable('dispositivo')
      .set({
        pendientes: e.pendientes,
        // SRS 7.7: desde cuándo tiene operaciones por enviar (aviso a los 15 minutos).
        pendientes_desde: e.pendientes === 0 ? null : sql`coalesce(pendientes_desde, ${ahora})`,
        version_app: e.version_app,
        ultimo_latido: ahora,
        usuario_id: usuario.id,
      })
      .where('id', '=', e.dispositivo_id)
      .returning(['id', 'nombre', 'pendientes'])
      .executeTakeFirstOrThrow();
    const carga = {
      dispositivo_id: d.id,
      nombre: d.nombre,
      pendientes: d.pendientes,
      ultimo_latido: ahora.toISOString(),
    };
    this.unidad.alConfirmar(() => {
      for (const rol of VEN_DISPOSITIVOS) {
        this.tiempoReal.emitir('dispositivo.estado', carga, { rol });
      }
    });
  }

  async listar(): Promise<{ datos: DispositivoRespuesta[] }> {
    const filas = await this.unidad.bd
      .selectFrom('dispositivo as d')
      .leftJoin('usuario as u', 'u.id', 'd.usuario_id')
      .select([
        'd.id',
        'd.nombre',
        'u.nombre_completo as usuario',
        'd.pendientes',
        'd.version_app',
        'd.ultimo_latido',
      ])
      .orderBy('d.ultimo_latido', (o) => o.desc().nullsLast())
      .orderBy('d.nombre')
      .limit(200)
      .execute();
    return { datos: filas.map((d) => ({ ...d, ultimo_latido: iso(d.ultimo_latido) })) };
  }
}
