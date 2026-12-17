// Bloqueo de la playa que sobrevive a la recarga (RF-059): la última actividad y el bloqueo se guardan en
// el dispositivo. Así, recargar, cerrar y abrir la aplicación o escribir otra dirección no lo quitan. Solo
// lo quita un PIN válido, un ingreso con contraseña o el cierre de la sesión.
const CLAVE = 'malibu.bloqueo_playa';
export const MINUTOS_BLOQUEO = 5;
export const MS_BLOQUEO = MINUTOS_BLOQUEO * 60_000;

interface Registro {
  /** Última actividad en la playa, en milisegundos del reloj del dispositivo. */
  ultima: number;
  bloqueado: boolean;
}

/** Un reloj que retrocede más del límite también bloquea: atrasar la hora no evita el PIN. */
export function debeBloquear(ultimaActividad: number, ahora: number, limite = MS_BLOQUEO): boolean {
  return Math.abs(ahora - ultimaActividad) >= limite;
}

function leer(): Registro | null {
  try {
    const r = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Partial<Registro> | null;
    return r && typeof r.ultima === 'number'
      ? { ultima: r.ultima, bloqueado: !!r.bloqueado }
      : null;
  } catch {
    return null;
  }
}

function escribir(r: Registro): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(r));
  } catch {
    // Sin almacenamiento local, el bloqueo vale mientras la página siga abierta.
  }
}

export const bloqueoPlaya = {
  /** Última actividad guardada (también la de otra pestaña), o `null` si la playa no está en uso. */
  ultima: (): number | null => leer()?.ultima ?? null,
  /** ¿Quedó bloqueada, o pasó el límite con la aplicación cerrada? */
  pendiente(ahora: number, limite = MS_BLOQUEO): boolean {
    const r = leer();
    return !!r && (r.bloqueado || debeBloquear(r.ultima, ahora, limite));
  },
  /** Anota actividad; con la pantalla bloqueada no cambia nada. */
  anotar(ahora: number): void {
    if (!leer()?.bloqueado) escribir({ ultima: ahora, bloqueado: false });
  },
  bloquear(ahora: number): void {
    escribir({ ultima: leer()?.ultima ?? ahora, bloqueado: true });
  },
  quitar(): void {
    try {
      localStorage.removeItem(CLAVE);
    } catch {
      // Sin almacenamiento local no hay nada guardado.
    }
  },
};
