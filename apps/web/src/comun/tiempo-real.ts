// T061 · Cliente Socket.IO (contracts/eventos-tiempo-real.md): se autentica con el token de acceso,
// renueva y reconecta si el servidor lo desconecta por token vencido, invalida las consultas de la
// jornada al conectar (el estado completo llega por GET /jornadas/actual/estado) y descarta eventos
// con una `version` menor o igual a la ya conocida.
import type { QueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { EVENTO_DESCONEXION, type MotivoDesconexion } from '@malibu/contratos';

/** Claves de TanStack Query de la jornada: se invalidan al (re)conectar. */
export const CLAVE_JORNADA = ['jornada'] as const;
/** Estado completo de la jornada en curso y «Mi día»: tienen copia sin conexión. */
export const CLAVE_ESTADO = [...CLAVE_JORNADA, 'estado'] as const;
export const CLAVE_MI_DIA = [...CLAVE_JORNADA, 'mi-dia'] as const;

/** Última versión conocida por entidad: descarta eventos viejos o repetidos. */
export class RegistroVersiones {
  private readonly versiones = new Map<string, number>();

  /** ¿Es más nueva que la conocida? Si lo es, la registra. Sin id o sin versión, siempre pasa. */
  aceptar(entidad: string, carga: { id?: unknown; version?: unknown }): boolean {
    if (typeof carga.id !== 'string' || typeof carga.version !== 'number') return true;
    const clave = `${entidad}:${carga.id}`;
    const conocida = this.versiones.get(clave);
    if (conocida !== undefined && carga.version <= conocida) return false;
    this.versiones.set(clave, carga.version);
    return true;
  }

  /** Registra la versión leída por REST (por ejemplo, del estado completo de la jornada). */
  conocer(entidad: string, id: string, version: number): void {
    const clave = `${entidad}:${id}`;
    this.versiones.set(clave, Math.max(version, this.versiones.get(clave) ?? 0));
  }

  limpiar(): void {
    this.versiones.clear();
  }
}

export interface OpcionesTiempoReal {
  obtenerToken: () => string | null;
  renovar: () => Promise<boolean>;
  consultas: Pick<QueryClient, 'invalidateQueries'>;
  url?: string;
  /** Para pruebas: fábrica del socket. */
  crearSocket?: (token: string | null) => Socket;
}

export class TiempoReal {
  readonly versiones = new RegistroVersiones();
  private socket: Socket | null = null;
  private reintentoAuth = false;

  constructor(private readonly opciones: OpcionesTiempoReal) {}

  get conectado(): boolean {
    return this.socket?.connected ?? false;
  }

  conectar(): void {
    if (this.socket) return;
    const token = this.opciones.obtenerToken();
    const socket =
      this.opciones.crearSocket?.(token) ??
      io(this.opciones.url ?? '/', {
        path: '/socket.io',
        auth: (cb) => cb({ token: this.opciones.obtenerToken() }),
        transports: ['websocket', 'polling'],
      });
    socket.on('connect', () => {
      // Al conectar o reconectar no se depende de eventos perdidos: se vuelve a pedir el estado.
      this.reintentoAuth = false;
      this.versiones.limpiar();
      void this.opciones.consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
    });
    socket.on(EVENTO_DESCONEXION, (dato: { motivo: MotivoDesconexion }) => {
      void (async () => {
        const renovable = dato.motivo === 'token_vencido' || dato.motivo === 'no_autenticado';
        if (!renovable || this.reintentoAuth) return;
        this.reintentoAuth = true;
        if ((await this.opciones.renovar()) && this.socket === socket) {
          socket.connect();
        }
      })();
    });
    this.socket = socket;
  }

  /**
   * Escucha un evento. Si la carga trae `id` y `version`, descarta las que no sean más nuevas que la
   * conocida para esa entidad. Devuelve la función para dejar de escuchar.
   */
  escuchar<T extends object>(
    evento: string,
    manejador: (carga: T) => void,
    entidad = evento.split('.')[0]!,
  ): () => void {
    const envoltura = (carga: T) => {
      if (this.versiones.aceptar(entidad, carga as { id?: unknown; version?: unknown }))
        manejador(carga);
    };
    this.socket?.on(evento, envoltura as (...args: unknown[]) => void);
    return () => this.socket?.off(evento, envoltura as (...args: unknown[]) => void);
  }

  /** Vuelve a conectar con el token actual (p. ej. tras desbloquear con PIN, otra sesión u operador). */
  reconectar(): void {
    const socket = this.socket;
    if (!socket) return this.conectar();
    this.reintentoAuth = false;
    socket.disconnect();
    socket.connect();
  }

  desconectar(): void {
    this.reintentoAuth = false;
    this.socket?.disconnect();
    this.socket = null;
  }
}
