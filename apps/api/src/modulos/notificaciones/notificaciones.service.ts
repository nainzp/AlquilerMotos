// T052 · Centro de notificaciones (SRS 9.5): inserta en `notificacion` dentro de la transacción en curso
// y emite `notificacion.nueva` a la sala del usuario o del rol después del COMMIT.
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  ListadoNotificaciones,
  NotificacionNueva,
  NotificacionesLeidas,
  Rol,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { iso, noEncontrado } from '../../comun/listados.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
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

/** Días que una notificación sigue en la campana. */
const DIAS_VISIBLE = 30;
const NO_LEIDA = sql<boolean>`n.leida_en IS NULL AND l.usuario_id IS NULL`;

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

  // Centro de notificaciones (RF-052) ----------------------------------------------------------------

  /** Las del usuario y las de su rol desde que existe su cuenta, de los últimos 30 días. */
  private visibles(usuario: UsuarioSesion) {
    return this.unidad.bd
      .selectFrom('notificacion as n')
      .leftJoin('notificacion_lectura as l', (j) =>
        j.onRef('l.notificacion_id', '=', 'n.id').on('l.usuario_id', '=', usuario.id),
      )
      .where((eb) =>
        eb.or([
          eb('n.usuario_id', '=', usuario.id),
          eb.and([eb('n.usuario_id', 'is', null), eb('n.rol_destino', '=', usuario.rol)]),
        ]),
      )
      .where(
        sql<boolean>`n.creada_en >= greatest(now() - make_interval(days => ${DIAS_VISIBLE}),
          (SELECT u.creado_en FROM alquiler.usuario u WHERE u.id = ${usuario.id}))`,
      );
  }

  private async noLeidas(usuario: UsuarioSesion): Promise<number> {
    const r = await this.visibles(usuario)
      .select(sql<number>`count(*)::int`.as('n'))
      .where(NO_LEIDA)
      .executeTakeFirstOrThrow();
    return r.n;
  }

  async listar(usuario: UsuarioSesion, limite: number): Promise<ListadoNotificaciones> {
    const [filas, no_leidas] = await Promise.all([
      this.visibles(usuario)
        .select([
          'n.id',
          'n.tipo',
          'n.titulo',
          'n.cuerpo',
          'n.enlace',
          'n.creada_en',
          sql<boolean>`NOT (${NO_LEIDA})`.as('leida'),
        ])
        .orderBy('n.id', 'desc')
        .limit(limite)
        .execute(),
      this.noLeidas(usuario),
    ]);
    return {
      datos: filas.map((f) => ({ ...f, id: String(f.id), creada_en: iso(f.creada_en)! })),
      no_leidas,
    };
  }

  /** Marca una notificación como leída, o todas si no se indica cuál. Repetirlo no cambia nada. */
  async leer(usuario: UsuarioSesion, id?: string): Promise<NotificacionesLeidas> {
    const bd = this.unidad.bd;
    let q = this.visibles(usuario).select(['n.id', 'n.usuario_id']);
    q = id ? q.where('n.id', '=', id) : q.where(NO_LEIDA);
    const filas = await q.execute();
    if (id && filas.length === 0) throw noEncontrado('La notificación');
    const propias = filas.filter((f) => f.usuario_id).map((f) => f.id);
    const delRol = filas.filter((f) => !f.usuario_id).map((f) => f.id);
    if (propias.length > 0) {
      await bd
        .updateTable('notificacion')
        .set({ leida_en: new Date() })
        .where('id', 'in', propias)
        .where('leida_en', 'is', null)
        .execute();
    }
    if (delRol.length > 0) {
      await bd
        .insertInto('notificacion_lectura')
        .values(delRol.map((n) => ({ notificacion_id: n, usuario_id: usuario.id })))
        .onConflict((oc) => oc.columns(['notificacion_id', 'usuario_id']).doNothing())
        .execute();
    }
    return { no_leidas: await this.noLeidas(usuario) };
  }
}
