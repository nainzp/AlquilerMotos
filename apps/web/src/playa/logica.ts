// T096 a T101 · Lógica pura de la operación de playa (probada en apps/web/test/playa.test.ts): estado
// del cronómetro, avisos sonoros, acción de cada tarjeta, filtros de M-02 y líneas del cobro de M-05.
import type {
  EstadoJornadaActual,
  MedioPagoBreve,
  MotoJornada,
  ServicioRespuesta,
  SnapshotEstadoJornada,
} from '@malibu/contratos';
import { TZDate } from '@date-fns/tz';
import { Decimal, recargoDe, valorContratado } from '@malibu/dominio';
import { formatearMonto, ZONA_NEGOCIO } from '../comun/formato.js';
import { nuevoId } from '../offline/cola.js';

// Cronómetro (RF-018, RF-019) ----------------------------------------------------------------

export type TonoCronometro = 'normal' | 'por_vencer' | 'vencido';

export interface EstadoCronometro {
  transcurridoS: number;
  /** Negativo cuando ya venció. */
  restanteS: number;
  /** 0 a 1 mientras no vence (la barra se llena); se queda en 1 después. */
  progreso: number;
  tono: TonoCronometro;
  /** Minutos completos de exceso, como el planificador del servidor. */
  excesoMin: number;
}

/**
 * Igual que el planificador (apps/api/src/planificador/alertas.ts): «por vencer» cuando faltan
 * `alerta.minutos_previos` o menos; «vencido» al cumplirse el tiempo contratado.
 */
export function estadoCronometro(
  salidaEn: string | number,
  minutosContratados: number,
  ahoraMs: number,
  minutosPrevios: number,
): EstadoCronometro {
  const salida = typeof salidaEn === 'number' ? salidaEn : Date.parse(salidaEn);
  const transcurridoMs = Math.max(0, ahoraMs - salida);
  const contratadoMs = minutosContratados * 60_000;
  const restanteMs = contratadoMs - transcurridoMs;
  const tono: TonoCronometro =
    restanteMs <= 0 ? 'vencido' : restanteMs <= minutosPrevios * 60_000 ? 'por_vencer' : 'normal';
  return {
    transcurridoS: Math.floor(transcurridoMs / 1000),
    restanteS: Math.ceil(restanteMs / 1000),
    progreso: contratadoMs > 0 ? Math.min(1, transcurridoMs / contratadoMs) : 1,
    tono,
    excesoMin: restanteMs < 0 ? Math.floor(-restanteMs / 60_000) : 0,
  };
}

/** Último aviso dado a un servicio en este dispositivo. */
export interface MemoriaAviso {
  tono: 'por_vencer' | 'vencido';
  en: number;
}

/**
 * Qué aviso dar ahora: el primero cuando faltan `alerta.minutos_previos`, otro al vencer y, entre ellos y
 * después, uno cada `alerta.repetir_minutos` mientras siga en el agua (igual que el servidor).
 */
export function siguienteAviso(
  memoria: MemoriaAviso | null,
  tono: TonoCronometro,
  ahoraMs: number,
  repetirMinutos: number,
): { aviso: 'por_vencer' | 'vencido' | null; memoria: MemoriaAviso | null } {
  // Con una ampliación el tiempo vuelve a correr y los avisos empiezan de nuevo.
  if (tono === 'normal') return { aviso: null, memoria: null };
  if (memoria?.tono === tono && ahoraMs - memoria.en < repetirMinutos * 60_000)
    return { aviso: null, memoria };
  return { aviso: tono, memoria: { tono, en: ahoraMs } };
}

// Tarjetas de M-02 ---------------------------------------------------------------------------

export type AccionTarjeta = 'salida' | 'llegada' | 'cobrar' | null;

const esPositivo = (monto: string) => new Decimal(monto).greaterThan(0);

/** Acción contextual de la tarjeta según el servicio que ocupa la moto. */
export function accionDe(servicio: ServicioRespuesta | null | undefined): AccionTarjeta {
  if (!servicio) return null;
  if (servicio.estado === 'en_agua') return 'llegada';
  if (servicio.estado === 'pagado' && !esPositivo(servicio.saldo)) return 'salida';
  if (['vendido', 'pagado', 'finalizado'].includes(servicio.estado) && esPositivo(servicio.saldo))
    return 'cobrar';
  return null;
}

export const TEXTO_ACCION: Record<Exclude<AccionTarjeta, null>, string> = {
  salida: 'Marcar salida',
  llegada: 'Marcar llegada',
  cobrar: 'Cobrar saldo',
};

/**
 * Servicio que se muestra en la tarjeta: el que ocupa la moto o, si no hay, el último finalizado de
 * esa moto con saldo pendiente (exceso por cobrar).
 */
