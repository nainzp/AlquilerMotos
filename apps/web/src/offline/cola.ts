// T151 · Cola de operaciones del dispositivo (contracts/sincronizacion.md §2 y §5, RF-062, RNF-21): FIFO
// por registro, dependientes de una operación con problema en espera y borrado solo cuando el servidor
// respondió `aplicada` o `duplicada`. El `id` es un UUID v7: es la clave de idempotencia.
import { v7 } from 'uuid';
import {
  ARCHIVO_PENDIENTE,
  CAPACIDAD_COLA,
  MAXIMO_LOTE,
  OPERACION_PREVIA_FALLIDA,
  type OperacionSync,
  type ResultadoOperacion,
  type TipoOperacion,
} from '@malibu/contratos';
import type { BaseSinConexion, FilaOperacion, SituacionOperacion } from './bd.js';
import type { Cifrador } from './cifrado.js';

export type Carga = Record<string, unknown>;

/** Operación con su carga descifrada. */
export type OperacionLocal = Omit<FilaOperacion, 'iv' | 'datos' | 'secuencia' | 'tipo'> & {
  secuencia: number;
  tipo: TipoOperacion;
  carga: Carga;
  /** Depende de otra con problema: no se envía hasta que esa se resuelva. */
  en_espera: boolean;
};

export interface NuevaOperacion {
  id: string;
  tipo: TipoOperacion;
  entidadId: string;
  carga: Carga;
  usuarioId: string;
  /** Hora corregida con el último desfase conocido (R-15). */
  creadaEn: Date;
  desfaseMs: number | null;
  archivos?: string[];
  estadoVistoEn?: string | null;
  versionPrevia?: number | null;
}

export interface VistaCola {
  operaciones: OperacionLocal[];
  bytesFotos: number;
}

export const COLA_VACIA: VistaCola = { operaciones: [], bytesFotos: 0 };

/** UUID v7: ordenado por tiempo (R-14). */
export const nuevoId = (): string => v7();

/** Espera antes del reintento n (1, 2, 4… hasta 60 s). */
export function esperaReintento(intento: number): number {
  return Math.min(60, 2 ** Math.max(0, intento - 1)) * 1000;
}

type ParaOrden = Pick<FilaOperacion, 'id' | 'tipo' | 'entidad_id' | 'servicio_id' | 'situacion'>;

/** Operaciones detenidas por otra anterior del mismo registro que quedó en conflicto o rechazada. */
export function enEspera(ops: readonly ParaOrden[]): Set<string> {
  const detenidas = new Set<string>();
  const registros = new Set<string>();
  const serviciosSinCrear = new Set<string>();
  for (const op of ops) {
    const depende =
      registros.has(op.entidad_id) ||
      (op.servicio_id !== null && serviciosSinCrear.has(op.servicio_id));
    if (op.situacion === 'pendiente' && !depende) continue;
    if (op.situacion === 'pendiente') detenidas.add(op.id);
    registros.add(op.entidad_id);
    if (op.tipo === 'servicio.crear') serviciosSinCrear.add(op.entidad_id);
  }
  return detenidas;
}

/** Hasta 50 operaciones listas para enviar, en el orden en que se hicieron. */
export function siguienteLote<T extends ParaOrden>(ops: readonly T[], maximo = MAXIMO_LOTE): T[] {
  const espera = enEspera(ops);
  return ops.filter((o) => o.situacion === 'pendiente' && !espera.has(o.id)).slice(0, maximo);
}

/** La operación y todo lo que no tiene sentido sin ella (la venta arrastra su cobro y sus marcas). */
export function conDependientes(ops: readonly ParaOrden[], id: string): string[] {
  const inicio = ops.findIndex((o) => o.id === id);
  if (inicio < 0) return [];
  const raiz = ops[inicio]!;
  const arrastra = raiz.tipo === 'servicio.crear' || raiz.tipo === 'servicio.salida';
  return ops
    .slice(inicio)
    .filter(
      (o) =>
        o.id === id ||
        (arrastra &&
          o.entidad_id === raiz.entidad_id &&
          (raiz.tipo === 'servicio.crear' || o.tipo === 'servicio.llegada')) ||
        (raiz.tipo === 'servicio.crear' && o.servicio_id === raiz.entidad_id),
    )
    .map((o) => o.id);
}

/** RNF-21: la cola admite al menos 500 operaciones y 200 MB de fotos; se avisa desde el 80 %. */
export function cercaDelLimite(v: VistaCola): boolean {
  return (
    v.operaciones.length >= CAPACIDAD_COLA.operaciones * 0.8 ||
    v.bytesFotos >= CAPACIDAD_COLA.bytesFotos * 0.8
  );
}

