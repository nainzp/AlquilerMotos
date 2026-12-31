// T158 · Tablero en vivo (contracts/api-rest.md §9, RF-046, O-02): cifras de la jornada en curso, motos
// en el agua, alertas abiertas y últimos movimientos.
import { z } from 'zod';
import { Instante, Monto, Uuid } from './comunes.js';
import { JornadaBreve } from './liquidacion.js';
import { Referencia } from './registros.js';

/** Estado de caja del tablero: con novedades aprobadas sigue teniendo diferencias. */
export const CajaTablero = z.enum(['cuadrada', 'con_diferencias', 'sin_arqueo']);
export type CajaTablero = z.infer<typeof CajaTablero>;

export const AlertaTablero = z.object({
  codigo: z.enum([
    'vencidos',
    'novedades_por_resolver',
    'tanqueos_por_aprobar',
    'descuadre',
    'apertura_forzada',
    'dueno_en_contra',
    'dispositivos_sin_sincronizar',
  ]),
  mensaje: z.string(),
  cantidad: z.number().int(),
  /** Nombres de motos, medios, dueños o dispositivos afectados. */
  detalle: z.array(z.string()),
  enlace: z.string(),
});
export type AlertaTablero = z.infer<typeof AlertaTablero>;

export const MovimientoTablero = z.object({
  id: z.string(),
  en: Instante,
  tipo: z.enum([
    'venta',
    'pago',
    'devolucion',
    'salida',
    'llegada',
    'cambio_moto',
    'anulacion',
    'tanqueo',
    'gasto',
    'novedad',
    'dron',
  ]),
  /** Moto, operador o «Jornada» a la que pertenece el movimiento. */
  sujeto: z.string(),
  detalle: z.string(),
  valor: Monto.nullable(),
});
export type MovimientoTablero = z.infer<typeof MovimientoTablero>;

/** `GET /tablero`. Sin jornada en curso, `jornada` es `null` y las cifras van en cero. */
export const Tablero = z.object({
  jornada: JornadaBreve.nullable(),
  kpis: z.object({
    /** Suma del valor total de los servicios no anulados (igual que «Total vendido»). */
    ventas: Monto,
    /** Pagos no anulados de los servicios. */
    cobrado: Monto,
    /** Producido del dron, aparte de las motos. */
    dron: Monto,
    servicios: z.number().int(),
    /** Minutos reales de los servicios que ya llegaron; los que siguen en el agua los suma la pantalla. */
    minutos_agua_terminados: z.number().int(),
    caja: CajaTablero,
  }),
  ventas_por_moto: z.array(
    z.object({ moto: Referencia, servicios: z.number().int(), valor: Monto }),
  ),
  /** Lo recibido por cada medio de pago, incluido el dron recaudado en caja. */
  medios_pago: z.array(z.object({ id: z.number().int(), nombre: z.string(), valor: Monto })),
  en_agua: z.array(
    z.object({
      servicio_id: Uuid,
      moto: Referencia,
      motorista: z.string().nullable(),
      salida_en: Instante,
      minutos_contratados: z.number().int(),
    }),
  ),
  minutos_previos: z.number().int(),
  alertas: z.array(AlertaTablero),
  actividad: z.array(MovimientoTablero),
  calculado_en: Instante,
});
export type Tablero = z.infer<typeof Tablero>;