export function servicioDeTarjeta(
  moto: MotoJornada,
  servicios: readonly ServicioRespuesta[],
): ServicioRespuesta | null {
  if (moto.servicio_actual_id) {
    return servicios.find((s) => s.id === moto.servicio_actual_id) ?? null;
  }
  const pendientes = servicios
    .filter((s) => s.moto?.id === moto.moto_id && s.estado === 'finalizado' && esPositivo(s.saldo))
    .sort((a, b) => b.creado_en.localeCompare(a.creado_en));
  return pendientes[0] ?? null;
}

export type FiltroMotos = 'todas' | 'disponible' | 'en_agua' | 'por_vencer' | 'mantenimiento';

export function pasaFiltro(
  filtro: FiltroMotos,
  moto: MotoJornada,
  tono: TonoCronometro | null,
): boolean {
  switch (filtro) {
    case 'todas':
      return true;
    case 'disponible':
      return moto.estado === 'disponible';
    case 'en_agua':
      return moto.estado === 'en_agua';
    case 'por_vencer':
      return tono === 'por_vencer' || tono === 'vencido';
    case 'mantenimiento':
      return moto.estado === 'mantenimiento' || moto.estado === 'fuera_servicio';
  }
}

/** Tarjetas de la jornada con su servicio y el tono de su cronómetro (M-02 y O-03). */
export function tarjetasDe(
  estado: Pick<EstadoJornadaActual, 'motos' | 'servicios'>,
  ahoraMs: number,
  minutosPrevios: number,
) {
  return estado.motos.map((moto) => {
    const servicio = servicioDeTarjeta(moto, estado.servicios);
    const tono =
      servicio?.estado === 'en_agua' && servicio.salida_en
        ? estadoCronometro(
            servicio.salida_en,
            servicio.minutos_contratados,
            ahoraMs,
            minutosPrevios,
          ).tono
        : null;
    return { moto, servicio, tono };
  });
}

// Rotación de los motoristas (RF-017) -------------------------------------------------------------

export interface Turno {
  id: string;
  nombre: string;
  /** Alquileres que ha atendido hoy. */
  salidas: number;
  enAgua: boolean;
}

/**
 * Orden de la rotación: primero los libres y, entre ellos, quien lleva más tiempo sin atender (quien no ha
 * salido va antes). Es una propuesta: el equipo decide quién atiende.
 */
export function rotacion(
  motoristas: EstadoJornadaActual['motoristas'],
  servicios: readonly ServicioRespuesta[],
): Turno[] {
  const turnos = motoristas.map((m) => {
    const suyos = servicios.filter(
      (s) => s.motorista?.id === m.id && s.salida_en !== null && s.estado !== 'anulado',
    );
    return {
      id: m.id,
      nombre: m.nombre,
      salidas: suyos.length,
      enAgua: suyos.some((s) => s.estado === 'en_agua'),
      ultima: Math.max(0, ...suyos.map((s) => Date.parse(s.llegada_en ?? s.salida_en!))),
    };
  });
  return turnos
    .sort(
      (a, b) =>
        Number(a.enAgua) - Number(b.enAgua) ||
        a.ultima - b.ultima ||
        a.nombre.localeCompare(b.nombre, 'es'),
    )
    .map(({ ultima: _, ...t }) => t);
}

// Venta de M-04 ------------------------------------------------------------------------------

/** Planes del snapshot en orden de minutos, con su texto «15 min · $120.000» (sin cifras fijas). */
export function planesDeVenta(snapshot: SnapshotEstadoJornada) {
  return [...snapshot.planes].sort((a, b) => a.minutos - b.minutos);
}

/** Total en vivo de M-04 con el motor de tarifas y los parámetros congelados de la jornada. */
export function totalVenta(
  snapshot: SnapshotEstadoJornada,
  planId: number | null,
  minutosAdicionales: number,
) {
  const plan = snapshot.planes.find((p) => p.id === planId);
  if (!plan) return null;
  const adicionales = Number.isInteger(minutosAdicionales)
    ? Math.min(480, Math.max(0, minutosAdicionales))
    : 0;
  return valorContratado({
    plan: { minutos: plan.minutos, valor: plan.valor },
    minutosAdicionales: adicionales,
    params: {
      valorMinuto: snapshot.parametros['tarifa.valor_minuto'],
      repiteBloque60: snapshot.parametros['tarifa.repite_bloque_60'],
    },
  });
}

