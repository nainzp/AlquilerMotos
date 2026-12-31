// T088 · Servicios: venta, consulta, cambios antes de la salida, salida, llegada, corrección de horas y
// anulación (contracts/api-rest.md §5, RF-010 a RF-022).
import { z } from 'zod';
import {
  ConsultaPaginada,
  EstadoServicio,
  FechaLocal,
  Instante,
  Monto,
  OrigenHora,
  Uuid,
} from './comunes.js';
import { Telefono } from './catalogos.js';
import { ContratoEntrada } from './contrato.js';
import { SobreEvento } from './eventos.js';
import { PagoRespuesta } from './pagos.js';

const Motivo = z
  .string()
  .trim()
  .min(15, 'El motivo debe tener al menos 15 caracteres')
  .max(500, 'El motivo admite hasta 500 caracteres');

const Breve = z.object({ id: Uuid, nombre: z.string() });

/** RF-010: el identificador lo genera el dispositivo; repetir el envío no duplica el servicio. */
export const ServicioEntrada = z.strictObject({
  id: Uuid,
  /** La moto se elige al marcar la salida; sin ella, el alquiler espera en la fila. */
  moto_id: Uuid.optional(),
  plan_tarifa_id: z.number().int().positive(),
  minutos_adicionales: z.number().int().min(0).max(480).default(0),
  /** Espera turno: se puede dejar sin pagar y, mientras no pague, retirar de la fila sin autorización. */
  es_reserva: z.boolean().default(false),
  motorista_id: Uuid.optional(),
  /** Si quien vende tiene rol de vendedor, es él; los demás roles pueden elegirlo. */
  vendedor_id: Uuid.nullable().optional(),
  cliente_nombre: z.string().trim().min(2).max(120).nullable().optional(),
  cliente_telefono: Telefono.nullable().optional(),
  personas: z.number().int().min(1).max(3).default(1),
  /** Contrato que firma el cliente al alquilar; lo exige `contrato.obligatorio`. */
  contrato: ContratoEntrada.optional(),
});
export type ServicioEntrada = z.input<typeof ServicioEntrada>;
export type ServicioEntradaValida = z.output<typeof ServicioEntrada>;

/** Cambio de moto con el servicio en el agua (RF-072), en el orden en que se hicieron. */
export const CambioMoto = z.object({
  id: Uuid,
  anterior: Breve,
  nueva: Breve,
  motivo: z.string(),
  nota: z.string().nullable(),
  en: Instante,
});
export type CambioMoto = z.infer<typeof CambioMoto>;

export const DronServicio = z.object({ registro_id: Uuid, valor: Monto, pagado: Monto });
export type DronServicio = z.infer<typeof DronServicio>;

export const ServicioRespuesta = z.object({
  id: Uuid,
  jornada_id: Uuid,
  version: z.number().int(),
  estado: EstadoServicio,
  /** `null` mientras espera en la fila: se asigna al marcar la salida. */
  moto: Breve.nullable(),
  plan: z.object({ id: z.number().int(), nombre: z.string(), minutos: z.number().int() }),
  minutos_adicionales: z.number().int(),
  minutos_contratados: z.number().int(),
  valor_plan: Monto,
  valor_minuto: Monto,
  valor_adicional: Monto,
  valor_exceso: Monto,
  valor_ajuste: Monto,
  /** Valor del alquiler de la moto, sin el dron. */
  valor_total: Monto,
  /** Lo cobrado y lo que falta, con el dron incluido. */
  pagado: Monto,
  saldo: Monto,
  /** Dron contratado con el alquiler (se cobra junto); `null` si no lleva. */
  dron: DronServicio.nullable().default(null),
  es_reserva: z.boolean().default(false),
  /** Va un menor de edad y qué motorista lo acompañó. */
  con_menor: z.boolean().default(false),
  motorista_menor: Breve.nullable().default(null),
  /** `null` mientras no se defina quién atiende. */
  motorista: Breve.nullable(),
  vendedor: Breve.nullable(),
  cliente_nombre: z.string().nullable(),
  cliente_telefono: z.string().nullable(),
  personas: z.number().int(),
  salida_en: Instante.nullable(),
  llegada_en: Instante.nullable(),
  salida_origen: OrigenHora.nullable(),
  llegada_origen: OrigenHora.nullable(),
  minutos_reales: z.number().int().nullable(),
  /** Solo los que se cobran. */
  minutos_exceso: z.number().int(),
  /** Exceso que se decidió no cobrar (RF-073) y por qué. */
  exceso_exonerado: z.boolean().default(false),
  minutos_exonerados: z.number().int().default(0),
  exoneracion_motivo: z.string().nullable().default(null),
  /** Motos que tuvo antes de la actual; vacío si no hubo cambios. */
  cambios_moto: z.array(CambioMoto).default([]),
  con_novedad: z.boolean(),
  anulado_motivo: z.string().nullable(),
  /** Número del contrato firmado; `null` si la venta no tiene. */
  contrato_numero: z.number().int().nullable().default(null),
  creado_en: Instante,
});
export type ServicioRespuesta = z.infer<typeof ServicioRespuesta>;

