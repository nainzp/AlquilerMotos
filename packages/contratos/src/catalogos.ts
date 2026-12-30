// T066 · Catálogos de flota, dueños, personal y catálogos simples (contracts/api-rest.md §3, RF-001 a
// RF-005, RF-056). Mismas reglas que las restricciones del esquema (SRS 6.3).
import { z } from 'zod';
import { Cargo, ConsultaPaginada, EstadoMotoJornada, Pct, Uuid } from './comunes.js';

const texto = (min: number, max: number) => z.string().trim().min(min).max(max);
const opcional = <T extends z.ZodType>(esquema: T) => esquema.nullable().optional();

/** Nombre completo de 3 a 120 caracteres. */
export const NombreCompleto = texto(3, 120);
export const TipoDocumentoDueno = z.enum(['CC', 'CE', 'NIT', 'PP']);
export const TipoDocumentoEmpleado = z.enum(['CC', 'CE', 'PP', 'PPT']);
export const NumeroDocumento = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z-]{4,20}$/, 'Documento de 4 a 20 caracteres: letras, números o guion');
/** Celular colombiano de 10 dígitos que empieza por 3, o fijo de 7 a 10 dígitos. */
export const Telefono = z
  .string()
  .trim()
  .regex(/^(3\d{9}|\d{7,10})$/, 'Teléfono de 10 dígitos que empieza por 3, o fijo de 7 a 10');
export const Correo = z.email('Correo con formato válido').max(120);
export const TipoCuenta = z.enum(['ahorros', 'corriente', 'billetera']);
export const NumeroCuenta = z
  .string()
  .trim()
  .regex(/^[0-9-]{4,30}$/, 'Número de cuenta de 4 a 30 dígitos');

/** Si se informa el banco, el número de cuenta es obligatorio (ck_dueno_cuenta). */
function exigirCuenta(d: { banco?: string | null; numero_cuenta?: string | null }): boolean {
  return !d.banco || !!d.numero_cuenta;
}
const MENSAJE_CUENTA = {
  message: 'Si informa el banco, el número de cuenta es obligatorio',
  path: ['numero_cuenta'],
};

/** Filtros de los listados de catálogos: búsqueda, estado y paginación; `formato=xlsx` exporta. */
export const ConsultaCatalogo = ConsultaPaginada.extend({
  busqueda: z.string().trim().max(60).optional(),
  estado: z.enum(['activos', 'inactivos', 'todos']).default('todos'),
  formato: z.enum(['json', 'xlsx']).default('json'),
});
export type ConsultaCatalogo = z.infer<typeof ConsultaCatalogo>;

// Dueños (RF-001) -----------------------------------------------------------------------------

const CamposDueno = {
  nombre_completo: NombreCompleto,
  tipo_documento: TipoDocumentoDueno,
  numero_documento: NumeroDocumento,
  telefono: opcional(Telefono),
  email: opcional(Correo),
  banco: opcional(texto(2, 60)),
  tipo_cuenta: opcional(TipoCuenta),
  numero_cuenta: opcional(NumeroCuenta),
};

export const DuenoEntrada = z.strictObject(CamposDueno).refine(exigirCuenta, MENSAJE_CUENTA);
export type DuenoEntrada = z.infer<typeof DuenoEntrada>;

export const DuenoCambios = z
  .strictObject({ ...CamposDueno, activo: z.boolean() })
  .partial()
  .refine(exigirCuenta, MENSAJE_CUENTA);
export type DuenoCambios = z.infer<typeof DuenoCambios>;

export const DuenoRespuesta = z.object({
  id: Uuid,
  nombre_completo: z.string(),
  tipo_documento: TipoDocumentoDueno,
  numero_documento: z.string(),
  telefono: z.string().nullable(),
  email: z.string().nullable(),
  banco: z.string().nullable(),
  tipo_cuenta: TipoCuenta.nullable(),
  /** Enmascarado (`••••1234`) salvo para ADM y SEC. */
  numero_cuenta: z.string().nullable(),
  usuario_id: Uuid.nullable(),
  usuario: z.string().nullable(),
  motos: z.array(z.object({ id: Uuid, nombre: z.string(), activo: z.boolean() })),
  activo: z.boolean(),
});
export type DuenoRespuesta = z.infer<typeof DuenoRespuesta>;

// Motos (RF-002, RF-003) ----------------------------------------------------------------------

/** Nombre canónico: mayúsculas, sin espacios al borde y con espacios simples («MISS NATALY II»). */
export function nombreCanonico(nombre: string): string {
  return nombre.trim().replace(/\s+/g, ' ').toUpperCase();
}

const anioMaximo = () => new Date().getFullYear() + 1;