/** Tiempo y valor después de sumar minutos a un servicio; `null` si no se puede. */
export function ampliacionDe(
  snapshot: SnapshotEstadoJornada,
  s: Pick<
    ServicioRespuesta,
    'plan' | 'minutos_adicionales' | 'valor_plan' | 'valor_adicional' | 'valor_minuto'
  >,
  minutos: number,
) {
  const adicionales = s.minutos_adicionales + minutos;
  if (!Number.isInteger(minutos) || minutos < 1 || adicionales > 480) return null;
  // Con los valores de la venta, igual que el servidor.
  const r = valorContratado({
    plan: { minutos: s.plan.minutos, valor: s.valor_plan },
    minutosAdicionales: adicionales,
    params: {
      valorMinuto: s.valor_minuto,
      repiteBloque60: snapshot.parametros['tarifa.repite_bloque_60'],
    },
  });
  return {
    adicionales,
    total: r.minutosContratados,
    diferencia: new Decimal(r.valorAdicional).minus(s.valor_adicional).toFixed(2),
  };
}

// Cobro de M-05 ------------------------------------------------------------------------------

export interface LineaCobro {
  clave: string;
  medioId: number | null;
  valor: string;
  referencia: string;
  recibido: string;
  comprobanteId: string | null;
  /** La persona escribió el valor: ya no se recalcula. */
  manual?: boolean;
}

export const lineaCobro = (medioId: number): LineaCobro => ({
  clave: nuevoId(),
  medioId,
  valor: '',
  referencia: '',
  recibido: '',
  comprobanteId: null,
});

const numero = (texto: string): Decimal | null => {
  const limpio = texto.replace(/\./g, '').replace(',', '.').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  return new Decimal(limpio);
};

/** Texto que digita el cajero ($ con puntos de miles) → monto decimal para la API, o `null`. */
export function montoDigitado(texto: string): string | null {
  const n = numero(texto);
  return n && n.greaterThan(0) ? n.toFixed(2) : null;
}

/** Cambio del efectivo: recibido − valor, o `null` si no aplica o no alcanza. */
export function cambioDe(valor: string, recibido: string): string | null {
  const v = numero(valor);
  const r = numero(recibido);
  if (!v || !r || r.lessThan(v)) return null;
  return r.minus(v).toFixed(2);
}

/** Recargo del medio (8 % en el datáfono) y lo que paga el cliente en total por ese pago. */
export function recargoDePago(
  valor: string,
  medio: Pick<MedioPagoBreve, 'recargo_pct'> | undefined,
): { recargo: string; total: string } | null {
  const v = numero(valor);
  if (!v || !medio || !new Decimal(medio.recargo_pct).greaterThan(0)) return null;
  return recargoDe({ valor: v, pct: medio.recargo_pct });
}

/** Saldo que queda después de las líneas digitadas (puede ser negativo si se pasa). */
export function saldoRestante(saldo: string, lineas: readonly LineaCobro[]): Decimal {
  return lineas.reduce((s, l) => s.minus(numero(l.valor) ?? 0), new Decimal(saldo));
}

const paraCampo = (d: Decimal) => (d.greaterThan(0) ? d.toFixed(0) : '');

/** La última línea que nadie ha escrito toma lo que falta del saldo, salvo `excepto`. */
function repartirResto(
  saldo: string,
  lineas: readonly LineaCobro[],
  excepto?: string,
): LineaCobro[] {
  const automatica = lineas.filter((l) => !l.manual && l.clave !== excepto).at(-1);
  if (!automatica) return [...lineas];
  const otras = lineas.filter((l) => l !== automatica);
  const valor = paraCampo(saldoRestante(saldo, otras));
  return lineas.map((l) => (l === automatica ? { ...l, valor } : l));
}

/** Valores al agregar o quitar una forma de pago, o si cambia el saldo. Una sola cubre todo. */
export function cuadrar(saldo: string, lineas: readonly LineaCobro[]): LineaCobro[] {
  if (lineas.length === 1)
    return [{ ...lineas[0]!, manual: false, valor: paraCampo(new Decimal(saldo)) }];
  return repartirResto(saldo, lineas);
}

/** Escribir el valor de una línea; la que nadie ha escrito toma el resto. */
export function conValor(
  saldo: string,
  lineas: readonly LineaCobro[],
  clave: string,
  valor: string,
): LineaCobro[] {
  return repartirResto(
    saldo,
    lineas.map((l) => (l.clave === clave ? { ...l, valor, manual: true } : l)),
    clave,
  );
}

/** Marca o desmarca una forma de pago al combinar; siempre queda al menos una. */
export function alternarMedio(
  saldo: string,
  lineas: readonly LineaCobro[],
  medioId: number,
): LineaCobro[] {
  const sin = lineas.filter((l) => l.medioId !== medioId);
  if (sin.length === lineas.length) return cuadrar(saldo, [...lineas, lineaCobro(medioId)]);
  return sin.length === 0 ? [...lineas] : cuadrar(saldo, sin);
}

