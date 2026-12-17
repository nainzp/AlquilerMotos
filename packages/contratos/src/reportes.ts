// T159 a T161 · Reportes (contracts/api-rest.md §9, RF-048 a RF-050, RNF-04): resumen diario, reportes por
// rango de fechas, trabajos en segundo plano, historial de exportaciones y enlace del dueño.
import { z } from 'zod';
import { FechaLocal, Instante, TipoBeneficiario, Uuid } from './comunes.js';

export const FormatoReporte = z.enum(['xlsx', 'pdf']);
export type FormatoReporte = z.infer<typeof FormatoReporte>;

/** Reportes por rango de fechas (RF-050). */
export const TipoReporte = z.enum([
  'ventas-moto-dia',
  'ventas-medio',
  'pagos-beneficiario',
  'fondo-mantenimiento',
  'gasolina-moto',
  'diferencia-gasolina',
  'motoristas',
  'novedades',
  'descuadres',
]);
export type TipoReporte = z.infer<typeof TipoReporte>;

/** Días de un reporte por rango, contando el primero y el último. */
export const MAX_DIAS_REPORTE = 366;

/** `POST /reportes/{tipo}`: rango, formato y filtros. Solo definitivas salvo `incluir_preliminar`. */
export const ReporteRangoEntrada = z
  .strictObject({
    desde: FechaLocal,
    hasta: FechaLocal,
    formato: FormatoReporte,
    incluir_preliminar: z.boolean().default(false),
    moto_id: Uuid.nullable().optional(),
    empleado_id: Uuid.nullable().optional(),
    tipo_beneficiario: TipoBeneficiario.nullable().optional(),
  })
  .refine((r) => r.desde <= r.hasta, {
    path: ['hasta'],
    message: 'La fecha final no puede ser anterior a la inicial',
  })
  .refine(
    (r) =>
      r.desde > r.hasta ||
      (Date.parse(r.hasta) - Date.parse(r.desde)) / 86_400_000 + 1 <= MAX_DIAS_REPORTE,
    { path: ['hasta'], message: `El rango es de máximo ${MAX_DIAS_REPORTE} días` },
  );
export type ReporteRangoEntrada = z.infer<typeof ReporteRangoEntrada>;

/** Reporte que se prepara en segundo plano (más de 30 s). */
export const TrabajoReporte = z.object({
  id: Uuid,
  tipo: TipoReporte,
  estado: z.enum(['en_cola', 'en_proceso', 'listo', 'fallido']),
  creado_en: Instante,
  terminado_en: Instante.nullable(),
  nombre: z.string().nullable(),
  /** Enlace firmado de 15 minutos, cuando está listo. */
  url: z.string().nullable(),
  error: z.string().nullable(),
});
export type TrabajoReporte = z.infer<typeof TrabajoReporte>;

/** Bytes de un archivo generado (.xlsx o .pdf). */
export const ArchivoReporte = z.custom<Uint8Array>(
  (v) => v instanceof Uint8Array && v.length > 4,
  'Se esperaba un archivo',
);

/** `POST /reportes/{tipo}`: el archivo (200) o el trabajo que lo prepara (202). */
export const ReporteRangoRespuesta = z.union([ArchivoReporte, TrabajoReporte]);

/** Fila del historial de exportaciones del usuario (O-15). */
export const ExportacionPropia = z.object({
  id: z.string(),
  en: Instante,
  reporte: z.string(),
  formato: FormatoReporte,
  desde: FechaLocal.nullable(),
  hasta: FechaLocal.nullable(),
  filas: z.number().int().nullable(),
});
export type ExportacionPropia = z.infer<typeof ExportacionPropia>;

/** `GET /reportes/exportaciones`: las últimas del usuario y sus reportes en segundo plano. */
export const HistorialExportaciones = z.object({
  exportaciones: z.array(ExportacionPropia),
  trabajos: z.array(TrabajoReporte),
});
export type HistorialExportaciones = z.infer<typeof HistorialExportaciones>;

/** `POST /jornadas/{id}/reportes/duenos/{dueno_id}/enlace`: PDF compartible por 7 días (RF-048). */
export const EnlaceDueno = z.object({
  url: z.string(),
  vence_en: Instante,
  /** `https://wa.me/57{telefono}?text=…` con el enlace; sin teléfono, WhatsApp pide el contacto. */
  whatsapp: z.string(),
  con_telefono: z.boolean(),
});
export type EnlaceDueno = z.infer<typeof EnlaceDueno>;
