// T052 · Centro de notificaciones (SRS 9.5): inserta en `notificacion` dentro de la transacción en curso
// y emite `notificacion.nueva` a la sala del usuario o del rol después del COMMIT.
import { Injectable } from '@nestjs/common';
import type { NotificacionNueva, Rol } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { TiempoRealGateway } from '../../tiempo-real/tiempo-real.gateway.js';

export type NuevaNotificacion = (
  { usuario_id: string; rol_destino?: Rol } | { usuario_id?: undefined; rol_destino: Rol }
) & {
  tipo: string;
  titulo: string;
  cuerpo?: string | null;
  enlace?: string | null;
  datos?: Record<string, unknown> | null;
  jornada_id?: string | null;
};

@Injectable()
export class NotificacionesService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly tiempoReal: TiempoRealGateway,
  ) {}

  async crear(n: NuevaNotificacion): Promise<{ id: string }> {
    const fila = await this.unidad.bd
      .insertInto('notificacion')
      .values({
        usuario_id: n.usuario_id ?? null,
        rol_destino: n.rol_destino ?? null,
        tipo: n.tipo,
        titulo: n.titulo,
        cuerpo: n.cuerpo ?? null,
        enlace: n.enlace ?? null,
        datos: n.datos ? JSON.stringify(n.datos) : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const id = String(fila.id);
    const carga: Omit<NotificacionNueva, 'evento_id' | 'emitido_en' | 'jornada_id'> = {
      id,
      tipo: n.tipo,
      titulo: n.titulo,
      cuerpo: n.cuerpo ?? null,
      enlace: n.enlace ?? null,
    };
    const jornadaId = n.jornada_id ?? null;
    this.unidad.alConfirmar(() => {
      if (n.usuario_id)
        this.tiempoReal.emitir('notificacion.nueva', carga, { usuarioId: n.usuario_id, jornadaId });
      else this.tiempoReal.emitir('notificacion.nueva', carga, { rol: n.rol_destino!, jornadaId });
    });
    return { id };
  }
}
