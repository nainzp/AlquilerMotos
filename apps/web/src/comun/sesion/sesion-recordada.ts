// Sesión sin señal (RF-062): si al abrir la aplicación no hay red, un usuario de playa sigue con los datos
// de su última sesión en este dispositivo (cifrados) mientras no pasen las 12 horas que dura en el
// servidor. No hay token hasta que vuelva la señal y la sesión se renueve: nada de esto da permisos en la
// API. El cierre de sesión hecho sin señal se completa en el servidor al volver.
import { YoRespuesta } from '@malibu/contratos';
import { almacen, COPIA, operaSinConexion } from '../../offline/offline.js';

const VIGENCIA_MS = 12 * 60 * 60_000;
const CLAVE_SALIDA = 'malibu.salida_pendiente';

interface Recordada {
  yo: YoRespuesta;
  /** Último contacto con el servidor con esta sesión. */
  en: number;
}

export async function recordarSesion(yo: YoRespuesta): Promise<void> {
  try {
    const previa = await almacen.leer<Recordada>(COPIA.yo);
    // Otro operador: no queda en el dispositivo nada de lo que consultó el anterior.
    if (previa && previa.yo.id !== yo.id) await almacen.limpiar();
    if (operaSinConexion(yo.rol)) await almacen.guardar(COPIA.yo, { yo, en: Date.now() });
    else await almacen.limpiar();
  } catch {
    // Sin IndexedDB (modo privado, almacenamiento lleno): la sesión sigue en línea.
  }
}

export async function sesionRecordada(): Promise<YoRespuesta | null> {
  try {
    const r = await almacen.leer<Recordada>(COPIA.yo);
    if (!r || Math.abs(Date.now() - r.en) > VIGENCIA_MS) return null;
    return YoRespuesta.parse(r.yo);
  } catch {
    return null;
  }
}

export async function olvidarSesion(): Promise<void> {
  await almacen.limpiar().catch(() => undefined);
}

export const salidaPendiente = {
  hay(): boolean {
    try {
      return localStorage.getItem(CLAVE_SALIDA) === '1';
    } catch {
      return false;
    }
  },
  fijar(pendiente: boolean): void {
    try {
      if (pendiente) localStorage.setItem(CLAVE_SALIDA, '1');
      else localStorage.removeItem(CLAVE_SALIDA);
    } catch {
      // Sin almacenamiento local no hay forma de recordarlo.
    }
  },
};
