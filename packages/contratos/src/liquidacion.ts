// T120 · Liquidación (contracts/api-rest.md §7, RF-032 a RF-037, RF-064, RF-065): respuesta de la
// liquidación preliminar o definitiva, «Mi día», ahorro, firma del motorista, transferencias,
// retención, fondo de mantenimiento y el evento `liquidacion.preliminar`.
import { z } from 'zod';
import {
  EstadoTransferencia,
  FechaLocal,
  Galones,
  Instante,
  Monto,
  Pct,
  TipoBeneficiario,
  Uuid,
} from './comunes.js';
import { SobreEvento } from './eventos.js';
import { Referencia, ReferenciaUsuario } from './registros.js';

export const TipoLiquidacion = z.enum(['preliminar', 'definitiva']);
export type TipoLiquidacion = z.infer<typeof TipoLiquidacion>;

/** `?version=N`: una versión definitiva. Sin ella, la vigente (preliminar si la jornada no cerró). */
export const ConsultaLiquidacion = z.object({
  version: z.coerce.number().int().min(1).max(999).optional(),
});
export type ConsultaLiquidacion = z.infer<typeof ConsultaLiquidacion>;

export const JornadaBreve = z.object({
  id: Uuid,
  fecha: FechaLocal,
  estado: z.enum(['abierta', 'en_cierre', 'revisada', 'conciliada', 'cerrada']),
});
export type JornadaBreve = z.infer<typeof JornadaBreve>;

/** Parte de un motorista en una moto (RN-11): ventas, comisión, mantenimiento y pago neto. */
export const ParteMotoristaMoto = z.object({
  moto: Referencia,
  ventas: Monto,
  comision: Monto,
  mantenimiento: Monto,
  neto: Monto,
});
export type ParteMotoristaMoto = z.infer<typeof ParteMotoristaMoto>;

/** Fila de la liquidación por moto: las columnas de la planilla (SRS 7.4, O-11). */
export const LiquidacionMoto = z.object({
  moto: Referencia,
  dueno: Referencia,
  servicios: z.number().int(),
  minutos_facturados: z.number().int(),
  valor_venta: Monto,
  pct_empresa: Pct,
  ingreso_empresa: Monto,
  neto: Monto,
  galones: Galones,
  gasolina: Monto,
  otros_playa: Monto,
  planillera: Monto,
  almuerzo: Monto,
  base_calculo: Monto,
  motorista: Monto,
  mantenimiento: Monto,
  motorista_neto: Monto,
  ingreso_dueno: Monto,
  dueno_retenido: z.boolean(),
  por_motorista: z.array(
    z.object({
      motorista: Referencia,
      ventas: Monto,
      comision: Monto,
      mantenimiento: Monto,
      neto: Monto,
    }),
  ),
});
export type LiquidacionMoto = z.infer<typeof LiquidacionMoto>;

export const EstadoFirma = z.object({
  estado: z.enum(['pendiente', 'firmada']),
  firmado_en: Instante.nullable(),
});
export type EstadoFirma = z.infer<typeof EstadoFirma>;

/** Fila de la tabla de motoristas (F-1: Funcionario, Comisión, Ahorro, Firma; RN-24, P-L). */
export const LiquidacionMotorista = z.object({
  motorista: Referencia,
  por_moto: z.array(ParteMotoristaMoto),
  comision: Monto,
  mantenimiento: Monto,
  neto: Monto,
  /** Ahorro registrado en la jornada (pesos enteros). */
  ahorro: Monto,
  /** P-N: una corrección dejó el ahorro por encima del pago neto; bloquea el cierre (RF-042). */
  ahorro_excede_neto: z.boolean(),
  /** Pago neto − ahorro retenido. */
  transferencia: Monto,
  /** Ahorro retenido acumulado en liquidaciones definitivas (v_ahorro_motorista). */
  saldo_ahorro: Monto,
  firma: EstadoFirma,
});
export type LiquidacionMotorista = z.infer<typeof LiquidacionMotorista>;

/** RN-11: comisiones del día y entre cuántos se dividen; `null` si la jornada paga por servicio. */
export const BolsaComisiones = z.object({ total: Monto, motoristas: z.number().int() });
export type BolsaComisiones = z.infer<typeof BolsaComisiones>;

export const OrigenPrecioReal = z.enum(['real', 'sugerido', 'precio_fijo']);
export type OrigenPrecioReal = z.infer<typeof OrigenPrecioReal>;

