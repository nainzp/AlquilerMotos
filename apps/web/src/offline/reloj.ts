// T057 · Desfase del reloj del dispositivo respecto del servidor (R-15). Cada respuesta trae
// `X-Servidor-En`; el desfase se estima con el punto medio del viaje y se guarda por dispositivo para
// marcar horas sin conexión con la hora corregida.
export const CLAVE_DESFASE = 'malibu.reloj.desfase_ms';

export interface Almacenamiento {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
}

function almacenamientoPorDefecto(): Almacenamiento | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export class Reloj {
  private desfase: number;
  private medido: boolean;

  constructor(
    private readonly almacen: Almacenamiento | null = almacenamientoPorDefecto(),
    private readonly ahora: () => number = Date.now,
  ) {
    const guardado = Number.parseInt(almacen?.getItem(CLAVE_DESFASE) ?? '', 10);
    this.medido = Number.isFinite(guardado);
    this.desfase = this.medido ? guardado : 0;
  }

  /** Último desfase medido, o `null` si este dispositivo nunca ha hablado con el servidor (RNF-23). */
  get desfaseConocido(): number | null {
    return this.medido ? this.desfase : null;
  }

  /** Desfase en milisegundos: positivo si el servidor va adelantado respecto del dispositivo. */
  get desfaseMs(): number {
    return this.desfase;
  }

  /** desfase = servidor_en − (enviado + recibido) / 2 */
  registrarMuestra(enviadoMs: number, recibidoMs: number, servidorEn: string): void {
    const servidor = Date.parse(servidorEn);
    if (!Number.isFinite(servidor) || recibidoMs < enviadoMs) return;
    this.desfase = Math.round(servidor - (enviadoMs + recibidoMs) / 2);
    this.medido = true;
    try {
      this.almacen?.setItem(CLAVE_DESFASE, String(this.desfase));
    } catch {
      // Sin almacenamiento disponible: el desfase vale para esta sesión.
    }
  }

  /** Hora actual corregida con el desfase del servidor. */
  ahoraCorregido(): Date {
    return new Date(this.ahora() + this.desfase);
  }
}

export const reloj = new Reloj();
