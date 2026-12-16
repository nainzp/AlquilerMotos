// T150 · Almacenes de la playa sin conexión en IndexedDB con Dexie (R-14): `estado` (copia local de la
// jornada, «Mi día» y el usuario), `cola` (operaciones por enviar) y `archivos` (fotos comprimidas), más
// la clave del dispositivo. Las cargas, el estado y las fotos van cifrados (cifrado.ts); en claro solo
// queda lo que hace falta para ordenar y mostrar la cola.
import Dexie, { type Table } from 'dexie';
import type { OpcionResolucion } from '@malibu/contratos';
import { Cifrador, type Cifrado } from './cifrado.js';

export interface FilaClave {
  id: 'cola';
  clave: CryptoKey;
}

export interface FilaEstado extends Cifrado {
  clave: string;
  guardado_en: number;
}

export type SituacionOperacion = 'pendiente' | 'conflicto' | 'rechazada';

export interface FilaOperacion extends Cifrado {
  /** Orden de registro en el dispositivo (FIFO). */
  secuencia?: number;
  id: string;
  tipo: string;
  entidad_id: string;
  /** Servicio del que depende una novedad creada sin señal (su venta debe ir antes). */
  servicio_id: string | null;
  situacion: SituacionOperacion;
  creada_en_disp: string;
  desfase_ms: number | null;
  usuario_id: string;
  /** Archivos locales (almacén `archivos`) que se suben antes que la operación. */
  archivos: string[];
  estado_visto_en: string | null;
  /** Versión del servicio sobre la que se hizo: evita contar dos veces lo que el servidor ya tiene. */
  version_previa: number | null;
  intentos: number;
  codigo: string | null;
  mensaje: string | null;
  opciones: OpcionResolucion[];
}

export interface FilaArchivo extends Cifrado {
  /** Identificador local; el del servidor llega al subirlo. */
  id: string;
  servidor_id: string | null;
  tipo: string;
  mime: string;
  nombre: string;
  tamano: number;
  jornada_id: string | null;
  guardado_en: number;
}

export class BaseSinConexion extends Dexie {
  claves!: Table<FilaClave, string>;
  estado!: Table<FilaEstado, string>;
  cola!: Table<FilaOperacion, number>;
  archivos!: Table<FilaArchivo, string>;

  constructor(nombre = 'malibu') {
    super(nombre);
    this.version(1).stores({
      claves: 'id',
      estado: 'clave',
      cola: '++secuencia, &id, situacion',
      // El tamaño y la fecha van indexados para sumarlos o filtrarlos sin cargar las fotos en memoria.
      archivos: 'id, tamano, guardado_en',
    });
  }
}

/** Copias cifradas de lo último que se leyó del servidor. */
export class AlmacenEstado {
  constructor(
    private readonly bd: BaseSinConexion,
    private readonly cifrador: Cifrador,
  ) {}

  async guardar(clave: string, valor: unknown): Promise<void> {
    const cifrado = await this.cifrador.cifrar(valor);
    await this.bd.estado.put({ clave, guardado_en: Date.now(), ...cifrado });
  }

  /** `null` si no hay copia o si ya no se puede descifrar (la clave se perdió con el almacenamiento). */
  async leer<T>(clave: string): Promise<T | null> {
    const fila = await this.bd.estado.get(clave);
    if (!fila) return null;
    try {
      return await this.cifrador.descifrar<T>(fila);
    } catch {
      return null;
    }
  }

  borrar(clave: string): Promise<void> {
    return this.bd.estado.delete(clave);
  }

  /** Al cerrar sesión: no queda copia de la jornada ni del usuario. La cola se conserva. */
  limpiar(): Promise<void> {
    return this.bd.estado.clear();
  }
}