/** Pestaña Fondos: bolsa común del mantenimiento (P-K) y diferencia de gasolina (RN-12). */
export const FondosLiquidacion = z.object({
  mantenimiento: z.object({
    aporte_dia: Monto,
    /** Saldo de la bolsa común en liquidaciones definitivas vigentes. */
    saldo: Monto,
    por_moto: z.array(z.object({ moto: Referencia, aporte_dia: Monto, acumulado: Monto })),
  }),
  gasolina: z.object({
    precio_fijo: Monto,
    precio_real: Monto,
    /** De dónde sale el precio real del cálculo: fijado por la oficina, sugerido o, sin compras, el fijo. */
    precio_origen: OrigenPrecioReal,
    diferencia_dia: Monto,
    /** Diferencia acumulada de las liquidaciones definitivas vigentes (v_diferencia_gasolina). */
    acumulada: Monto,
  }),
});
export type FondosLiquidacion = z.infer<typeof FondosLiquidacion>;

export const CuentaBancaria = z.object({
  banco: z.string().nullable(),
  tipo_cuenta: z.string().nullable(),
  /** Enmascarada (`••••1234`) salvo para ADM y SEC. */
  numero_cuenta: z.string().nullable(),
});
export type CuentaBancaria = z.infer<typeof CuentaBancaria>;

/** Línea por beneficiario (RN-23). En la preliminar no tiene `id`: no admite transferencias. */
export const LineaBeneficiario = z.object({
  id: Uuid.nullable(),
  tipo: TipoBeneficiario,
  beneficiario: z.object({ id: Uuid.nullable(), nombre: z.string() }),
  moto: Referencia.nullable(),
  valor: Monto,
  delta_version_anterior: Monto,
  cuenta: CuentaBancaria.nullable(),
  estado_transferencia: EstadoTransferencia,
  referencia: z.string().nullable(),
  transferido_en: Instante.nullable(),
  transferido_por: ReferenciaUsuario.nullable(),
  comprobante_id: Uuid.nullable(),
  motivo_retencion: z.string().nullable(),
});
export type LineaBeneficiario = z.infer<typeof LineaBeneficiario>;

/** Resumen final de la planilla (F-1) con los rubros de la empresa, motoristas y fondos. */
export const ResumenFinalLiquidacion = z.object({
  total_vendido: Monto,
  producido_dron: Monto,
  ingreso_duenos: Monto,
  ingreso_empresa_motos: Monto,
  ingreso_empresa_dron: Monto,
  diferencia_gasolina: Monto,
  comision_motoristas: Monto,
  fondo_mantenimiento: Monto,
  pago_neto_motoristas: Monto,
  ahorro_empleados: Monto,
  transferencia_motoristas: Monto,
  pago_planillera: Monto,
  costos_operacion: Monto,
  novedades_con_ajuste: Monto,
  /** Recargo por medio de pago (datáfono); falta en las versiones guardadas antes del 22-dic-2026. */
  recargo_medios: Monto.optional(),
  /** RN-15: con el arqueo completo; nulos mientras no lo haya. */
  descuadre_caja: Monto.nullable(),
  total_recaudado: Monto.nullable(),
  control_caja: z.boolean().nullable(),
});
export type ResumenFinalLiquidacion = z.infer<typeof ResumenFinalLiquidacion>;

/**
 * RN-28: cómo quedó repartido un costo del día entre las motos. `ajustado`: a mano; `vencido`: ese ajuste ya no
 * suma el total, rige la propuesta y hay que revisarlo antes de cerrar.
 */
export const RepartoCosto = z.object({
  total: Monto,
  estado: z.enum(['propuesto', 'ajustado', 'vencido']),
  por_moto: z.array(
    z.object({
      moto: Referencia,
      /** Trabajó ese día: solo estas motos asumen el costo. */
      activa: z.boolean(),
      valor: Monto,
      propuesto: Monto,
    }),
  ),
});
export type RepartoCosto = z.infer<typeof RepartoCosto>;

export const AdvertenciaLiquidacion = z.object({ codigo: z.string(), mensaje: z.string() });
export type AdvertenciaLiquidacion = z.infer<typeof AdvertenciaLiquidacion>;

/**
 * `GET /jornadas/{id}/liquidacion`. Con alcance propio (MOT, PLA, DUE) llegan solo sus filas y líneas,
 * sin fondos ni resumen final.
 */