/** Una parte del cobro quedó registrada y otra no: solo se reintenta la que falta. */
export class CobroParcial extends Error {
  constructor(
    mensaje: string,
    readonly registradas: readonly string[],
  ) {
    super(mensaje);
  }
}

/**
 * Envía las líneas una tras otra, porque el saldo de cada pago depende del anterior. Cada una lleva su
 * identificador, así que reenviarla no la duplica.
 */
export async function enviarLineas<T>(
  lineas: readonly LineaCobro[],
  medios: readonly MedioPagoBreve[],
  enviar: (linea: LineaCobro, medio: MedioPagoBreve, indice: number) => Promise<T>,
): Promise<T[]> {
  const hechas: T[] = [];
  const registradas: LineaCobro[] = [];
  const nombre = (l: LineaCobro) => medios.find((m) => m.id === l.medioId)?.nombre ?? '';
  for (const [i, l] of lineas.entries()) {
    try {
      hechas.push(
        await enviar(
          l,
          medios.find((m) => m.id === l.medioId)!,
          i,
        ),
      );
      registradas.push(l);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : 'No se pudo registrar el cobro';
      if (registradas.length === 0) throw new Error(motivo, { cause: e });
      throw new CobroParcial(
        `Ya quedó registrado ${registradas.map((x) => `${nombre(x)} ${formatearMonto(x.valor)}`).join(' y ')}. Falta ${nombre(l)}: ${motivo}`,
        registradas.map((x) => x.clave),
      );
    }
  }
  return hechas;
}

/** Problema de una línea antes de enviarla, o `null`. */
export function problemaLinea(linea: LineaCobro, medio: MedioPagoBreve | undefined): string | null {
  if (!medio) return 'Elija el medio de pago';
  const valor = numero(linea.valor);
  if (!valor || !valor.greaterThan(0)) return `${medio.nombre}: digite un valor mayor que cero`;
  if (medio.requiere_referencia) {
    const ref = linea.referencia.trim();
    if (ref.length < 4 || ref.length > 60)
      return `${medio.nombre}: referencia de 4 a 60 caracteres`;
  }
  if (medio.es_efectivo && linea.recibido.trim() !== '') {
    const recibido = numero(linea.recibido);
    const aPagar = recargoDePago(linea.valor, medio)?.total ?? valor;
    if (!recibido || recibido.lessThan(aPagar)) return 'El recibido no alcanza para el valor';
  }
  return null;
}

/** Problemas del cobro completo: cada línea, y que la suma sea igual al saldo. */
export function problemasCobro(
  saldo: string,
  lineas: readonly LineaCobro[],
  medios: readonly MedioPagoBreve[],
): string[] {
  const problemas = lineas
    .map((l) =>
      problemaLinea(
        l,
        medios.find((m) => m.id === l.medioId),
      ),
    )
    .filter((p): p is string => p !== null);
  const restante = saldoRestante(saldo, lineas);
  if (restante.isNegative())
    problemas.push(`Los pagos suman ${formatearMonto(restante.abs())} más que el saldo`);
  else if (!restante.isZero())
    problemas.push(`Faltan ${formatearMonto(restante)} para completar el saldo`);
  return problemas;
}

/** Cuerpo de POST /pagos de una línea. */
export function cuerpoPago(servicio: ServicioRespuesta, linea: LineaCobro, medio: MedioPagoBreve) {
  return {
    id: linea.clave,
    servicio_id: servicio.id,
    concepto: conceptoDe(servicio),
    medio_pago_id: medio.id,
    valor: montoDigitado(linea.valor),
    referencia: medio.requiere_referencia ? linea.referencia.trim() : null,
    comprobante_id: linea.comprobanteId,
    recibido: medio.es_efectivo && linea.recibido.trim() ? montoDigitado(linea.recibido) : null,
  };
}

/** Concepto del pago según el estado: después de llegar, lo que falta es exceso. */
export function conceptoDe(servicio: ServicioRespuesta): 'plan' | 'exceso' {
  return servicio.estado === 'finalizado' && servicio.minutos_exceso > 0 ? 'exceso' : 'plan';
}

// Corrección de horas (RF-022) ---------------------------------------------------------------

/** `aaaa-mm-dd` + `HH:mm` en la hora del negocio (America/Bogota) → instante ISO. */
export function instanteLocal(fecha: string, hora: string): string | null {
  const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  const h = /^(\d{2}):(\d{2})$/.exec(hora);
  if (!f || !h) return null;
  const local = new TZDate(+f[1]!, +f[2]! - 1, +f[3]!, +h[1]!, +h[2]!, ZONA_NEGOCIO);
  return new Date(local.getTime()).toISOString();
}

/** Fecha local del negocio (`aaaa-mm-dd`) de un instante. */
export function fechaNegocio(instante: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_NEGOCIO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instante));
}
