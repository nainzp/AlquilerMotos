// T132 · Cierre del día (contracts/api-rest.md §4 y §8, RF-038, RF-042 a RF-045, RN-17): lista de
// verificación, cadena de firmas con huella del resumen, aprobación, devolución y reapertura.
import { z } from 'zod';
import { EstadoJornada, EtapaFirma, FechaLocal, Instante, Monto, Uuid } from './comunes.js';
import { JornadaRespuesta, PersonaBreve, UsoMoto } from './jornadas.js';

import { JornadaBreve, ResumenFinalLiquidacion } from './liquidacion.js';

const Huella = z.string().regex(/^[0-9a-f]{64}$/, 'Huella SHA-256 en hexadecimal');

/** Un caso concreto de un punto (un servicio, una novedad), con el enlace que lo abre. */
export const CasoVerificacion = z.object({ texto: z.string(), enlace: z.string() });
export type CasoVerificacion = z.infer<typeof CasoVerificacion>;

/** Un punto de la lista de RF-042, con enlace a la pantalla donde se resuelve, en la fecha de la jornada. */
export const PuntoVerificacion = z.object({
  codigo: z.string(),
  mensaje: z.string(),
  cantidad: z.number().int(),
  enlace: z.string().nullable(),
  /** Nombres de motos, motoristas o medios afectados. */
  detalle: z.array(z.string()),
  /** Cada caso por separado, cuando se puede abrir directamente. */
  casos: z.array(CasoVerificacion),
});
export type PuntoVerificacion = z.infer<typeof PuntoVerificacion>;

/** Estado de sincronización de un dispositivo que operó la jornada (RF-063). */
export const DispositivoCierre = z.object({
  id: Uuid,
  nombre: z.string(),
  usuario: z.string().nullable(),
  pendientes: z.number().int(),
  ultimo_latido: Instante.nullable(),
  /** RF-042: el jefe de playa confirmó que se cierra aunque queden pendientes en este dispositivo. */
  confirmacion: z
    .object({
      por: z.string(),
      en: Instante,
      pendientes: z.number().int(),
      motivo: z.string(),
    })
    .nullable(),
});
export type DispositivoCierre = z.infer<typeof DispositivoCierre>;

export const FirmaCierre = z.object({
  etapa: EtapaFirma,
  firmante: PersonaBreve,
  firmado_en: Instante,
  hash_resumen: Huella,
  comentario: z.string().nullable(),
  /** El administrador firmó más de una etapa por no haber otro usuario activo del rol (RF-043). */
  excepcion: z.boolean(),
});
export type FirmaCierre = z.infer<typeof FirmaCierre>;

/** Acciones que el usuario de la sesión puede hacer ahora. */
export const AccionesCierre = z.object({
  iniciar: z.boolean(),
  firmar: EtapaFirma.exclude(['aprobacion']).nullable(),
  aprobar: z.boolean(),
  devolver: z.boolean(),
  devolver_a_operacion: z.boolean(),
  /** RF-042: confirmar los dispositivos con pendientes (jefe de playa). */
  confirmar_dispositivos: z.boolean(),
});
export type AccionesCierre = z.infer<typeof AccionesCierre>;

/** `GET /jornadas/{id}/cierre/verificacion` (O-10). */
export const VerificacionCierre = z.object({
  jornada: JornadaBreve.extend({ version: z.number().int() }),
  /** Versión de la liquidación que se está cerrando (N = la vigente + 1); cerrada, la aprobada. */
  version_en_curso: z.number().int(),
  bloqueantes: z.array(PuntoVerificacion),
  advertencias: z.array(PuntoVerificacion),
  dispositivos: z.array(DispositivoCierre),
  /** Uso de cada moto y horómetro del día. */
  uso_motos: z.array(UsoMoto),
  resumen_final: ResumenFinalLiquidacion,
  /** Huella del resumen que se firma (D-5): la firma debe enviar esta misma. */
  hash_resumen: Huella,
  firmas: z.array(FirmaCierre),
  siguiente_etapa: EtapaFirma.nullable(),
  acciones: AccionesCierre,
  /** Con la jornada cerrada, si el PDF del cierre ya está listo. */
  pdf_listo: z.boolean(),
});
export type VerificacionCierre = z.infer<typeof VerificacionCierre>;

/** `POST /jornadas/{id}/cierre/iniciar`. */
export const IniciarCierreEntrada = z.strictObject({ version: z.number().int().positive() });
export type IniciarCierreEntrada = z.infer<typeof IniciarCierreEntrada>;