export const LiquidacionJornada = z.object({
  jornada: JornadaBreve,
  tipo: TipoLiquidacion,
  /** 0 en la preliminar; N en la definitiva vN. */
  version: z.number().int().min(0),
  /** Versiones definitivas guardadas de la jornada. */
  versiones: z.array(z.number().int().min(1)),
  vigente: z.boolean(),
  calculado_en: Instante,
  hash_calculo: z.string(),
  por_moto: z.array(LiquidacionMoto),
  motoristas: z.array(LiquidacionMotorista),
  bolsa: BolsaComisiones.nullable().default(null),
  /** Almuerzos calculados por motorista; `null` si se anotan como gasto de cada moto. */
  almuerzos: z
    .object({ valor_motorista: Monto, motoristas: z.number().int(), total: Monto })
    .nullable()
    .default(null),
  /** Reparto ajustable de la preliminar; `null` en la definitiva, con alcance propio o sin nada que repartir. */
  repartos: z
    .object({ planillera: RepartoCosto.nullable(), almuerzo: RepartoCosto.nullable() })
    .nullable()
    .default(null),
  fondos: FondosLiquidacion.nullable(),
  beneficiarios: z.array(LineaBeneficiario),
  resumen_final: ResumenFinalLiquidacion.nullable(),
  /** Tanqueos por aprobar: aún no entran en los galones de la liquidación. */
  tanqueos_pendientes: z.number().int(),
  advertencias: z.array(AdvertenciaLiquidacion),
});
export type LiquidacionJornada = z.infer<typeof LiquidacionJornada>;

// Mi día (M-11) --------------------------------------------------------------------------------

export const ServicioMiDia = z.object({
  id: Uuid,
  /** `null` mientras espera en la fila. */
  moto: Referencia.nullable(),
  minutos: z.number().int(),
  valor_total: Monto,
  estado: z.string(),
  salida_en: Instante.nullable(),
});
export type ServicioMiDia = z.infer<typeof ServicioMiDia>;

export const TransferenciaMiDia = z.object({
  estado: EstadoTransferencia,
  valor: Monto,
  referencia: z.string().nullable(),
  transferido_en: Instante.nullable(),
});
export type TransferenciaMiDia = z.infer<typeof TransferenciaMiDia>;

export const MiDiaMotorista = z.object({
  empleado_id: Uuid,
  servicios: z.array(ServicioMiDia),
  por_moto: z.array(ParteMotoristaMoto),
  /** Los tres con valor por defecto: faltan en las copias guardadas en el celular antes del 22-dic-2026. */
  bolsa: BolsaComisiones.nullable().default(null),
  /** Está en la lista de motoristas del día. */
  en_turno: z.boolean().default(true),
  /** Con la bolsa común se firma cuando empieza el cierre: antes, cada venta cambia la parte de todos. */
  firmable: z.boolean().default(true),
  comision: Monto,
  mantenimiento: Monto,
  neto: Monto,
  ahorro: Monto,
  ahorro_excede_neto: z.boolean(),
  transferencia: Monto,
  saldo_ahorro: Monto,
  firma: EstadoFirma,
  /** Huella SHA-256 de la comisión y el ahorro de hoy: se envía al firmar (RF-065). */
  huella: z.string().regex(/^[0-9a-f]{64}$/),
  /** Se puede registrar el ahorro y firmar mientras la jornada no esté cerrada. */
  editable: z.boolean(),
  pago: TransferenciaMiDia.nullable(),
});
export type MiDiaMotorista = z.infer<typeof MiDiaMotorista>;

export const MiDiaPlanillero = z.object({
  /** Cuánto del pago asume cada moto. */
  por_moto: z.array(z.object({ moto: Referencia, minutos: z.number().int(), pago: Monto })),
  /** Minutos cobrados de todas las motos: con ellos se calcula el pago del día (RN-07). */
  minutos: z.number().int(),
  total: Monto,
  pago: TransferenciaMiDia.nullable(),
});
export type MiDiaPlanillero = z.infer<typeof MiDiaPlanillero>;

export const MiDiaVendedor = z.object({
  ventas: z.array(ServicioMiDia),
  total: Monto,
});
export type MiDiaVendedor = z.infer<typeof MiDiaVendedor>;

