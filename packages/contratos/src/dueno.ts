// T163 · Consulta del dueño (contracts/api-rest.md §10, RF-051, D-01 y D-02): resumen del mes y
// liquidación de un día, siempre solo de sus motos.
import { z } from 'zod';
import { EstadoTransferencia, FechaLocal, Instante, Monto, Uuid } from './comunes.js';
import { LiquidacionMoto, JornadaBreve, TipoLiquidacion } from './liquidacion.js';
import { Referencia } from './registros.js';

export const ConsultaResumenDueno = z.strictObject({
  mes: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'El mes va como aaaa-mm')
    .optional(),
  moto_id: Uuid.optional(),
});
export type ConsultaResumenDueno = z.infer<typeof ConsultaResumenDueno>;

/** Fila de D-01: una moto en un día. */
export const DiaDueno = z.object({
  jornada_id: Uuid,
  fecha: FechaLocal,
  tipo: TipoLiquidacion,
  moto: Referencia,
  servicios: z.number().int(),
  venta: Monto,
  ingreso_dueno: Monto,
  /** La transferencia es una sola por dueño y día; `null` mientras la liquidación sea preliminar. */
  transferencia: EstadoTransferencia.nullable(),
});
export type DiaDueno = z.infer<typeof DiaDueno>;

/** `GET /dueno/resumen`. */
export const ResumenDueno = z.object({
  mes: z.string(),
  motos: z.array(Referencia),
  kpis: z.object({
    ventas: Monto,
    ingreso_dueno: Monto,
    transferido: Monto,
    pendiente: Monto,
  }),
  dias: z.array(DiaDueno),
});
export type ResumenDueno = z.infer<typeof ResumenDueno>;

export const ServicioDueno = z.object({
  id: Uuid,
  moto: Referencia,
  plan: z.string(),
  minutos: z.number().int(),
  salida_en: Instante.nullable(),
  llegada_en: Instante.nullable(),
  valor_total: Monto,
});
export type ServicioDueno = z.infer<typeof ServicioDueno>;

export const ConsultaLiquidacionDueno = z.strictObject({ moto_id: Uuid.optional() });
export type ConsultaLiquidacionDueno = z.infer<typeof ConsultaLiquidacionDueno>;

/** `GET /dueno/liquidaciones/{jornada_id}` (D-02). */
export const LiquidacionDueno = z.object({
  jornada: JornadaBreve,
  tipo: TipoLiquidacion,
  version: z.number().int().min(0),
  por_moto: z.array(LiquidacionMoto.omit({ por_motorista: true })),
  servicios: z.array(ServicioDueno),
  total: Monto,
  transferencia: z
    .object({
      estado: EstadoTransferencia,
      valor: Monto,
      referencia: z.string().nullable(),
      transferido_en: Instante.nullable(),
      motivo_retencion: z.string().nullable(),
    })
    .nullable(),
  /** Saldo de la bolsa común de mantenimiento; `null` en la preliminar. */
  saldo_fondo: Monto.nullable(),
  /** Ruta del PDF de la versión, si la liquidación es definitiva. */
  pdf: z.string().nullable(),
});
export type LiquidacionDueno = z.infer<typeof LiquidacionDueno>;
