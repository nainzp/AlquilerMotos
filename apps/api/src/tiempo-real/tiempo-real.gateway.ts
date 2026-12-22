// T049 · Tiempo real con Socket.IO (contracts/eventos-tiempo-real.md, SRS 9.3). Autentica con el token
// de acceso en el handshake, asigna las salas desde el servidor y desconecta al vencer el token.
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import {
  EVENTO_DESCONEXION,
  type MotivoDesconexion,
  type Rol,
  type SobreEvento,
} from '@malibu/contratos';
import { BD, type BaseDatos } from '../bd/conexion.js';
import type { UsuarioSesion } from '../comun/sesion.js';
import { TokensService } from '../modulos/auth/tokens.service.js';

/** Roles que ven los eventos de la jornada (el dueño solo recibe los de sus motos). */
export const ROLES_JORNADA: readonly Rol[] = [
  'administrador',
  'secretaria',
  'jefe_playa',
  'planillero',
  'motorista',
  'vendedor',
];

export type Destino =
  | { jornadaId: string }
  | { usuarioId: string; jornadaId?: string | null }
  | { rol: Rol; jornadaId?: string | null }
  | { duenoId: string; jornadaId?: string | null };

export const sala = {
  jornada: (id: string) => `jornada:${id}`,
  usuario: (id: string) => `usuario:${id}`,
  rol: (rol: Rol) => `rol:${rol}`,
  dueno: (id: string) => `dueno:${id}`,
};

function salaDe(destino: Destino): string {
  if ('usuarioId' in destino) return sala.usuario(destino.usuarioId);
  if ('rol' in destino) return sala.rol(destino.rol);
  if ('duenoId' in destino) return sala.dueno(destino.duenoId);
  return sala.jornada(destino.jornadaId);
}

interface DatosSocket {
  usuario?: UsuarioSesion;
  vence?: NodeJS.Timeout;
}

export const MAX_SOCKETS_POR_USUARIO = 10;

@Injectable()
@WebSocketGateway()
export class TiempoRealGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly registro = new Logger('TiempoReal');
  @WebSocketServer() servidor!: Server;

  constructor(
    private readonly tokens: TokensService,
    @Inject(BD) private readonly bd: BaseDatos,
  ) {
    this.tokens.alRevocar = (evento) => {
      if (evento.conservarSesionId) {
        void this.desconectarOtrasSesiones(evento.usuarioId, evento.conservarSesionId);
      } else if (evento.sesionId) {
        void this.desconectarSesion(evento.usuarioId, evento.sesionId);
      } else {
        this.desconectarUsuario(evento.usuarioId);
      }
    };
  }

  private desconectar(socket: Socket, motivo: MotivoDesconexion): void {
    socket.emit(EVENTO_DESCONEXION, { motivo });
    socket.disconnect(true);
  }

  async handleConnection(socket: Socket): Promise<void> {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
    let usuario: UsuarioSesion;
    let expiraEn: Date;
    try {
      if (typeof token !== 'string') throw new Error('sin token');
      ({ usuario, expiraEn } = await this.tokens.verificarAcceso(token));
      const estado = await this.tokens.estadoSesion(usuario.sesionId);
      if (!estado.vigente || !estado.activo || estado.debeCambiarClave) {
        throw new Error('sesión revocada');
      }
    } catch {
      this.desconectar(socket, 'no_autenticado');
      return;
    }

    if (!socket.connected) return;
    // Tope de sockets concurrentes por usuario para mitigar abuso de recursos.
    if (this.servidor) {
      const actuales = await this.servidor.in(sala.usuario(usuario.id)).fetchSockets();
      if (actuales.length >= MAX_SOCKETS_POR_USUARIO) {
        this.desconectar(socket, 'no_autenticado');
        return;
      }
    }

    const datos = socket.data as DatosSocket;
    datos.usuario = usuario;
    const salas = [sala.usuario(usuario.id), sala.rol(usuario.rol)];
    if (usuario.rol === 'dueno') {
      if (usuario.duenoId) salas.push(sala.dueno(usuario.duenoId));
    } else {
      const jornadas = await this.bd
        .selectFrom('jornada')
        .select('id')
        .where('estado', '<>', 'cerrada')
        .execute();
      for (const j of jornadas) salas.push(sala.jornada(j.id));
    }
    if (!socket.connected) return;
    await socket.join(salas);
    if (!socket.connected) return;
    datos.vence = setTimeout(
      () => this.desconectar(socket, 'token_vencido'),
      Math.max(0, expiraEn.getTime() - Date.now()),
    );
    datos.vence.unref();
  }

  handleDisconnect(socket: Socket): void {
    clearTimeout((socket.data as DatosSocket).vence);
  }

  /** Desconecta inmediatamente todos los sockets activos de un usuario (al revocar sesiones/rol). */
  desconectarUsuario(usuarioId: string, motivo: MotivoDesconexion = 'no_autenticado'): void {
    if (!this.servidor) return;
    this.servidor.in(sala.usuario(usuarioId)).emit(EVENTO_DESCONEXION, { motivo });
    this.servidor.in(sala.usuario(usuarioId)).disconnectSockets(true);
  }

  /** Desconecta sockets cuya sesión fue revocada (al salir o rotar con compromiso). */
  async desconectarSesion(
    usuarioId: string,
    sesionId: string,
    motivo: MotivoDesconexion = 'no_autenticado',
  ): Promise<void> {
    if (!this.servidor) return;
    const sockets = await this.servidor.in(sala.usuario(usuarioId)).fetchSockets();
    for (const s of sockets) {
      const datos = s.data as DatosSocket;
      if (datos.usuario?.sesionId === sesionId) {
        s.emit(EVENTO_DESCONEXION, { motivo });
        s.disconnect(true);
      }
    }
  }

  /** Desconecta todos los sockets del usuario excepto la sesión indicada (al cambiar contraseña). */
  async desconectarOtrasSesiones(
    usuarioId: string,
    conservarSesionId: string,
    motivo: MotivoDesconexion = 'no_autenticado',
  ): Promise<void> {
    if (!this.servidor) return;
    const sockets = await this.servidor.in(sala.usuario(usuarioId)).fetchSockets();
    for (const s of sockets) {
      const datos = s.data as DatosSocket;
      if (datos.usuario?.sesionId && datos.usuario.sesionId !== conservarSesionId) {
        s.emit(EVENTO_DESCONEXION, { motivo });
        s.disconnect(true);
      }
    }
  }

  /** Une a la sala de una jornada recién abierta a todos los conectados con rol de jornada. */
  incorporarAJornada(jornadaId: string): void {
    this.servidor.in(ROLES_JORNADA.map(sala.rol)).socketsJoin(sala.jornada(jornadaId));
  }

  /**
   * Emite un evento con su sobre común. Llamarlo solo después del COMMIT (UnidadDeTrabajo.alConfirmar).
   */
  emitir<T extends object>(evento: string, carga: T, destino: Destino): T & SobreEvento {
    const mensaje = {
      ...carga,
      evento_id: randomUUID(),
      emitido_en: new Date().toISOString(),
      jornada_id: destino.jornadaId ?? null,
    };
    if (this.servidor) this.servidor.to(salaDe(destino)).emit(evento, mensaje);
    else this.registro.warn(`Evento ${evento} sin servidor de tiempo real`);
    return mensaje;
  }
}