/** Cambia en la carga los identificadores locales de los archivos por los del servidor. */
export function conArchivosDelServidor(carga: Carga, mapa: ReadonlyMap<string, string>): Carga {
  const cambiar = (v: unknown): unknown =>
    typeof v === 'string' ? (mapa.get(v) ?? v) : Array.isArray(v) ? v.map(cambiar) : v;
  const campos = ['comprobante_id', 'recibo_id', 'soporte_id', 'archivos'];
  return Object.fromEntries(
    Object.entries(carga).map(([k, v]) => [k, campos.includes(k) ? cambiar(v) : v]),
  );
}

/** Formato de la API (contracts/sincronizacion.md §2). */
export function paraEnviar(op: OperacionLocal, mapa: ReadonlyMap<string, string>): OperacionSync {
  return {
    id: op.id,
    tipo: op.tipo,
    entidad_id: op.entidad_id,
    carga: conArchivosDelServidor(op.carga, mapa),
    creada_en_disp: op.creada_en_disp,
    desfase_ms: op.desfase_ms,
    hora_origen: 'dispositivo',
    usuario_id: op.usuario_id,
    archivos: op.archivos.map((a) => mapa.get(a) ?? a),
    estado_visto_en: op.estado_visto_en,
  };
}

export class Cola {
  private vista: VistaCola = COLA_VACIA;
  private readonly oyentes = new Set<() => void>();

  constructor(
    private readonly bd: BaseSinConexion,
    private readonly cifrador: Cifrador,
  ) {}

  // Vista para React (useSyncExternalStore): siempre lo último que se leyó de IndexedDB.
  readonly suscribir = (aviso: () => void): (() => void) => {
    this.oyentes.add(aviso);
    return () => this.oyentes.delete(aviso);
  };
  readonly instantanea = (): VistaCola => this.vista;

  /** Vuelve a leer la cola y avisa a las pantallas. */
  async refrescar(): Promise<VistaCola> {
    const [operaciones, tamanos] = await Promise.all([
      this.listar(),
      this.bd.archivos.orderBy('tamano').keys(),
    ]);
    this.vista = { operaciones, bytesFotos: tamanos.reduce<number>((s, t) => s + Number(t), 0) };
    for (const aviso of this.oyentes) aviso();
    return this.vista;
  }

  async listar(): Promise<OperacionLocal[]> {
    const filas = await this.bd.cola.orderBy('secuencia').toArray();
    const espera = enEspera(filas);
    const danadas: number[] = [];
    const operaciones = await Promise.all(
      filas.map(async ({ iv, datos, secuencia, ...resto }) => {
        try {
          return {
            ...resto,
            secuencia: secuencia!,
            tipo: resto.tipo as TipoOperacion,
            carga: await this.cifrador.descifrar<Carga>({ iv, datos }),
            en_espera: espera.has(resto.id),
          };
        } catch {
          // Aísla filas con cifrado dañado para no bloquear el resto de la cola (NEG-05).
          if (resto.situacion !== 'rechazada' || resto.codigo !== 'DATOS_LOCALES_DANADOS') {
            danadas.push(secuencia!);
          }
          return {
            ...resto,
            secuencia: secuencia!,
            tipo: resto.tipo as TipoOperacion,
            situacion: 'rechazada' as SituacionOperacion,
            codigo: 'DATOS_LOCALES_DANADOS',
            mensaje: 'Los datos locales de esta operación están dañados y debe descartarse.',
            opciones: ['anular'] as FilaOperacion['opciones'],
            carga: {},
            en_espera: false,
          };
        }
      }),
    );
    if (danadas.length > 0) {
      await Promise.all(
        danadas.map((seq) =>
          this.bd.cola
            .update(seq, {
              situacion: 'rechazada',
              codigo: 'DATOS_LOCALES_DANADOS',
              mensaje: 'Los datos locales de esta operación están dañados y debe descartarse.',
              opciones: ['anular'],
            })
            .catch(() => undefined),
        ),
      );
    }
    return operaciones;
  }

  async encolar(o: NuevaOperacion): Promise<void> {
    const cifrado = await this.cifrador.cifrar(o.carga);
    const servicioId = o.carga.servicio_id;
    await this.bd.cola.add({
      id: o.id,
      tipo: o.tipo,
      entidad_id: o.entidadId,
      servicio_id: typeof servicioId === 'string' ? servicioId : null,
      situacion: 'pendiente',
      creada_en_disp: o.creadaEn.toISOString(),
      desfase_ms: o.desfaseMs,
      usuario_id: o.usuarioId,
      archivos: o.archivos ?? [],
      estado_visto_en: o.estadoVistoEn ?? null,
      version_previa: o.versionPrevia ?? null,
      intentos: 0,
      codigo: null,
      mensaje: null,
      opciones: [],
      ...cifrado,
    });
    await this.refrescar();
  }

