// Doble del almacenamiento S3: guarda los objetos en memoria y firma URL ficticias.
import type { AlmacenObjetos } from '../../src/infra/almacen.js';

export class AlmacenFalso implements AlmacenObjetos {
  readonly objetos = new Map<string, Uint8Array>();
  readonly borrados: string[] = [];

  async firmarCarga(clave: string, mime: string, segundos: number) {
    return {
      url: `https://almacen.prueba/${clave}?accion=put&expira=${segundos}`,
      cabeceras: { 'Content-Type': mime },
    };
  }

  async firmarLectura(clave: string, segundos: number) {
    return `https://almacen.prueba/${clave}?accion=get&expira=${segundos}`;
  }

  async leer(clave: string) {
    return this.objetos.get(clave) ?? null;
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
