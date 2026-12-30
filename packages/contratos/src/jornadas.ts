// T088 · Jornada: apertura, estado completo y reasignaciones (contracts/api-rest.md §4, RF-006, RF-007,
// RF-003). Los montos viajan como texto decimal; las horas, en ISO 8601 con zona.
import { z } from 'zod';
import {
  ConsultaPaginada,
  EstadoJornada,
  EstadoMotoJornada,
  FechaLocal,
  Instante,
  Pct,
  Uuid,
} from './comunes.js';
import { SobreEvento } from './eventos.js';
import { SnapshotEstadoJornada } from './snapshot.js';
import { AlertaCronometro, ServicioRespuesta } from './servicios.js';
import { PlantillaContrato } from './contrato.js';
import { TipoGastoBreve } from './gastos.js';
import { TipoNovedadBreve } from './novedades.js';
import { MotivoCambioMotoBreve } from './catalogos.js';

/** Motivo de una acción excepcional (apertura forzada, anulación, corrección): 15 a 500 caracteres. */
export const Motivo = z
  .string()
  .trim()
  .min(15, 'El motivo debe tener al menos 15 caracteres')
  .max(500, 'El motivo admite hasta 500 caracteres');

export const PersonaBreve = z.object({ id: Uuid, nombre: z.string() });
export type PersonaBreve = z.infer<typeof PersonaBreve>;

/** Lectura del horómetro en horas, con décimas o centésimas: «811.9». */
export const LecturaHorometro = z
  .string()
  .trim()
  .regex(/^\d{1,6}([.,]\d{1,2})?$/, 'Horas con hasta dos decimales, por ejemplo 811.9')
  .transform((v) => v.replace(',', '.'));

export const MotoApertura = z
  .strictObject({
    moto_id: Uuid,
    gasolina_inicial_pct: z.number().int().min(0).max(100),
    /** Los exige `horometro.obligatorio`: la lectura siempre va con su foto. */
    horometro: LecturaHorometro.optional(),
    horometro_foto_id: Uuid.optional(),
  })
  .refine((m) => !m.horometro === !m.horometro_foto_id, {
    message: 'La lectura del horómetro va con su foto',
    path: ['horometro_foto_id'],
  });

/** Motoristas que trabajan ese día: rotan entre las motos y se reparten la bolsa de comisiones (RN-11). */
const MotoristasDelDia = z
  .array(Uuid)
  .min(1, 'Seleccione al menos un motorista')
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, 'Un motorista aparece dos veces');

/** RF-006: al menos una moto y un motorista, y la planillera de la jornada. */
export const JornadaApertura = z
  .strictObject({
    motos: z.array(MotoApertura).min(1, 'Seleccione al menos una moto').max(100),
    motoristas: MotoristasDelDia,
    planillero_id: Uuid,
    /** Solo ADM, si la jornada anterior no está cerrada. */
    forzar_motivo: Motivo.optional(),
  })
  .refine((a) => new Set(a.motos.map((m) => m.moto_id)).size === a.motos.length, {
    message: 'Una moto aparece dos veces',
    path: ['motos'],
  });
export type JornadaApertura = z.infer<typeof JornadaApertura>;

export const JornadaRespuesta = z.object({
  id: Uuid,
  fecha: FechaLocal,
  estado: EstadoJornada,
  version: z.number().int(),
  version_liquidacion: z.number().int(),
  planillero: PersonaBreve.nullable(),
  abierta_por: z.string(),
  abierta_en: Instante,
  cerrada_en: Instante.nullable(),
  apertura_forzada_motivo: z.string().nullable(),
});
export type JornadaRespuesta = z.infer<typeof JornadaRespuesta>;

/** Horómetro de una moto en la jornada: horas al abrir y al cerrar. */
export const HorometroMoto = z.object({
  inicial: z.string().nullable(),
  inicial_foto_id: Uuid.nullable(),
  final: z.string().nullable(),
  final_foto_id: Uuid.nullable(),
  /** (final − inicial) × 60; `null` mientras falte una lectura. */
  minutos: z.number().int().nullable(),
});
export type HorometroMoto = z.infer<typeof HorometroMoto>;

/** Uso de una moto en el día: lo marcado, lo cobrado y lo que dice el horómetro. */
export const UsoMoto = z.object({
  moto: z.object({ id: Uuid, nombre: z.string() }),
  servicios: z.number().int(),
  /** Entre salidas y llegadas. */
  minutos_uso: z.number().int(),
  /** Contratados más exceso cobrado. */
  minutos_cobrados: z.number().int(),
  horometro_inicial: z.string().nullable(),
  horometro_inicial_foto_id: Uuid.nullable(),
  horometro_final: z.string().nullable(),
  horometro_final_foto_id: Uuid.nullable(),
  minutos_horometro: z.number().int().nullable(),
});
export type UsoMoto = z.infer<typeof UsoMoto>;

/** Una moto dentro de la jornada (tarjeta de M-02). */
export const MotoJornada = z.object({
  moto_id: Uuid,
  nombre: z.string(),
  codigo: z.string(),
  estado: EstadoMotoJornada,
  gasolina_inicial_pct: z.number().int(),
  /** Quien atiende el servicio que la ocupa; `null` si está libre o aún no se define. */
  motorista: PersonaBreve.nullable(),
  observacion: z.string().nullable(),
  /** Servicio que la ocupa: en el agua o, si no, el más antiguo con esa moto que no ha salido. */
  servicio_actual_id: Uuid.nullable(),
  /** Falta en las copias guardadas en el celular antes del 27-dic-2026. */
  horometro: HorometroMoto.nullable().default(null),
});
export type MotoJornada = z.infer<typeof MotoJornada>;

