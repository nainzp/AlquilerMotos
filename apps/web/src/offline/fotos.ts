// T151 · Fotos tomadas sin señal: se guardan comprimidas y cifradas en el dispositivo, y se suben antes que
// la operación que las cita. El identificador local se cambia por el del servidor al enviar.
import type { TipoArchivo } from '../comun/imagenes/subirArchivo.js';
import type { BaseSinConexion } from './bd.js';
import type { Cifrador } from './cifrado.js';
import { nuevoId } from './cola.js';

export type SubirPreparado = (
  archivo: File,
  tipo: TipoArchivo,
  jornadaId?: string,
) => Promise<string>;

const DIA_MS = 24 * 60 * 60_000;
/** Cargas simultáneas al volver la señal. */
const EN_PARALELO = 4;

export class AlmacenFotos {
  constructor(
    private readonly bd: BaseSinConexion,
    private readonly cifrador: Cifrador,
    private readonly subir: SubirPreparado,
  ) {}

  /** Guarda una foto ya comprimida y devuelve su identificador local. */
  async guardar(archivo: File, tipo: TipoArchivo, jornadaId?: string): Promise<string> {
    const id = nuevoId();
    const cifrado = await this.cifrador.cifrarBytes(await archivo.arrayBuffer());
    await this.bd.archivos.add({
      id,
      servidor_id: null,
      tipo,
      mime: archivo.type,
      nombre: archivo.name,
      tamano: archivo.size,
      jornada_id: jornadaId ?? null,
      guardado_en: Date.now(),
      ...cifrado,
    });
    return id;
  }

  /** De los ids dados, cuáles son fotos guardadas en el dispositivo. */
  locales(ids: readonly string[]): Promise<string[]> {
    return this.bd.archivos
      .where('id')
      .anyOf([...ids])
      .primaryKeys();
  }

  /** Sube las que falten y devuelve el mapa local → servidor. Falla si se va la señal. */
  async resolver(ids: readonly string[]): Promise<Map<string, string>> {
    const mapa = new Map<string, string>();
    const pendientes = [...new Set(ids)];
    const trabajar = async () => {
      for (let id = pendientes.shift(); id; id = pendientes.shift()) {
        const fila = await this.bd.archivos.get(id);
        if (!fila) continue; // ya era un archivo del servidor
        if (!fila.servidor_id) {
          const datos = await this.cifrador.descifrarBytes(fila);
          fila.servidor_id = await this.subir(
            new File([datos], fila.nombre, { type: fila.mime }),
            fila.tipo as TipoArchivo,
            fila.jornada_id ?? undefined,
          );
          await this.bd.archivos.update(id, { servidor_id: fila.servidor_id });
        }
        mapa.set(id, fila.servidor_id);
      }
    };
    await Promise.all(Array.from({ length: EN_PARALELO }, trabajar));
    return mapa;
  }

  borrar(ids: readonly string[]): Promise<void> {
    return this.bd.archivos.bulkDelete([...ids]);
  }

  /** Fotos de formularios que no se guardaron (más de un día y sin operación que las cite). */
  async limpiarHuerfanas(ahora = Date.now()): Promise<void> {
    const citadas = new Set((await this.bd.cola.toArray()).flatMap((o) => o.archivos));
    const viejas = await this.bd.archivos
      .where('guardado_en')
      .below(ahora - DIA_MS)
      .primaryKeys();
    await this.bd.archivos.bulkDelete(viejas.filter((id) => !citadas.has(id)));
  }
}
