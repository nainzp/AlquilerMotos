// T151 · Sincronizador (contracts/sincronizacion.md §5, RF-062, RF-063): sube las fotos, envía la cola por
// lotes de 50 y reintenta con espera de 1, 2, 4… hasta 60 s, y de inmediato al volver la señal. Un solo
// envío a la vez, también entre pestañas. Cada 30 s reporta los pendientes del dispositivo (latido).
import {
  type LatidoEntrada,
  type LoteSync,
  OPERACION_PREVIA_FALLIDA,
  RespuestaSync,
  type ResultadoOperacion,
} from '@malibu/contratos';
import { ErrorApi } from '../comun/api/cliente.js';
import {
  type Cola,
  esperaReintento,
  type OperacionLocal,
  paraEnviar,
  siguienteLote,
} from './cola.js';
import type { AlmacenFotos } from './fotos.js';

export const LATIDO_MS = 30_000;

/**
 * ¿La API no admite lo enviado (formato o tamaño)? Las demás fallas (sin señal, servidor caído, límite de
 * peticiones, sesión vencida) no son de la operación: se reintenta el lote más tarde.
 */
function esDeLaOperacion(error: unknown): error is ErrorApi {
  return error instanceof ErrorApi && [400, 413, 415].includes(error.estado);
}

export interface EstadoSincronizador {
  enviando: boolean;
  ultimaEn: number | null;
  /** Último problema de comunicación, en palabras para M-10. */
  error: string | null;
  /** Momento del próximo reintento automático. */
  proximoEn: number | null;
}

export interface DependenciasSincronizador {
  cola: Cola;
  fotos: Pick<AlmacenFotos, 'resolver'>;
  dispositivoId: () => string | null;
  enviarLote: (lote: LoteSync) => Promise<unknown>;
  enviarLatido: (latido: LatidoEntrada) => Promise<unknown>;
  versionApp: string;
  /** Antes de borrar de la cola: la vista toma lo confirmado para no parpadear. */
  alConfirmar?: (ops: OperacionLocal[]) => Promise<void> | void;
  /** Después de cada lote, con los resultados que tuvieron problema. */
  alTerminarLote?: (resultados: ResultadoOperacion[]) => void;
  /** Ejecuta con exclusión entre pestañas; `false` si otra ya está enviando. */
  conExclusion?: (tarea: () => Promise<void>) => Promise<boolean>;
}

/** Web Locks: solo una pestaña envía la cola. Sin soporte, cada una envía y el servidor no duplica. */
export async function conCandado(tarea: () => Promise<void>): Promise<boolean> {
  if (!('locks' in navigator)) {
    await tarea();
    return true;
  }
  return navigator.locks.request(
    'malibu-sincronizacion',
    { ifAvailable: true },
    async (candado) => {
      if (!candado) return false;
      await tarea();
      return true;
    },
  );
}

export class Sincronizador {
  private estado: EstadoSincronizador = {
    enviando: false,
    ultimaEn: null,
    error: null,
    proximoEn: null,
  };
  private readonly oyentes = new Set<() => void>();
  private activo = false;
  private enCurso: Promise<void> | null = null;
  private repetir = false;
  private intentos = 0;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private latidos: ReturnType<typeof setInterval> | null = null;
  private ultimoReporte: number | null = null;
  private bajaCola: (() => void) | null = null;

  constructor(private readonly d: DependenciasSincronizador) {}

  readonly suscribir = (aviso: () => void): (() => void) => {
    this.oyentes.add(aviso);
    return () => this.oyentes.delete(aviso);
  };
  readonly instantanea = (): EstadoSincronizador => this.estado;

  private cambiar(cambios: Partial<EstadoSincronizador>): void {
    this.estado = { ...this.estado, ...cambios };
    for (const aviso of this.oyentes) aviso();
  }

  /** Empieza a enviar y a reportar (con sesión de playa activa). */
  iniciar(): void {
    if (this.activo) return;
    this.activo = true;
    globalThis.addEventListener?.('online', this.alVolver);
    this.latidos = setInterval(() => void this.latir(), LATIDO_MS);
    this.bajaCola = this.d.cola.suscribir(() => {
      if (this.d.cola.instantanea().operaciones.length !== this.ultimoReporte && !this.enCurso)
        void this.latir();
    });
    void this.d.cola
      .refrescar()
      .then(() => {
        void this.latir();
        void this.sincronizar();
      })
      .catch(() => undefined);
  }

