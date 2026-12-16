// Piezas de la operación sin conexión de este dispositivo, ya armadas (T150 a T152). Se crean una vez y
// las usan la sesión, las pantallas de playa y el sincronizador.
import type { Rol } from '@malibu/contratos';
import { api, esSinConexion, idDispositivo } from '../comun/api/cliente.js';
import { subirPreparado } from '../comun/imagenes/subirArchivo.js';
import { VERSION_APP } from '../comun/preferencias.js';
import { AlmacenEstado, BaseSinConexion } from './bd.js';
import { Cifrador } from './cifrado.js';
import { Cola } from './cola.js';
import { AlmacenFotos } from './fotos.js';
import { PinSinConexion } from './pin.js';
import { Sincronizador } from './sincronizador.js';

/** Roles con operación sin señal (los mismos que acepta `POST /sync`). El administrador opera en línea. */
const ROLES_SIN_CONEXION: readonly Rol[] = ['jefe_playa', 'planillero', 'motorista', 'vendedor'];
export const operaSinConexion = (rol: Rol): boolean => ROLES_SIN_CONEXION.includes(rol);

export const bd = new BaseSinConexion();
const cifrador = new Cifrador(bd);
export const almacen = new AlmacenEstado(bd, cifrador);
export const pinSinConexion = new PinSinConexion(almacen);
export const cola = new Cola(bd, cifrador);
export const fotos = new AlmacenFotos(bd, cifrador, subirPreparado);

type Ganchos = Pick<
  ConstructorParameters<typeof Sincronizador>[0],
  'alConfirmar' | 'alTerminarLote'
>;
/** Los fija la interfaz (necesitan TanStack Query y los avisos). */
export const ganchos: Ganchos = {};

export const sincronizador = new Sincronizador({
  cola,
  fotos,
  dispositivoId: idDispositivo,
  enviarLote: (lote) => api.post('/sync', lote, { limiteMs: 60_000 }),
  enviarLatido: (latido) => api.post('/dispositivos/latido', latido, { limiteMs: 10_000 }),
  versionApp: VERSION_APP,
  alConfirmar: (ops) => ganchos.alConfirmar?.(ops),
  alTerminarLote: (r) => ganchos.alTerminarLote?.(r),
});

/** Claves del almacén `estado`. */
export const COPIA = { jornada: 'jornada', miDia: 'mi-dia', yo: 'yo' } as const;

/** El valor va envuelto: «no hay jornada» (`null`) también es una respuesta que se recuerda. */
export const leerCopia = <T>(clave: string): Promise<{ valor: T } | null> =>
  almacen.leer<{ valor: T }>(clave).catch(() => null);
export const guardarCopia = (clave: string, valor: unknown): Promise<void> =>
  almacen.guardar(clave, { valor }).catch(() => undefined);

/**
 * Lee del servidor y guarda una copia cifrada; sin señal devuelve la última copia. Nunca falla por no
 * poder guardar (almacenamiento lleno o bloqueado): la pantalla sigue con lo que respondió el servidor.
 */
export async function conCopia<T>(clave: string, rol: Rol, leer: () => Promise<T>): Promise<T> {
  // La oficina trabaja en línea: no se dejan datos de la jornada en sus equipos.
  if (!operaSinConexion(rol)) return leer();
  try {
    const valor = await leer();
    await guardarCopia(clave, valor);
    return valor;
  } catch (error) {
    if (!esSinConexion(error)) throw error;
    const copia = await leerCopia<T>(clave);
    if (!copia) throw error;
    return copia.valor;
  }
}