  /**
   * Aplica los resultados de un lote: borra lo confirmado con sus fotos y marca lo que tuvo problema. Las
   * que respondieron `OPERACION_PREVIA_FALLIDA` siguen pendientes, en espera de la anterior.
   */
  async registrar(resultados: readonly ResultadoOperacion[]): Promise<void> {
    await this.bd.transaction('rw', this.bd.cola, this.bd.archivos, async () => {
      for (const r of resultados) {
        const fila = await this.bd.cola.where('id').equals(r.id).first();
        if (!fila) continue;
        if (r.resultado === 'aplicada' || r.resultado === 'duplicada') {
          await this.bd.cola.delete(fila.secuencia!);
          await this.bd.archivos.bulkDelete(fila.archivos);
          continue;
        }
        const cambios: Partial<FilaOperacion> = { intentos: fila.intentos + 1 };
        if (r.codigo === ARCHIVO_PENDIENTE && fila.intentos < 3 && fila.archivos.length > 0) {
          // El servidor no tiene confirmada la foto: se sube de nuevo en el siguiente intento.
          await this.bd.archivos
            .where('id')
            .anyOf(fila.archivos)
            .modify((a) => {
              a.servidor_id = null;
            });
        } else if (r.codigo !== OPERACION_PREVIA_FALLIDA) {
          cambios.situacion = r.resultado as SituacionOperacion;
          cambios.codigo = r.codigo ?? null;
          cambios.mensaje = r.mensaje ?? r.detalles?.[0]?.mensaje ?? null;
          cambios.opciones = r.opciones ?? ['reintentar', 'anular'];
        }
        await this.bd.cola.update(fila.secuencia!, cambios);
      }
    });
    await this.refrescar();
  }

  private async cambiarCarga(fila: FilaOperacion, cambios: Carga): Promise<Partial<FilaOperacion>> {
    const carga = await this.cifrador.descifrar<Carga>(fila);
    return this.cifrador.cifrar({ ...carga, ...cambios });
  }

  /** Vuelve a dejar lista una operación con problema, con los cambios que la resuelven. */
  async resolver(id: string, cambios: Carga = {}): Promise<void> {
    const fila = await this.bd.cola.where('id').equals(id).first();
    if (!fila) return;
    const cifrado = await this.cambiarCarga(fila, cambios);
    await this.bd.cola.update(fila.secuencia!, {
      ...cifrado,
      situacion: 'pendiente',
      codigo: null,
      mensaje: null,
      opciones: [],
      intentos: 0,
    });
    await this.refrescar();
  }

  /**
   * El servicio cambió en la oficina mientras el celular estaba sin señal: las operaciones que quedan de
   * ese servicio se corren a la versión actual para volver a intentarlas.
   */
  async alinearVersion(id: string, versionActual: number): Promise<void> {
    const ops = await this.listar();
    const raiz = ops.find((o) => o.id === id);
    if (!raiz || raiz.version_previa === null) return this.resolver(id);
    const delta = versionActual - raiz.version_previa;
    const afectadas = ops.filter(
      (o) =>
        o.entidad_id === raiz.entidad_id &&
        o.secuencia >= raiz.secuencia &&
        o.version_previa !== null,
    );
    // Prepara las cargas cifradas antes de abrir la transacción IndexedDB (WebCrypto es asíncrono).
    const actualizaciones = await Promise.all(
      afectadas.map(async (o) => {
        const cifrado =
          typeof o.carga.version === 'number'
            ? await this.cifrador.cifrar({ ...o.carga, version: o.carga.version + delta })
            : {};
        return {
          secuencia: o.secuencia,
          cambios: {
            ...cifrado,
            version_previa: o.version_previa! + delta,
            ...(o.id === id
              ? {
                  situacion: 'pendiente' as const,
                  codigo: null,
                  mensaje: null,
                  opciones: [],
                  intentos: 0,
                }
              : {}),
          },
        };
      }),
    );
    await this.bd.transaction('rw', this.bd.cola, async () => {
      for (const a of actualizaciones) {
        await this.bd.cola.update(a.secuencia, a.cambios);
      }
    });
    await this.refrescar();
  }

  /** Descarta la operación y lo que depende de ella, con sus fotos. Devuelve cuántas salieron. */
  async descartar(id: string): Promise<number> {
    const filas = await this.bd.cola.orderBy('secuencia').toArray();
    const ids = new Set(conDependientes(filas, id));
    const salen = filas.filter((f) => ids.has(f.id));
    await this.bd.transaction('rw', this.bd.cola, this.bd.archivos, async () => {
      await this.bd.cola.bulkDelete(salen.map((f) => f.secuencia!));
      await this.bd.archivos.bulkDelete(salen.flatMap((f) => f.archivos));
    });
    await this.refrescar();
    return salen.length;
  }
}