export const HitoServicio = z.object({
  tipo: z.enum([
    'venta',
    'pago',
    'devolucion',
    'pago_anulado',
    'salida',
    'cambio_moto',
    'llegada',
    'anulacion',
  ]),
  en: Instante,
  detalle: z.string().nullable(),
});

export const CambioAuditado = z.object({
  accion: z.enum(['I', 'U', 'D']),
  en: Instante,
  usuario: z.string().nullable(),
  motivo: z.string().nullable(),
  campos: z.array(z.string()),
});

/** O-05: detalle con línea de tiempo, pagos, novedades y auditoría del registro. */
export const ServicioDetalle = ServicioRespuesta.extend({
  linea_tiempo: z.array(HitoServicio),
  pagos: z.array(PagoRespuesta),
  novedades: z.array(
    z.object({
      id: Uuid,
      tipo: z.string(),
      estado: z.string(),
      descripcion: z.string(),
      valor_ajuste: Monto,
    }),
  ),
  auditoria: z.array(CambioAuditado),
});
export type ServicioDetalle = z.infer<typeof ServicioDetalle>;

/** RF-016: solo en «vendido» o «pagado». */
export const ServicioCambios = z
  .strictObject({
    version: z.number().int(),
    moto_id: Uuid.optional(),
    plan_tarifa_id: z.number().int().positive().optional(),
    minutos_adicionales: z.number().int().min(0).max(480).optional(),
    motorista_id: Uuid.optional(),
  })
  .refine((c) => Object.keys(c).length > 1, { message: 'No hay cambios', path: ['version'] });
export type ServicioCambios = z.infer<typeof ServicioCambios>;

/**
 * El cliente sigue usando la moto o repite antes de devolverla: se suman minutos contratados. El tiempo total
 * del contrato queda en firme al registrar la llegada.
 */
export const AmpliacionServicio = z.strictObject({
  version: z.number().int(),
  /** Total de minutos adicionales al plan después de ampliar (no los que se suman): reintentar no los duplica. */
  minutos_adicionales: z.number().int().min(1).max(480, 'Máximo 480 minutos adicionales al plan'),
});
export type AmpliacionServicio = z.infer<typeof AmpliacionServicio>;

/** Origen que declara el dispositivo; «revision» lo asigna el servidor (D-9). */
export const OrigenDeclarado = z.enum(['servidor', 'dispositivo']);

export const MarcaSalida = z
  .strictObject({
    version: z.number().int(),
    salida_en: Instante.optional(),
    hora_origen: OrigenDeclarado.default('servidor'),
    motivo: Motivo.optional(),
    /** Moto con la que sale; obligatoria si el servicio está en la fila sin moto. */
    moto_id: Uuid.optional(),
    /** Motorista que acompaña al menor de edad. */
    motorista_menor_id: Uuid.nullable().optional(),
    /** Quien atiende la salida; `null` lo deja por definir y, si falta, queda el que tuviera el servicio. */
    motorista_id: Uuid.nullable().optional(),
  })
  .refine((m) => m.hora_origen === 'servidor' || !!m.salida_en, {
    message: 'La hora del dispositivo es obligatoria',
    path: ['salida_en'],
  });
export type MarcaSalida = z.input<typeof MarcaSalida>;

export const MarcaLlegada = z
  .strictObject({
    version: z.number().int(),
    llegada_en: Instante.optional(),
    hora_origen: OrigenDeclarado.default('servidor'),
    confirmar_larga: z.boolean().default(false),
  })
  .refine((m) => m.hora_origen === 'servidor' || !!m.llegada_en, {
    message: 'La hora del dispositivo es obligatoria',
    path: ['llegada_en'],
  });
export type MarcaLlegada = z.input<typeof MarcaLlegada>;

/** Quién atendió un alquiler o acompañó al menor, para definirlo o corregirlo; `null`, por definir. */
export const CambioMotoristaServicio = z
  .strictObject({
    version: z.number().int(),
    motorista_id: Uuid.nullable().optional(),
    motorista_menor_id: Uuid.nullable().optional(),
  })
  .refine((c) => c.motorista_id !== undefined || c.motorista_menor_id !== undefined, {
    message: 'Indique el motorista',
    path: ['motorista_id'],
  });
export type CambioMotoristaServicio = z.infer<typeof CambioMotoristaServicio>;

export const CorreccionHoras = z
  .strictObject({
    version: z.number().int(),
    salida_en: Instante.optional(),
    llegada_en: Instante.optional(),
    motivo: Motivo,
  })
  .refine((c) => !!c.salida_en || !!c.llegada_en, {
    message: 'Indique la hora de salida o la de llegada',
    path: ['salida_en'],
  });
