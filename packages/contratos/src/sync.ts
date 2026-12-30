// T147 · Sincronización sin conexión (contracts/sincronizacion.md, RF-062, RF-063, RNF-23): operaciones
// de la cola del dispositivo, lote de hasta 50, resultado por operación y latido de los dispositivos.
import { z } from 'zod';
import { DetalleError, Instante, ResultadoSync, Uuid } from './comunes.js';
import { SobreEvento } from './eventos.js';
import { OrigenDeclarado } from './servicios.js';

/** Lo único que se puede hacer sin conexión (contracts/sincronizacion.md §1). */
export const TipoOperacion = z.enum([
  'servicio.crear',
  'servicio.modificar',
  'servicio.ampliar',
  'pago.crear',
  'servicio.salida',
  'servicio.llegada',
  'servicio.cambiar_moto',
  'tanqueo.crear',
  'gasto.crear',
  'novedad.crear',
  'motorista.ahorro',
]);
export type TipoOperacion = z.infer<typeof TipoOperacion>;

export const MAXIMO_LOTE = 50;
/** RNF-23: desfase del reloj a partir del cual las horas van a revisión del jefe de playa. */
export const DESFASE_MAXIMO_MS = 120_000;
/** RNF-21: capacidad mínima de la cola del dispositivo. */
export const CAPACIDAD_COLA = { operaciones: 500, bytesFotos: 200 * 1024 * 1024 } as const;

export const OperacionSync = z.strictObject({
  /** UUID v7: clave de idempotencia. En las creaciones es también el `id` del registro. */
  id: Uuid,
  /** Texto libre a propósito: un tipo no permitido responde `rechazada` sin tumbar el lote. */
  tipo: z.string().min(1).max(40),
  /** Registro cuyo orden se conserva: el servicio en ventas, cobros, salidas y llegadas. */
  entidad_id: Uuid,
  carga: z.record(z.string(), z.unknown()),
  /** Hora del dispositivo ya corregida con el último desfase conocido (R-15). */
  creada_en_disp: Instante,
  /** Desfase aplicado; `null` si el dispositivo nunca midió el suyo. */
  desfase_ms: z.number().int().nullable(),
  hora_origen: OrigenDeclarado,
  usuario_id: Uuid,
  archivos: z.array(Uuid).max(5).default([]),
  /**
   * Hora del servidor del último estado de la jornada que vio el dispositivo. Permite distinguir una
   * segunda venta hecha a sabiendas (en espera de la misma moto) de una doble venta sin señal.
   */
  estado_visto_en: Instante.nullable().optional(),
});
export type OperacionSync = z.output<typeof OperacionSync>;

export const LoteSync = z.strictObject({
  dispositivo_id: Uuid,
  operaciones: z
    .array(OperacionSync)
    .min(1, 'El lote no trae operaciones')
    .max(MAXIMO_LOTE, `El lote admite hasta ${MAXIMO_LOTE} operaciones`),
});
export type LoteSync = z.output<typeof LoteSync>;

/** «anular» descarta la operación (y lo que depende de ella) en el dispositivo. */
export const OpcionResolucion = z.enum(['cambiar_moto', 'reintentar', 'anular']);
export type OpcionResolucion = z.infer<typeof OpcionResolucion>;

export const ResultadoOperacion = z.object({
  id: Uuid,
  resultado: ResultadoSync,
  /** Estado resultante del registro (servicio, resultado del pago, tanqueo…). */
  entidad: z.record(z.string(), z.unknown()).optional(),
  codigo: z.string().optional(),
  mensaje: z.string().optional(),
  opciones: z.array(OpcionResolucion).optional(),
  detalles: z.array(DetalleError).optional(),
});
export type ResultadoOperacion = z.infer<typeof ResultadoOperacion>;

export const RespuestaSync = z.object({
  servidor_en: Instante,
  resultados: z.array(ResultadoOperacion),
});
export type RespuestaSync = z.infer<typeof RespuestaSync>;

/** El archivo de la operación aún no está confirmado: el cliente lo sube y reintenta. */
export const ARCHIVO_PENDIENTE = 'ARCHIVO_PENDIENTE';
/** Una operación anterior del mismo registro falló en el lote: esta no se procesó y sigue en espera. */
export const OPERACION_PREVIA_FALLIDA = 'OPERACION_PREVIA_FALLIDA';

// Dispositivos (RF-063) -----------------------------------------------------------------------

/** `POST /dispositivos/latido`, cada 30 s en línea. */
export const LatidoEntrada = z.strictObject({
  dispositivo_id: Uuid,
  pendientes: z.number().int().min(0).max(100_000),
  version_app: z.string().trim().min(1).max(20),
});
export type LatidoEntrada = z.infer<typeof LatidoEntrada>;

export const DispositivoRespuesta = z.object({
  id: Uuid,
  nombre: z.string(),
  /** Último usuario activo en el dispositivo. */
  usuario: z.string().nullable(),
  pendientes: z.number().int(),
  version_app: z.string().nullable(),
  ultimo_latido: Instante.nullable(),
});
export type DispositivoRespuesta = z.infer<typeof DispositivoRespuesta>;

export const ListadoDispositivos = z.object({ datos: z.array(DispositivoRespuesta) });
export type ListadoDispositivos = z.infer<typeof ListadoDispositivos>;

/** Evento `dispositivo.estado` (contracts/eventos-tiempo-real.md §3). */
export const EventoDispositivoEstado = SobreEvento.extend({
  dispositivo_id: Uuid,
  nombre: z.string(),
  pendientes: z.number().int(),
  ultimo_latido: Instante,
});
export type EventoDispositivoEstado = z.infer<typeof EventoDispositivoEstado>;
