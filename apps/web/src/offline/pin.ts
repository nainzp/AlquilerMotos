// Desbloqueo con PIN sin señal (RF-059): el servidor es quien valida el PIN, pero en la playa la pantalla
// se bloquea a los 5 minutos aunque no haya red. Después de un desbloqueo en línea se guarda, cifrado con
// la clave del dispositivo, un verificador PBKDF2 del PIN (nunca el PIN) que solo sirve para el mismo
// usuario en este dispositivo. Cinco errores lo anulan hasta que vuelva la señal. Cambiar de usuario y
// volver a ingresar siempre exigen conexión. Alcance: igual que la cola (cifrado.ts), frena a quien toma el
// celular, no a quien extraiga y descifre su almacenamiento: un PIN de 6 dígitos se puede probar completo.
import type { AlmacenEstado } from './bd.js';

const ITERACIONES = 600_000;
export const INTENTOS_PIN = 5;
const CLAVE = 'pin';

interface Verificador {
  usuario_id: string;
  sal: string;
  hash: string;
  iteraciones: number;
  fallos: number;
}

export type ResultadoPin =
  | { resultado: 'correcto' }
  | { resultado: 'incorrecto'; quedan: number }
  | { resultado: 'bloqueado' }
  /** Este usuario no ha confirmado su PIN con señal en este dispositivo. */
  | { resultado: 'sin_verificador' };

const hex = (b: ArrayBuffer | Uint8Array): string =>
  [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (h: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(h.match(/../g) ?? [], (x) => Number.parseInt(x, 16));

async function derivar(pin: string, sal: string, iteraciones: number): Promise<string> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes(sal), iterations: iteraciones },
    base,
    256,
  );
  return hex(bits);
}

export class PinSinConexion {
  constructor(
    private readonly almacen: AlmacenEstado,
    private readonly iteraciones = ITERACIONES,
  ) {}

  /** Tras validar el PIN en línea (desbloqueo, confirmación o cambio). */
  async recordar(usuarioId: string, pin: string): Promise<void> {
    const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
    const v: Verificador = {
      usuario_id: usuarioId,
      sal,
      hash: await derivar(pin, sal, this.iteraciones),
      iteraciones: this.iteraciones,
      fallos: 0,
    };
    await this.almacen.guardar(CLAVE, v);
  }

  async listo(usuarioId: string): Promise<boolean> {
    return (await this.almacen.leer<Verificador>(CLAVE))?.usuario_id === usuarioId;
  }

  async verificar(usuarioId: string, pin: string): Promise<ResultadoPin> {
    const v = await this.almacen.leer<Verificador>(CLAVE);
    if (!v || v.usuario_id !== usuarioId) return { resultado: 'sin_verificador' };
    if (v.fallos >= INTENTOS_PIN) return { resultado: 'bloqueado' };
    const correcto = (await derivar(pin, v.sal, v.iteraciones)) === v.hash;
    const fallos = correcto ? 0 : v.fallos + 1;
    await this.almacen.guardar(CLAVE, { ...v, fallos });
    if (correcto) return { resultado: 'correcto' };
    return fallos >= INTENTOS_PIN
      ? { resultado: 'bloqueado' }
      : { resultado: 'incorrecto', quedan: INTENTOS_PIN - fallos };
  }
}