const CamposMoto = {
  nombre: texto(2, 60).transform(nombreCanonico),
  codigo: z
    .string()
    .trim()
    .transform((c) => c.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{2,10}$/, 'Código de 2 a 10 letras o números')),
  dueno_id: Uuid,
  matricula: opcional(texto(2, 20)),
  marca: opcional(texto(1, 40)),
  modelo: opcional(texto(1, 40)),
  anio: opcional(
    z
      .number()
      .int()
      .min(1990, 'Año entre 1990 y el año siguiente al actual')
      .refine((a) => a <= anioMaximo(), 'Año entre 1990 y el año siguiente al actual'),
  ),
  capacidad_tanque_gal: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, 'Capacidad en galones con hasta dos decimales')
    .refine((v) => Number(v) > 0, 'La capacidad del tanque debe ser mayor que 0'),
  horometro: z
    .string()
    .regex(/^\d{1,8}(\.\d)?$/, 'Horómetro mayor o igual a 0, con un decimal')
    .optional(),
  /** Porcentaje de la empresa propio de la moto; vacío = usa el global. */
  porcentaje_empresa: opcional(Pct),
  notas: opcional(texto(1, 500)),
};

export const MotoEntrada = z.strictObject(CamposMoto);
export type MotoEntrada = z.infer<typeof MotoEntrada>;

export const MotoCambios = z.strictObject({ ...CamposMoto, activo: z.boolean() }).partial();
export type MotoCambios = z.infer<typeof MotoCambios>;

export const MotoRespuesta = z.object({
  id: Uuid,
  nombre: z.string(),
  codigo: z.string(),
  dueno_id: Uuid,
  dueno: z.string(),
  matricula: z.string().nullable(),
  marca: z.string().nullable(),
  modelo: z.string().nullable(),
  anio: z.number().int().nullable(),
  capacidad_tanque_gal: z.string(),
  horometro: z.string(),
  porcentaje_empresa: z.string().nullable(),
  notas: z.string().nullable(),
  activo: z.boolean(),
  /** Estado en la jornada en curso, si la hay (disponible, en el agua, mantenimiento…). */
  estado_jornada: EstadoMotoJornada.nullable(),
});
export type MotoRespuesta = z.infer<typeof MotoRespuesta>;

export const ConsultaMotos = ConsultaCatalogo.extend({ dueno_id: Uuid.optional() });
export type ConsultaMotos = z.infer<typeof ConsultaMotos>;

// Personal (RF-004) ---------------------------------------------------------------------------

const CamposEmpleado = {
  nombre_completo: NombreCompleto,
  tipo_documento: TipoDocumentoEmpleado,
  numero_documento: NumeroDocumento,
  telefono: opcional(Telefono),
  cargo: Cargo,
  banco: opcional(texto(2, 60)),
  tipo_cuenta: opcional(TipoCuenta),
  numero_cuenta: opcional(NumeroCuenta),
  /** Usuario de acceso vinculado; su rol debe coincidir con el cargo. */
  usuario_id: opcional(Uuid),
};

export const EmpleadoEntrada = z.strictObject(CamposEmpleado).refine(exigirCuenta, MENSAJE_CUENTA);
export type EmpleadoEntrada = z.infer<typeof EmpleadoEntrada>;

export const EmpleadoCambios = z
  .strictObject({ ...CamposEmpleado, activo: z.boolean() })
  .partial()
  .refine(exigirCuenta, MENSAJE_CUENTA);
export type EmpleadoCambios = z.infer<typeof EmpleadoCambios>;

export const EmpleadoRespuesta = z.object({
  id: Uuid,
  nombre_completo: z.string(),
  tipo_documento: TipoDocumentoEmpleado,
  numero_documento: z.string(),
  telefono: z.string().nullable(),
  cargo: Cargo,
  banco: z.string().nullable(),
  tipo_cuenta: TipoCuenta.nullable(),
  /** Enmascarado (`••••1234`) salvo para ADM y SEC. */
  numero_cuenta: z.string().nullable(),
  usuario_id: Uuid.nullable(),
  usuario: z.string().nullable(),
  activo: z.boolean(),
});
export type EmpleadoRespuesta = z.infer<typeof EmpleadoRespuesta>;

export const ConsultaEmpleados = ConsultaCatalogo.extend({ cargo: Cargo.optional() });
export type ConsultaEmpleados = z.infer<typeof ConsultaEmpleados>;

// Catálogos simples (RF-056): no se borran, solo se inactivan -------------------------------

const Codigo = z
  .string()
  .trim()
  .regex(/^[a-z0-9_]{2,20}$/, 'Código de 2 a 20 minúsculas, números o guion bajo');

export const ConsultaCatalogoSimple = z.object({
  estado: z.enum(['activos', 'inactivos', 'todos']).default('todos'),
});
export type ConsultaCatalogoSimple = z.infer<typeof ConsultaCatalogoSimple>;

// Los campos con valor por defecto lo aplican solo al crear: un PATCH sin el campo no lo cambia.
const CamposMedioPago = {
  codigo: Codigo,
  nombre: texto(2, 40),
  es_efectivo: z.boolean(),
  requiere_referencia: z.boolean(),
  requiere_soporte_cierre: z.boolean(),
  /** Porcentaje que se cobra de más al pagar con este medio (8 % en el datáfono). */
  recargo_pct: Pct,
  orden: z.number().int().min(0).max(100),
};
export const MedioPagoEntrada = z.strictObject({
  ...CamposMedioPago,
  es_efectivo: CamposMedioPago.es_efectivo.default(false),
  requiere_referencia: CamposMedioPago.requiere_referencia.default(true),
  requiere_soporte_cierre: CamposMedioPago.requiere_soporte_cierre.default(false),
  recargo_pct: CamposMedioPago.recargo_pct.default('0'),
  orden: CamposMedioPago.orden.default(0),
});
export type MedioPagoEntrada = z.infer<typeof MedioPagoEntrada>;
export const MedioPagoCambios = z
  .strictObject({ ...CamposMedioPago, activo: z.boolean() })
  .omit({ codigo: true })
  .partial();
