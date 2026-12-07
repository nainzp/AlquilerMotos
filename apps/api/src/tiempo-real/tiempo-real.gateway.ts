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

@Injectable()
@WebSocketGateway()
export class TiempoRealGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly registro = new Logger('TiempoReal');
  @WebSocketServer() servidor!: Server;

  constructor(
    private readonly tokens: TokensService,
    @Inject(BD) private readonly bd: BaseDatos,
  ) {}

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
      if (!(await this.tokens.sesionVigente(usuario.sesionId))) throw new Error('sesión revocada');
    } catch {
      this.desconectar(socket, 'no_autenticado');
      return;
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
    await socket.join(salas);
    datos.vence = setTimeout(
      () => this.desconectar(socket, 'token_vencido'),
      expiraEn.getTime() - Date.now(),
    );
  }

  handleDisconnect(socket: Socket): void {
    clearTimeout((socket.data as DatosSocket).vence);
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