  detener(): void {
    this.activo = false;
    globalThis.removeEventListener?.('online', this.alVolver);
    if (this.latidos) clearInterval(this.latidos);
    if (this.temporizador) clearTimeout(this.temporizador);
    this.bajaCola?.();
    this.latidos = this.temporizador = this.bajaCola = null;
    this.ultimoReporte = null;
  }

  private readonly alVolver = () => {
    this.intentos = 0;
    void this.sincronizar();
    void this.latir();
  };

  /** Hay algo nuevo en la cola o la persona pidió «Reintentar ahora». */
  ahora(): Promise<void> {
    this.intentos = 0;
    return this.sincronizar();
  }

  sincronizar(): Promise<void> {
    if (!this.activo) return Promise.resolve();
    if (this.enCurso) {
      // Llegó algo durante el envío: se da otra vuelta al terminar.
      this.repetir = true;
      return this.enCurso;
    }
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    this.enCurso = this.enviarTodo().finally(() => {
      this.enCurso = null;
      if (this.repetir) {
        this.repetir = false;
        void this.sincronizar();
      } else void this.latir();
    });
    return this.enCurso;
  }

  private async enviarTodo(): Promise<void> {
    const tarea = async () => {
      let vista = await this.d.cola.refrescar();
      let lote = siguienteLote(vista.operaciones);
      if (lote.length === 0) return this.cambiar({ error: null, proximoEn: null });
      this.cambiar({ enviando: true, error: null, proximoEn: null });
      while (lote.length > 0 && this.activo) {
        await this.enviarLote(lote);
        this.intentos = 0;
        vista = this.d.cola.instantanea();
        lote = siguienteLote(vista.operaciones);
      }
      this.cambiar({ ultimaEn: Date.now() });
    };
    try {
      const propio = await (this.d.conExclusion ?? conCandado)(tarea);
      // Otra pestaña está enviando: se vuelve a mirar la cola en un momento.
      if (!propio) this.programar(2_000);
    } catch (error) {
      this.intentos += 1;
      this.cambiar({
        error: error instanceof ErrorApi ? error.message : 'No se pudo sincronizar: se reintentará',
      });
      this.programar(esperaReintento(this.intentos));
    } finally {
      this.cambiar({ enviando: false });
    }
  }

  private programar(ms: number): void {
    if (!this.activo) return;
    if (this.temporizador) clearTimeout(this.temporizador);
    this.cambiar({ proximoEn: Date.now() + ms });
    this.temporizador = setTimeout(() => void this.sincronizar(), ms);
  }

  private async enviarLote(lote: OperacionLocal[]): Promise<void> {
    const dispositivo_id = this.d.dispositivoId();
    if (!dispositivo_id) throw new Error('El dispositivo no tiene identificador');
    let resultados: ResultadoOperacion[];
    try {
      const mapa = await this.d.fotos.resolver(lote.flatMap((o) => o.archivos));
      const r = RespuestaSync.parse(
        await this.d.enviarLote({
          dispositivo_id,
          operaciones: lote.map((o) => paraEnviar(o, mapa)),
        }),
      );
      resultados = r.resultados;
      if (resultados.length < lote.length) throw new Error('Respuesta incompleta');
    } catch (error) {
      if (!esDeLaOperacion(error)) throw error;
      // Una operación (o su foto) que la API no admite no detiene a las demás: se envían de a una.
      if (lote.length > 1) {
        await this.enviarLote(lote.slice(0, 1));
        return;
      }
      resultados = [
        { id: lote[0]!.id, resultado: 'rechazada', codigo: error.codigo, mensaje: error.message },
      ];
    }
    const porId = new Map(resultados.map((x) => [x.id, x.resultado]));
    const confirmadas = lote.filter((o) =>
      ['aplicada', 'duplicada'].includes(porId.get(o.id) ?? ''),
    );
    if (confirmadas.length > 0) await this.d.alConfirmar?.(confirmadas);
    await this.d.cola.registrar(resultados);
    this.d.alTerminarLote?.(resultados);
    // Ninguna avanzó: se espera antes de insistir, en lugar de repetir el mismo lote sin pausa.
    if (resultados.every((x) => x.codigo === OPERACION_PREVIA_FALLIDA))
      throw new Error('El lote espera a otra operación');
  }

  private async latir(): Promise<void> {
    const dispositivo_id = this.d.dispositivoId();
    if (!this.activo || !dispositivo_id) return;
    const pendientes = this.d.cola.instantanea().operaciones.length;
    this.ultimoReporte = pendientes;
    try {
      await this.d.enviarLatido({ dispositivo_id, pendientes, version_app: this.d.versionApp });
    } catch {
      this.ultimoReporte = null; // sin señal: el siguiente latido lo reporta
    }
  }
}
