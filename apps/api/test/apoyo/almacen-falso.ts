// Doble del almacenamiento S3: guarda los objetos en memoria y firma URL ficticias.
import type { AlmacenObjetos, OpcionesLecturaUrl } from '../../src/infra/almacen.js';

export class AlmacenFalso implements AlmacenObjetos {
  readonly objetos = new Map<string, Uint8Array>();
  readonly borrados: string[] = [];

  async firmarCarga(clave: string, mime: string, segundos: number, _tamanoBytes?: number) {
    return {
      url: `https://almacen.prueba/${clave}?accion=put&expira=${segundos}`,
      cabeceras: { 'Content-Type': mime },
    };
  }

  async firmarLectura(clave: string, segundos: number, _opciones?: OpcionesLecturaUrl) {
    return `https://almacen.prueba/${clave}?accion=get&expira=${segundos}`;
  }

  async metadatos(clave: string) {
    const o = this.objetos.get(clave);
    return o ? { tamanoBytes: o.byteLength } : null;
  }

  async leer(clave: string, maxBytes?: number) {
    const o = this.objetos.get(clave);
    if (!o) return null;
    if (maxBytes !== undefined && o.byteLength > maxBytes) {
      throw new Error(`El objeto supera el límite permitido (${maxBytes} bytes)`);
    }
    return o;
  }

  async copiar(origen: string, destino: string) {
    const o = this.objetos.get(origen);
    if (!o) throw new Error(`No existe ${origen}`);
    this.objetos.set(destino, new Uint8Array(o));
  }

  async guardar(clave: string, _mime: string, contenido: Uint8Array) {
    this.objetos.set(clave, contenido);
  }

  async borrar(clave: string) {
    this.objetos.delete(clave);
    this.borrados.push(clave);
  }

  /** Simula el PUT del cliente a la URL firmada. */
  subir(url: string, contenido: Uint8Array): void {
    const clave = decodeURIComponent(new URL(url).pathname.slice(1));
    this.objetos.set(clave, contenido);
  }
}