export type CorreccionHoras = z.infer<typeof CorreccionHoras>;

/** RF-072: entre la salida y la llegada. El identificador lo genera el dispositivo; repetir no duplica. */
export const CambioMotoServicio = z
  .strictObject({
    id: Uuid,
    version: z.number().int(),
    /** Moto disponible con la que sigue el cliente. */
    moto_id: Uuid,
    motivo_id: z.number().int().positive(),
    nota: z.string().trim().max(300, 'La nota admite hasta 300 caracteres').nullable().optional(),
    /** ¿La moto que vuelve queda en mantenimiento? Si falta, lo que diga el motivo. */
    a_mantenimiento: z.boolean().optional(),
    cambiado_en: Instante.optional(),
    hora_origen: OrigenDeclarado.default('servidor'),
  })
  .refine((m) => m.hora_origen === 'servidor' || !!m.cambiado_en, {
    message: 'La hora del dispositivo es obligatoria',
    path: ['cambiado_en'],
  });
export type CambioMotoServicio = z.input<typeof CambioMotoServicio>;

/** RF-073: no cobrar el exceso al regresar, o volver a cobrarlo. Siempre con el porqué. */
export const DecisionExceso = z.strictObject({
  version: z.number().int(),
  cobrar: z.boolean(),
  motivo: Motivo,
});
export type DecisionExceso = z.infer<typeof DecisionExceso>;

/** RF-075: la moto de un alquiler que ya terminó quedó mal marcada. */
export const CorreccionMoto = z.strictObject({
  version: z.number().int(),
  moto_id: Uuid,
  motivo: Motivo,
});
export type CorreccionMoto = z.infer<typeof CorreccionMoto>;

/** Usuario y contraseña de un administrador activo, digitados en el mismo dispositivo (RF-014). */
export const AutorizacionAdministrador = z.strictObject({
  usuario: z.string().trim().min(1).max(60),
  contrasena: z.string().min(1).max(200),
});
export type AutorizacionAdministrador = z.infer<typeof AutorizacionAdministrador>;

export const AnulacionServicio = z.strictObject({
  version: z.number().int(),
  motivo: Motivo,
  autorizacion: AutorizacionAdministrador.optional(),
});
export type AnulacionServicio = z.infer<typeof AnulacionServicio>;

/** Retirar de la fila una reserva sin pagos: lo hace quien vende, sin autorización, y queda en la auditoría. */
export const RetiroReserva = z.strictObject({ version: z.number().int(), motivo: Motivo });
export type RetiroReserva = z.infer<typeof RetiroReserva>;

const Booleano = z.enum(['true', 'false']).transform((v) => v === 'true');

/** RF-015: jornada o rango (≤ 31 días en pantalla, ≤ 366 al exportar) y filtros. */
export const ConsultaServicios = ConsultaPaginada.extend({
  jornada_id: Uuid.optional(),
  desde: FechaLocal.optional(),
  hasta: FechaLocal.optional(),
  moto_id: Uuid.optional(),
  estado: EstadoServicio.optional(),
  motorista_id: Uuid.optional(),
  vendedor_id: Uuid.optional(),
  medio_pago_id: z.coerce.number().int().positive().optional(),
  con_novedad: Booleano.optional(),
  con_saldo: Booleano.optional(),
  formato: z.enum(['json', 'xlsx']).default('json'),
});
export type ConsultaServicios = z.infer<typeof ConsultaServicios>;

export const KpisServicios = z.object({
  servicios: z.number().int(),
  en_agua: z.number().int(),
  valor_total: Monto,
  /** Dron contratado con esos alquileres. */
  dron: Monto,
  pagado: Monto,
  saldo: Monto,
});

export const ListadoServicios = z.object({
  datos: z.array(ServicioRespuesta),
  total: z.number().int().min(0),
  pagina: z.number().int().min(1),
  tamano: z.number().int(),
  kpis: KpisServicios,
});
export type ListadoServicios = z.infer<typeof ListadoServicios>;

// Eventos -------------------------------------------------------------------------------------

export const EventoServicio = SobreEvento.extend(ServicioRespuesta.shape);
export type EventoServicio = z.infer<typeof EventoServicio>;

/** RF-019: «por_vencer» cuando faltan `alerta.minutos_previos`; «vencido» al cumplirse. */
export const AlertaCronometro = z.object({
  servicio_id: Uuid,
  moto_id: Uuid,
  tipo: z.enum(['por_vencer', 'vencido']),
  minutos_restantes: z.number().int(),
  minutos_exceso: z.number().int(),
});
export type AlertaCronometro = z.infer<typeof AlertaCronometro>;

export const EventoCronometroAlerta = SobreEvento.extend(AlertaCronometro.shape);
export type EventoCronometroAlerta = z.infer<typeof EventoCronometroAlerta>;
