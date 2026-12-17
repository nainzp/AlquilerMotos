// T169 · Notificaciones push del navegador (SRS 9.5): avisan al jefe de playa y a la planillera de los
// vencimientos y las novedades aunque la aplicación esté cerrada. Son opcionales por usuario; sin las
// claves VAPID el servicio queda apagado. El contenido viaja cifrado para el navegador suscrito.
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Rol, SuscripcionPushEntrada } from '@malibu/contratos';
import { sendNotification } from 'web-push';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { exigirRol } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';

export interface AvisoPush {
  titulo: string;
  cuerpo?: string | null;
  /** Ruta de la aplicación que se abre al tocar el aviso. */
  enlace?: string;
  /** Los avisos con la misma etiqueta se reemplazan en el celular. */
  etiqueta?: string;
}

export interface Suscripcion {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const ROLES: readonly Rol[] = ['jefe_playa', 'planillero'];
/** Un vencimiento que no se entrega en 10 minutos ya no sirve. */
const VIDA_SEGUNDOS = 600;
const ESPERA_MS = 10_000;

@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);
  /** Envío a un navegador; las pruebas lo reemplazan. */
  enviarA: (s: Suscripcion, carga: string) => Promise<void>;

  constructor(
    private readonly unidad: UnidadDeTrabajo,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {
    this.enviarA = async (s, carga) => {
      await sendNotification(s, carga, {
        TTL: VIDA_SEGUNDOS,
        urgency: 'high',
        timeout: ESPERA_MS,
        vapidDetails: {
          subject: this.contacto,
          publicKey: this.config.VAPID_PUBLICA!,
          privateKey: this.config.VAPID_PRIVADA!,
        },
      });
    };
  }

  /** Clave pública para suscribirse, o `null` si el servidor no tiene las claves. */
  get clavePublica(): string | null {
    return this.config.VAPID_PUBLICA && this.config.VAPID_PRIVADA
      ? this.config.VAPID_PUBLICA
      : null;
  }

  private get contacto(): string {
    if (this.config.VAPID_CONTACTO) return this.config.VAPID_CONTACTO;
    const origen = this.config.ORIGEN_APP.split(',')[0]!.trim();
    return origen.startsWith('https://') ? origen : 'https://localhost';
  }

  async suscribir(
    usuario: UsuarioSesion,
    e: SuscripcionPushEntrada,
    dispositivoId: string | null,
  ): Promise<void> {
    exigirRol(usuario, ROLES);
    if (!this.clavePublica) {
      throw new ErrorNegocio(409, 'PUSH_NO_CONFIGURADO', 'El servidor no tiene activos los avisos');
    }
    const datos = {
      // En un celular compartido la suscripción queda a nombre del último que la activó.
      usuario_id: usuario.id,
      dispositivo_id: dispositivoId,
      p256dh: e.keys.p256dh,
      auth: e.keys.auth,
      activa: true,
    };
    await this.unidad.bd
      .insertInto('suscripcion_push')
      .values({ endpoint: e.endpoint, ...datos })
      .onConflict((oc) => oc.column('endpoint').doUpdateSet(datos))
      .execute();
  }

  async desactivar(usuario: UsuarioSesion, endpoint: string): Promise<void> {
    await this.unidad.bd
      .updateTable('suscripcion_push')
      .set({ activa: false })
      .where('endpoint', '=', endpoint)
      .where('usuario_id', '=', usuario.id)
      .execute();
  }

  /**
   * Avisa a los suscritos (JP y PLA) después del COMMIT. Nunca falla: el aviso de la campana ya quedó
   * guardado y este es un refuerzo.
   */
  avisar(aviso: AvisoPush, excepto?: string | null): void {
    if (!this.clavePublica) return;
    this.unidad.alConfirmar(() => {
      void this.enviar(aviso, excepto ?? null).catch((error: unknown) =>
        this.log.error({ err: error }, 'No se pudieron enviar los avisos push'),
      );
    });
  }

  /** Envía a las suscripciones activas; devuelve cuántas lo recibieron. */
  async enviar(aviso: AvisoPush, excepto: string | null = null): Promise<number> {
    const bd = this.unidad.bd;
    let q = bd
      .selectFrom('suscripcion_push as s')
      .innerJoin('usuario as u', 'u.id', 's.usuario_id')
      .leftJoin('dispositivo as d', 'd.id', 's.dispositivo_id')
      .select(['s.id', 's.endpoint', 's.p256dh', 's.auth'])
      .where('s.activa', '=', true)
      .where('u.activo', '=', true)
      .where('u.rol', 'in', [...ROLES])
      // En un celular compartido, el aviso no le llega a quien lo usa ahora con otro usuario.
      .where((eb) =>
        eb.or([eb('d.id', 'is', null), eb('d.usuario_id', '=', eb.ref('s.usuario_id'))]),
      );
    if (excepto) q = q.where('u.id', '<>', excepto);
    const carga = JSON.stringify(aviso);
    const resultados = await Promise.all(
      (await q.execute()).map(async (s) => {
        try {
          await this.enviarA(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            carga,
          );
          await bd
            .updateTable('suscripcion_push')
            .set({ ultimo_envio_en: new Date() })
            .where('id', '=', s.id)
            .execute();
          return true;
        } catch (error) {
          const estado = (error as { statusCode?: number }).statusCode;
          if (estado === 404 || estado === 410) {
            // El navegador retiró la suscripción.
            await bd
              .updateTable('suscripcion_push')
              .set({ activa: false })
              .where('id', '=', s.id)
              .execute();
          } else {
            this.log.warn({ id: s.id, estado }, 'El servicio de avisos no aceptó el envío');
          }
          return false;
        }
      }),
    );
    return resultados.filter(Boolean).length;
  }
}