/** Contraseña, o PIN en el dispositivo de playa del jefe (RF-043). */
export const CredencialFirma = z.union([
  z.strictObject({ contrasena: z.string().min(1, 'Digite su contraseña').max(200) }),
  z.strictObject({ pin: z.string().regex(/^\d{6}$/, 'El PIN tiene 6 dígitos') }),
]);
export type CredencialFirma = z.infer<typeof CredencialFirma>;

const Comentario = z.string().trim().max(500, 'Hasta 500 caracteres').nullable().optional();

/** `POST /jornadas/{id}/cierre/firmas`: revisión del jefe o conciliación de la secretaria. */
export const FirmaCierreEntrada = z.strictObject({
  etapa: z.enum(['revision_jefe', 'conciliacion']),
  credencial: CredencialFirma,
  comentario: Comentario,
  hash_resumen: Huella,
});
export type FirmaCierreEntrada = z.infer<typeof FirmaCierreEntrada>;

/** `POST /jornadas/{id}/cierre/aprobar` (ADM). */
export const AprobacionEntrada = z.strictObject({
  contrasena: z.string().min(1, 'Digite su contraseña').max(200),
  comentario: Comentario,
  hash_resumen: Huella,
});
export type AprobacionEntrada = z.infer<typeof AprobacionEntrada>;

export const AprobacionRespuesta = z.object({
  jornada: JornadaBreve,
  version: z.number().int().positive(),
  /** Rutas de descarga de los PDF, que se preparan después del cierre. */
  pdf: z.object({
    cierre: z.string(),
    duenos: z.array(z.object({ dueno: PersonaBreve, ruta: z.string() })),
  }),
});
export type AprobacionRespuesta = z.infer<typeof AprobacionRespuesta>;

/** `POST /jornadas/{id}/cierre/devolver` (RN-17). */
export const DevolucionEntrada = z.strictObject({
  destino: z.enum(['en_cierre', 'abierta']),
  motivo: z
    .string()
    .trim()
    .min(10, 'El motivo tiene de 10 a 300 caracteres')
    .max(300, 'El motivo tiene de 10 a 300 caracteres'),
});
export type DevolucionEntrada = z.infer<typeof DevolucionEntrada>;

/** `POST /jornadas/{id}/reabrir` (RF-038). */
export const ReaperturaEntrada = z.strictObject({
  motivo: z
    .string()
    .trim()
    .min(30, 'El motivo tiene al menos 30 caracteres')
    .max(1000, 'Hasta 1.000 caracteres'),
  contrasena: z.string().min(1, 'Digite su contraseña').max(200),
});
export type ReaperturaEntrada = z.infer<typeof ReaperturaEntrada>;

/** Estado de la jornada después de iniciar, firmar, devolver o reabrir. */
export const EstadoCierreRespuesta = z.object({
  id: Uuid,
  fecha: FechaLocal,
  estado: EstadoJornada,
  version: z.number().int(),
  version_liquidacion: z.number().int(),
});
export type EstadoCierreRespuesta = z.infer<typeof EstadoCierreRespuesta>;

/** Fila de O-19 Jornadas: la jornada con sus cifras del día. */
export const JornadaHistorial = JornadaRespuesta.extend({
  servicios: z.number().int(),
  /** Total vendido en la jornada, o `null` para roles sin acceso a cifras globales (M14). */
  vendido: Monto.nullable(),
  /** Diferencia total del arqueo, o `null` sin arqueo o sin acceso a caja (M14). */
  diferencia_caja: Monto.nullable(),
  cerrada_por: z.string().nullable(),
});
export type JornadaHistorial = z.infer<typeof JornadaHistorial>;

/** Respuesta binaria de los PDF (`application/pdf`): el cuerpo son los bytes del archivo. */
export const ArchivoPdf = z.custom<Uint8Array>(
  (v) => v instanceof Uint8Array && v.length > 4,
  'Se esperaba un archivo PDF',
);

/** `?version=` de los reportes PDF: por omisión, la versión vigente de la liquidación. */
export const ConsultaReportePdf = z.strictObject({
  version: z.coerce.number().int().positive().optional(),
});
export type ConsultaReportePdf = z.infer<typeof ConsultaReportePdf>;

/**
 * `POST /jornadas/{id}/cierre/dispositivos/{dispositivo_id}/confirmar` (RF-042): cerrar aunque el
 * dispositivo tenga operaciones sin sincronizar. `pendientes` es el número que vio quien confirma.
 */
export const ConfirmacionDispositivo = z.strictObject({
  pendientes: z.number().int().min(1),
  motivo: z
    .string()
    .trim()
    .min(15, 'El motivo debe tener al menos 15 caracteres')
    .max(500, 'El motivo admite hasta 500 caracteres'),
});
export type ConfirmacionDispositivo = z.infer<typeof ConfirmacionDispositivo>;
