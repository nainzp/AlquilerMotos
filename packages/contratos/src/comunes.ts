// T026 · Esquemas comunes de la API (contracts/api-rest.md §1, SRS 9.7).
// Montos, galones, precios y porcentajes viajan como texto decimal (R-05); horas en ISO 8601 con zona.
import { z } from 'zod';

/** Monto en texto decimal con hasta 12 dígitos enteros y 2 decimales (NUMERIC(14,2)); puede ser negativo. */
export const Monto = z
  .string()
  .regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'Monto con hasta 12 dígitos y dos decimales');
/** Galones con hasta 5 dígitos enteros y 2 decimales, no negativos. */
export const Galones = z.string().regex(/^\d{1,5}(\.\d{1,2})?$/, 'Galones con hasta dos decimales');
/** Porcentaje entre 0 y 100 con hasta dos decimales. */
export const Pct = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, 'Porcentaje con hasta dos decimales')
  .refine((v) => {
    const [entero = '', decimales = ''] = v.split('.');
    return entero.length < 3 || (entero === '100' && /^0*$/.test(decimales));
  }, 'El porcentaje debe estar entre 0 y 100');
export const Uuid = z.uuid();
/** Fecha local aaaa-mm-dd (la jornada se identifica por su fecha en America/Bogota). */
export const FechaLocal = z.iso.date();
/** Instante ISO 8601 con zona horaria explícita. */
export const Instante = z.iso.datetime({ offset: true });

export const DetalleError = z.object({ campo: z.string(), mensaje: z.string() });
/** Forma de todo error de la API: `{ codigo, mensaje, detalles }`, nunca trazas. */
export const ErrorApi = z.object({
  codigo: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  mensaje: z.string(),
  detalles: z.array(DetalleError).optional(),
});
export type ErrorApi = z.infer<typeof ErrorApi>;

export const TAMANOS_PAGINA = [10, 25, 50] as const;
/** Parámetros de paginación de los listados: `?pagina=1&tamano=25`. */
export const ConsultaPaginada = z.object({
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
  tamano: z.coerce
    .number()
    .int()
    .refine(
      (t) => (TAMANOS_PAGINA as readonly number[]).includes(t),
      'Tamaño de página: 10, 25 o 50',
    )
    .default(25),
});

/** Respuesta paginada: `{ datos, total, pagina, tamano }`. */
export function Paginado<T extends z.ZodType>(esquema: T) {
  return z.object({
    datos: z.array(esquema),
    total: z.number().int().min(0),
    pagina: z.number().int().min(1),
    tamano: z.number().int(),
  });
}
export type Paginado<T> = { datos: T[]; total: number; pagina: number; tamano: number };

// Enumerados del SRS 6.3 (y origen_hora, D-9). Mismos valores que los tipos de PostgreSQL.
export const Rol = z.enum([
  'administrador',
  'secretaria',
  'jefe_playa',
  'planillero',
  'motorista',
  'vendedor',
  'dueno',
]);
export type Rol = z.infer<typeof Rol>;
export const Cargo = z.enum(['jefe_playa', 'planillero', 'motorista', 'vendedor']);
export const EstadoJornada = z.enum(['abierta', 'en_cierre', 'revisada', 'conciliada', 'cerrada']);
export const EstadoMotoJornada = z.enum([
  'disponible',
  'en_agua',
  'tanqueando',
  'mantenimiento',
  'fuera_servicio',
]);
export const EstadoServicio = z.enum([
  'vendido',
  'pagado',
  'en_agua',
  'finalizado',
  'liquidado',
  'anulado',
]);
export const ConceptoPago = z.enum(['plan', 'exceso', 'ajuste', 'dron']);
export const EstadoNovedad = z.enum(['reportada', 'aprobada', 'rechazada']);
export const EtapaFirma = z.enum(['revision_jefe', 'conciliacion', 'aprobacion']);
export const TipoBeneficiario = z.enum([
  'empresa',
  'diferencia_gasolina',
  'costos_operacion',
  'dueno',
  'motorista',
  'planillero',
  'operador_dron',
  'fondo_mantenimiento',
  /** Ahorro voluntario que la empresa retiene a nombre del motorista (P-L). */
  'ahorro_motorista',
]);
export type TipoBeneficiario = z.infer<typeof TipoBeneficiario>;
export const EstadoTransferencia = z.enum(['pendiente', 'transferido', 'retenido', 'no_aplica']);
export type EstadoTransferencia = z.infer<typeof EstadoTransferencia>;
export const TipoArchivo = z.enum([
  'foto_novedad',
  'recibo_tanqueo',
  'comprobante_pago',
  'soporte_gasto',
  'soporte_caja',
  'soporte_transferencia',
  'foto_horometro',
  'pdf_cierre',
  'pdf_dueno',
]);
export const ResultadoSync = z.enum(['aplicada', 'duplicada', 'conflicto', 'rechazada']);
export const OrigenHora = z.enum(['servidor', 'dispositivo', 'revision']);