/** `GET /yo/mi-dia`: la sección del rol de quien consulta; las demás llegan en `null`. */
export const MiDia = z.object({
  jornada: JornadaBreve.nullable(),
  tipo: TipoLiquidacion.nullable(),
  version: z.number().int().min(0),
  motorista: MiDiaMotorista.nullable(),
  planillero: MiDiaPlanillero.nullable(),
  vendedor: MiDiaVendedor.nullable(),
  advertencias: z.array(AdvertenciaLiquidacion),
});
export type MiDia = z.infer<typeof MiDia>;

// Escrituras -------------------------------------------------------------------------------------

/** RF-064: ahorro voluntario del día en pesos enteros ≥ 0. */
export const AhorroEntrada = z.strictObject({
  valor: z
    .string()
    .trim()
    .regex(/^\d{1,9}$/, 'El ahorro va en pesos enteros, sin decimales'),
});
export type AhorroEntrada = z.infer<typeof AhorroEntrada>;

const PartesPorMoto = z
  .array(
    z.strictObject({
      moto_id: Uuid,
      valor: z
        .string()
        .trim()
        .regex(/^\d{1,9}$/, 'El valor va en pesos enteros, sin decimales'),
    }),
  )
  .max(100)
  .refine((v) => new Set(v.map((x) => x.moto_id)).size === v.length, 'Hay una moto repetida');

/** RF-076: lo que asume cada moto. `null` vuelve a la propuesta; lo que no se envía no cambia. */
export const RepartoCostosEntrada = z
  .strictObject({
    planillera: PartesPorMoto.nullable().optional(),
    almuerzo: PartesPorMoto.nullable().optional(),
  })
  .refine((r) => r.planillera !== undefined || r.almuerzo !== undefined, {
    message: 'Indique el reparto de la planillera o el de los almuerzos',
    path: ['planillera'],
  });
export type RepartoCostosEntrada = z.infer<typeof RepartoCostosEntrada>;

/** RF-065: firma del motorista con su PIN y la huella de lo que vio. */
export const FirmaMotoristaEntrada = z.strictObject({
  pin: z.string().regex(/^\d{6}$/, 'El PIN tiene 6 dígitos'),
  hash: z.string().regex(/^[0-9a-f]{64}$/, 'Huella SHA-256 en hexadecimal'),
});
export type FirmaMotoristaEntrada = z.infer<typeof FirmaMotoristaEntrada>;

/** Fila de `jornada_motorista` después de registrar el ahorro o la firma. */
export const MotoristaJornada = z.object({
  jornada_id: Uuid,
  empleado_id: Uuid,
  ahorro: Monto,
  firma: EstadoFirma,
});
export type MotoristaJornada = z.infer<typeof MotoristaJornada>;

/** RF-037: transferencia de una línea definitiva. */
export const TransferenciaEntrada = z.strictObject({
  referencia: z
    .string()
    .trim()
    .min(4, 'La referencia tiene de 4 a 60 caracteres')
    .max(60, 'La referencia tiene de 4 a 60 caracteres'),
  transferido_en: Instante,
  comprobante_id: Uuid.nullable().optional(),
});
export type TransferenciaEntrada = z.infer<typeof TransferenciaEntrada>;

/** RF-037, RN-22: retención de una línea con motivo. */
export const RetencionEntrada = z.strictObject({
  motivo: z
    .string()
    .trim()
    .min(10, 'El motivo debe tener al menos 10 caracteres')
    .max(300, 'El motivo admite hasta 300 caracteres'),
});
export type RetencionEntrada = z.infer<typeof RetencionEntrada>;

/** `GET /fondos-mantenimiento`: bolsa común de la flota y aporte de cada moto (RF-035, P-K). */
export const FondoMantenimiento = z.object({
  saldo: Monto,
  ultimo_aporte: FechaLocal.nullable(),
  por_moto: z.array(z.object({ moto: Referencia, aportado: Monto, ultimo_aporte: FechaLocal })),
});
export type FondoMantenimiento = z.infer<typeof FondoMantenimiento>;

/** Evento `liquidacion.preliminar` (D-6): sin `por_moto` ni totales para los roles de playa. */
export const EventoLiquidacionPreliminar = SobreEvento.extend({
  version: z.literal(0),
  por_moto: z.array(
    z.object({ moto_id: Uuid, valor_venta: Monto, ingreso_dueno: Monto, motorista: Monto }),
  ),
  totales: z
    .object({
      valor_venta: Monto,
      ingreso_empresa: Monto,
      ingreso_duenos: Monto,
      motoristas: Monto,
    })
    .nullable(),
});
export type EventoLiquidacionPreliminar = z.infer<typeof EventoLiquidacionPreliminar>;
