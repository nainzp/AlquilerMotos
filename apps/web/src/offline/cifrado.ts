// T150 · Cifrado de lo que la playa guarda en el dispositivo (RF-062, R-14): AES-GCM de 256 bits con una
// clave que WebCrypto genera como NO exportable y que se guarda en IndexedDB. Ni la aplicación puede leer
// sus bytes. Alcance de la protección: evita la lectura casual del almacenamiento (copiar los archivos del
// perfil, mirar IndexedDB con las herramientas del navegador), NO a quien controle el navegador
// desbloqueado, que puede pedirle a la propia aplicación que descifre.
import type { BaseSinConexion } from './bd.js';

export interface Cifrado {
  iv: Uint8Array<ArrayBuffer>;
  datos: ArrayBuffer;
}

const ALGORITMO = 'AES-GCM';

export class Cifrador {
  private clave: Promise<CryptoKey> | null = null;

  constructor(private readonly bd: BaseSinConexion) {}

  /** Clave del dispositivo: la guardada o una nueva. */
  private obtenerClave(): Promise<CryptoKey> {
    this.clave ??= this.leerOCrear().catch((error: unknown) => {
      this.clave = null;
      throw error;
    });
    return this.clave;
  }

  private async leerOCrear(): Promise<CryptoKey> {
    const guardada = await this.bd.claves.get('cola');
    if (guardada) return guardada.clave;
    const nueva = await crypto.subtle.generateKey({ name: ALGORITMO, length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    // Dos pestañas a la vez: gana la primera que la guarda y las dos usan esa.
    return this.bd.transaction('rw', this.bd.claves, async () => {
      const otra = await this.bd.claves.get('cola');
      if (otra) return otra.clave;
      await this.bd.claves.add({ id: 'cola', clave: nueva });
      return nueva;
    });
  }

  async cifrarBytes(datos: BufferSource): Promise<Cifrado> {
    // Un vector nuevo en cada cifrado: AES-GCM pierde su seguridad si se repite con la misma clave.
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const clave = await this.obtenerClave();
    return { iv, datos: await crypto.subtle.encrypt({ name: ALGORITMO, iv }, clave, datos) };
  }

  async descifrarBytes(c: Cifrado): Promise<ArrayBuffer> {
    const clave = await this.obtenerClave();
    return crypto.subtle.decrypt({ name: ALGORITMO, iv: c.iv }, clave, c.datos);
  }

  cifrar(valor: unknown): Promise<Cifrado> {
    return this.cifrarBytes(new TextEncoder().encode(JSON.stringify(valor)));
  }

  async descifrar<T>(c: Cifrado): Promise<T> {
    return JSON.parse(new TextDecoder().decode(await this.descifrarBytes(c))) as T;
  }
}