export const MedioPagoBreve = z.object({
  id: z.number().int(),
  nombre: z.string(),
  es_efectivo: z.boolean(),
  requiere_referencia: z.boolean(),
  /** Falta en las copias guardadas en el celular antes de que existiera el recargo. */
  recargo_pct: Pct.default('0'),
});
export type MedioPagoBreve = z.infer<typeof MedioPagoBreve>;

/** `GET /jornadas/actual/estado`: todo lo que un dispositivo necesita para (re)construir su vista. */
export const EstadoJornadaActual = z.object({
  jornada: JornadaRespuesta,
  motos: z.array(MotoJornada),
  /** Motoristas del día. Falta en las copias guardadas en el celular antes de que existiera la lista. */
  motoristas: z.array(PersonaBreve).default([]),
  servicios: z.array(ServicioRespuesta),
  snapshot: SnapshotEstadoJornada,
  alertas: z.array(AlertaCronometro),
  medios_pago: z.array(MedioPagoBreve),
  /** Catálogos activos para registrar gastos y novedades en playa (M-08, M-09). */
  tipos_gasto: z.array(TipoGastoBreve),
  tipos_novedad: z.array(TipoNovedadBreve),
  /** Falta en las copias guardadas en el celular antes del 30-dic-2026. */
  motivos_cambio_moto: z.array(MotivoCambioMotoBreve).default([]),
  /** Texto vigente del contrato, para mostrarlo y firmarlo también sin señal (solo a quien vende). */
  contrato_plantilla: PlantillaContrato.nullable().default(null),
  hora_servidor: Instante,
  version: z.number().int(),
});
export type EstadoJornadaActual = z.infer<typeof EstadoJornadaActual>;

/** RF-003 y RF-007: estado operativo u observación de una moto en la jornada. */
export const CambioMotoJornada = z
  .strictObject({
    estado: z.enum(['disponible', 'mantenimiento', 'fuera_servicio']).optional(),
    observacion: z.string().trim().min(3).max(300).nullable().optional(),
  })
  .refine((c) => Object.keys(c).length > 0, { message: 'No hay cambios', path: ['estado'] })
  .refine((c) => !c.estado || c.estado === 'disponible' || !!c.observacion, {
    message: 'La observación es obligatoria en mantenimiento o fuera de servicio',
    path: ['observacion'],
  });
export type CambioMotoJornada = z.infer<typeof CambioMotoJornada>;

/** `PUT /jornadas/{id}/motos/{moto_id}/horometro`: la lectura final, o corregir la inicial. */
export const LecturaMotoEntrada = z.strictObject({
  momento: z.enum(['inicial', 'final']),
  lectura: LecturaHorometro,
  foto_id: Uuid,
});
export type LecturaMotoEntrada = z.output<typeof LecturaMotoEntrada>;

/** `GET /jornadas/horometros`: última lectura de cada moto, para sugerirla al abrir. */
export const UltimosHorometros = z.object({
  /** ¿La apertura de hoy los exige? */
  obligatorio: z.boolean(),
  motos: z.array(z.object({ moto_id: Uuid, lectura: z.string(), fecha: FechaLocal })),
});
export type UltimosHorometros = z.infer<typeof UltimosHorometros>;

export const CambioPlanillera = z.strictObject({ planillero_id: Uuid });
export type CambioPlanillera = z.infer<typeof CambioPlanillera>;

/** RF-007: la lista completa de motoristas del día, con la versión de la jornada que se estaba viendo. */
export const CambioMotoristas = z.strictObject({
  version: z.number().int().min(1),
  motoristas: MotoristasDelDia,
});
export type CambioMotoristas = z.infer<typeof CambioMotoristas>;

/** Lista de motoristas después de guardarla. */
export const MotoristasJornada = z.object({
  version: z.number().int(),
  motoristas: z.array(PersonaBreve),
});
export type MotoristasJornada = z.infer<typeof MotoristasJornada>;

export const ConsultaJornadas = ConsultaPaginada.extend({
  desde: FechaLocal.optional(),
  hasta: FechaLocal.optional(),
  estado: EstadoJornada.optional(),
});
export type ConsultaJornadas = z.infer<typeof ConsultaJornadas>;

// Eventos (contracts/eventos-tiempo-real.md §3) ---------------------------------------------

export const EventoJornadaEstado = SobreEvento.extend({
  id: Uuid,
  estado: EstadoJornada,
  version: z.number().int(),
  version_liquidacion: z.number().int(),
});
export type EventoJornadaEstado = z.infer<typeof EventoJornadaEstado>;

export const EventoMotoEstado = SobreEvento.extend({
  moto_id: Uuid,
  estado: EstadoMotoJornada,
  gasolina_inicial_pct: z.number().int(),
  ultimo_tanqueo_gal: z.string().nullable(),
  motorista: PersonaBreve.nullable(),
  observacion: z.string().nullable(),
  servicio_actual_id: Uuid.nullable(),
  horometro: HorometroMoto.nullable().default(null),
});
export type EventoMotoEstado = z.infer<typeof EventoMotoEstado>;