export type MedioPagoCambios = z.infer<typeof MedioPagoCambios>;
export const MedioPagoRespuesta = z.object({
  id: z.number().int(),
  codigo: z.string(),
  nombre: z.string(),
  es_efectivo: z.boolean(),
  requiere_referencia: z.boolean(),
  requiere_soporte_cierre: z.boolean(),
  recargo_pct: Pct,
  orden: z.number().int(),
  activo: z.boolean(),
});
export type MedioPagoRespuesta = z.infer<typeof MedioPagoRespuesta>;

export const ColumnaLiquidacion = z.enum(['otros_playa', 'almuerzo']);
const CamposTipoGasto = {
  codigo: Codigo,
  nombre: texto(2, 60),
  /** Columna de la liquidación en la que entra; vacío = no entra en la liquidación. */
  columna_liquidacion: ColumnaLiquidacion.nullable(),
};
export const TipoGastoEntrada = z.strictObject({
  ...CamposTipoGasto,
  columna_liquidacion: CamposTipoGasto.columna_liquidacion.default(null),
});
export type TipoGastoEntrada = z.infer<typeof TipoGastoEntrada>;
export const TipoGastoCambios = z
  .strictObject({ ...CamposTipoGasto, activo: z.boolean() })
  .omit({ codigo: true })
  .partial();
export type TipoGastoCambios = z.infer<typeof TipoGastoCambios>;
export const TipoGastoRespuesta = z.object({
  id: z.number().int(),
  codigo: z.string(),
  nombre: z.string(),
  columna_liquidacion: ColumnaLiquidacion.nullable(),
  activo: z.boolean(),
});
export type TipoGastoRespuesta = z.infer<typeof TipoGastoRespuesta>;

const CamposTipoNovedad = {
  codigo: Codigo,
  nombre: texto(2, 60),
  requiere_foto: z.boolean(),
  permite_ajuste_valor: z.boolean(),
};
export const TipoNovedadEntrada = z.strictObject({
  ...CamposTipoNovedad,
  requiere_foto: CamposTipoNovedad.requiere_foto.default(false),
  permite_ajuste_valor: CamposTipoNovedad.permite_ajuste_valor.default(false),
});
export type TipoNovedadEntrada = z.infer<typeof TipoNovedadEntrada>;
export const TipoNovedadCambios = z
  .strictObject({ ...CamposTipoNovedad, activo: z.boolean() })
  .omit({ codigo: true })
  .partial();
export type TipoNovedadCambios = z.infer<typeof TipoNovedadCambios>;
export const TipoNovedadRespuesta = z.object({
  id: z.number().int(),
  codigo: z.string(),
  nombre: z.string(),
  requiere_foto: z.boolean(),
  permite_ajuste_valor: z.boolean(),
  activo: z.boolean(),
});
export type TipoNovedadRespuesta = z.infer<typeof TipoNovedadRespuesta>;

/** Por qué se cambia la moto de un alquiler que ya salió (RF-072). */
const CamposMotivoCambioMoto = {
  codigo: Codigo,
  nombre: texto(2, 60),
  /** Propone dejar en mantenimiento la moto que vuelve; quien registra el cambio lo puede quitar. */
  a_mantenimiento: z.boolean(),
};
export const MotivoCambioMotoEntrada = z.strictObject({
  ...CamposMotivoCambioMoto,
  a_mantenimiento: CamposMotivoCambioMoto.a_mantenimiento.default(false),
});
export type MotivoCambioMotoEntrada = z.infer<typeof MotivoCambioMotoEntrada>;
export const MotivoCambioMotoCambios = z
  .strictObject({ ...CamposMotivoCambioMoto, activo: z.boolean() })
  .omit({ codigo: true })
  .partial();
export type MotivoCambioMotoCambios = z.infer<typeof MotivoCambioMotoCambios>;
export const MotivoCambioMotoRespuesta = z.object({
  id: z.number().int(),
  codigo: z.string(),
  nombre: z.string(),
  a_mantenimiento: z.boolean(),
  activo: z.boolean(),
});
export type MotivoCambioMotoRespuesta = z.infer<typeof MotivoCambioMotoRespuesta>;
/** Lo que necesita el formulario de playa. */
export const MotivoCambioMotoBreve = MotivoCambioMotoRespuesta.pick({
  id: true,
  nombre: true,
  a_mantenimiento: true,
});
export type MotivoCambioMotoBreve = z.infer<typeof MotivoCambioMotoBreve>;

/** Identificador numérico de los catálogos simples (en la ruta). */
export const IdCatalogo = z.coerce.number().int().positive();
