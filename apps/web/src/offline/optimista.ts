// T152 · Vista optimista: aplica sobre la última copia del servidor las operaciones que siguen en la cola,
// con las mismas fórmulas del motor (@malibu/dominio) y los parámetros congelados de la jornada. Es pura
// e idempotente: si el servidor ya tiene la operación (la venta existe o la versión avanzó), no la repite.
// Lo que quedó en conflicto, rechazado o en espera no se aplica (la vista se revierte sola).
import {
  type ContratoEntrada,
  type EstadoJornadaActual,
  llevaMenor,
  type MiDia,
  type ServicioRespuesta,
} from '@malibu/contratos';
import { Decimal, aTexto, calcularExceso, valorContratado, valorTotal } from '@malibu/dominio';
import type { OperacionLocal } from './cola.js';

/** RF-020: duración a partir de la cual se confirma la llegada (igual que en la API). */
export const MINUTOS_LARGA = 240;

type Operacion = Pick<
  OperacionLocal,
  | 'id'
  | 'tipo'
  | 'entidad_id'
  | 'servicio_id'
  | 'carga'
  | 'creada_en_disp'
  | 'desfase_ms'
  | 'version_previa'
>;

const texto = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Valor contratado con la tarifa de la jornada; `null` si el plan ya no está en el snapshot. */
function contratado(e: EstadoJornadaActual, planId: number, adicionales: number) {
  const plan = e.snapshot.planes.find((p) => p.id === planId);
  if (!plan) return null;
  const p = e.snapshot.parametros;
  const r = valorContratado({
    plan: { minutos: plan.minutos, valor: plan.valor },
    minutosAdicionales: adicionales,
    params: {
      valorMinuto: p['tarifa.valor_minuto'],
      repiteBloque60: p['tarifa.repite_bloque_60'],
    },
  });
  return { plan, r, valorMinuto: aTexto(new Decimal(p['tarifa.valor_minuto'])) };
}

function conTotales(s: ServicioRespuesta): ServicioRespuesta {
  const total = valorTotal({
    valorPlan: s.valor_plan,
    valorAdicional: s.valor_adicional,
    valorExceso: s.valor_exceso,
    valorAjuste: s.valor_ajuste,
  });
  // El dron se cobra junto con el alquiler.
  const conDron = new Decimal(total).plus(s.dron?.valor ?? 0);
  return { ...s, valor_total: total, saldo: aTexto(conDron.minus(s.pagado)) };
}

function servicioNuevo(e: EstadoJornadaActual, op: Operacion): ServicioRespuesta | null {
  const c = op.carga;
  const moto = e.motos.find((m) => m.moto_id === c.moto_id);
  const adicionales = Number(c.minutos_adicionales ?? 0);
  const contrato = c.contrato as ContratoEntrada | undefined;
  const valor = contratado(e, Number(c.plan_tarifa_id), adicionales);
  if (!valor) return null;
  const motoristaMenor = contrato?.motorista_menor_id;
  return conTotales({
    id: op.entidad_id,
    jornada_id: e.jornada.id,
    version: 1,
    estado: 'vendido',
    // La moto se elige al marcar la salida.
    moto: moto ? { id: moto.moto_id, nombre: moto.nombre } : null,
    es_reserva: c.es_reserva === true,
    dron: contrato?.usa_dron
      ? {
          registro_id: op.entidad_id,
          valor: aTexto(new Decimal(contrato.valor_dron)),
          pagado: '0.00',
        }
      : null,
    con_menor: llevaMenor(contrato?.acompanantes ?? []),
    motorista_menor: (e.motoristas ?? []).find((m) => m.id === motoristaMenor) ?? null,
    plan: { id: valor.plan.id, nombre: valor.plan.nombre, minutos: valor.plan.minutos },
    minutos_adicionales: adicionales,
    minutos_contratados: valor.r.minutosContratados,
    valor_plan: valor.r.valorPlan,
    valor_minuto: valor.valorMinuto,
    valor_adicional: valor.r.valorAdicional,
    valor_exceso: '0.00',
    valor_ajuste: '0.00',
    valor_total: valor.r.valorContratado,
    pagado: '0.00',
    saldo: valor.r.valorContratado,
    // Se define al marcar la salida.
    motorista: null,
    vendedor: null,
    cliente_nombre: contrato?.titular.nombre ?? texto(c.cliente_nombre),
    cliente_telefono: texto(c.cliente_telefono),
    personas: contrato ? 1 + (contrato.acompanantes?.length ?? 0) : Number(c.personas ?? 1),
    salida_en: null,
    llegada_en: null,
    salida_origen: null,
    llegada_origen: null,
    minutos_reales: null,
    minutos_exceso: 0,
    exceso_exonerado: false,
    minutos_exonerados: 0,
    exoneracion_motivo: null,
    cambios_moto: [],
    con_novedad: false,
    anulado_motivo: null,
    // El número lo asigna el servidor al sincronizar.
    contrato_numero: null,
    creado_en: op.creada_en_disp,
  });
}

/** El servicio después de la operación, o el mismo si no le toca. */
export function aplicarAServicio(
  e: EstadoJornadaActual,
  s: ServicioRespuesta,
  op: Operacion,
): ServicioRespuesta {
  // Una versión mayor que la que vio el dispositivo ya incluye esta operación (o un cambio posterior).
  const vigente = op.version_previa === null || s.version <= op.version_previa;
  const origen = op.desfase_ms === null ? ('revision' as const) : ('dispositivo' as const);
  const version = s.version + 1;
  switch (op.tipo) {
    case 'pago.crear': {
      if (!vigente) return s;
      const pagado = new Decimal(s.pagado).plus(String(op.carga.valor));
      const saldado = pagado.greaterThanOrEqualTo(
        new Decimal(s.valor_total).plus(s.dron?.valor ?? 0),
      );
      return conTotales({
        ...s,
        version,
        pagado: aTexto(pagado),
        estado: s.estado === 'vendido' && saldado ? 'pagado' : s.estado,
      });
    }
    case 'servicio.salida': {
      if (!vigente || s.salida_en) return s;
      const elegido = op.carga.motorista_id;
      const moto = e.motos.find((m) => m.moto_id === op.carga.moto_id);
      const menor = op.carga.motorista_menor_id;
      return {
        ...s,
        version,
        ...(elegido === undefined
          ? {}
          : { motorista: (e.motoristas ?? []).find((m) => m.id === elegido) ?? null }),
        ...(moto ? { moto: { id: moto.moto_id, nombre: moto.nombre } } : {}),
        ...(menor === undefined
          ? {}
          : { motorista_menor: (e.motoristas ?? []).find((m) => m.id === menor) ?? null }),
        estado: 'en_agua',
        salida_en: op.creada_en_disp,
        salida_origen: origen,
      };
    }
    case 'servicio.llegada': {
      if (!vigente || !s.salida_en || s.llegada_en) return s;
      const r = calcularExceso({
        salidaEn: s.salida_en,
        // Una llegada en el mismo instante que la salida cuenta un minuto.
        llegadaEn:
          Date.parse(op.creada_en_disp) > Date.parse(s.salida_en)
            ? op.creada_en_disp
            : new Date(Date.parse(s.salida_en) + 1).toISOString(),
        minutosContratados: s.minutos_contratados,
        params: {
          valorMinuto: s.valor_minuto,
          toleranciaMinutos: e.snapshot.parametros['exceso.tolerancia_minutos'],
          redondeo: 'arriba',
        },
      });
      return conTotales({
        ...s,
        version,
        estado: 'finalizado',
        llegada_en: op.creada_en_disp,
        llegada_origen: origen,
        minutos_reales: r.minutosReales,
        minutos_exceso: r.minutosExceso,
        valor_exceso: r.valorExceso,
      });
    }
    case 'servicio.cambiar_moto': {
      if (!vigente || s.estado !== 'en_agua' || !s.moto) return s;
      const nueva = e.motos.find((m) => m.moto_id === op.carga.moto_id);
      if (!nueva) return s;
      const moto = { id: nueva.moto_id, nombre: nueva.nombre };
      return {
        ...s,
        version,
        moto,
        cambios_moto: [
          ...(s.cambios_moto ?? []),
          {
            id: op.id,
            anterior: s.moto,
            nueva: moto,
            motivo:
              (e.motivos_cambio_moto ?? []).find((m) => m.id === op.carga.motivo_id)?.nombre ??
              'Sin sincronizar',
            nota: texto(op.carga.nota),
            en: op.creada_en_disp,
          },
        ],
      };
    }
    case 'servicio.ampliar': {
      if (!vigente || s.llegada_en) return s;
      const adicionales = Number(op.carga.minutos_adicionales);
      const valor = contratado(e, s.plan.id, adicionales);
      if (!valor || adicionales <= s.minutos_adicionales) return s;
      return conTotales({
        ...s,
        version,
        // Pagado y sin salir, vuelve a tener saldo: igual que en el servidor.
        estado: s.estado === 'pagado' ? 'vendido' : s.estado,
        minutos_adicionales: adicionales,
        minutos_contratados: valor.r.minutosContratados,
        valor_adicional: valor.r.valorAdicional,
      });
    }
    case 'servicio.modificar': {
      if (!vigente) return s;
      const c = op.carga;
      const adicionales = Number(c.minutos_adicionales ?? s.minutos_adicionales);
      const valor = contratado(e, Number(c.plan_tarifa_id ?? s.plan.id), adicionales);
      const moto = e.motos.find((m) => m.moto_id === c.moto_id);
      if (!valor) return s;
      return conTotales({
        ...s,
        version,
        ...(moto ? { moto: { id: moto.moto_id, nombre: moto.nombre } } : {}),
        plan: { id: valor.plan.id, nombre: valor.plan.nombre, minutos: valor.plan.minutos },
        minutos_adicionales: adicionales,
        minutos_contratados: valor.r.minutosContratados,
        valor_plan: valor.r.valorPlan,
        valor_adicional: valor.r.valorAdicional,
      });
    }
    case 'novedad.crear':
      return { ...s, con_novedad: true };
    default:
      return s;
  }
}

/** Estado y servicio que ocupa cada moto según los servicios (igual que GET /jornadas/actual/estado). */
function conMotos(
  e: EstadoJornadaActual,
  tocadas: ReadonlySet<string>,
  /** Las que se cambiaron por una falla: vuelven, pero no se ofrecen. */
  enMantenimiento: ReadonlySet<string>,
): EstadoJornadaActual {
  return {
    ...e,
    motos: e.motos.map((m) => {
      if (!tocadas.has(m.moto_id)) return m;
      const suyos = e.servicios.filter((s) => s.moto?.id === m.moto_id);
      const enAgua = suyos.find((s) => s.estado === 'en_agua');
      const espera = suyos
        .filter((s) => s.estado === 'vendido' || s.estado === 'pagado')
        .sort((a, b) => a.creado_en.localeCompare(b.creado_en))[0];
      return {
        ...m,
        estado: enAgua
          ? 'en_agua'
          : enMantenimiento.has(m.moto_id)
            ? 'mantenimiento'
            : m.estado === 'en_agua'
              ? 'disponible'
              : m.estado,
        servicio_actual_id: enAgua?.id ?? espera?.id ?? null,
        motorista: (enAgua ?? espera)?.motorista ?? null,
      };
    }),
  };
}

const servicioDe = (op: Operacion): string | null =>
  op.tipo.startsWith('servicio.') || op.tipo === 'pago.crear' ? op.entidad_id : op.servicio_id;

export function aplicarOperaciones(
  base: EstadoJornadaActual,
  ops: readonly Operacion[],
): EstadoJornadaActual {
  if (ops.length === 0) return base;
  const servicios = new Map(base.servicios.map((s) => [s.id, s]));
  const tocadas = new Set<string>();
  const enMantenimiento = new Set<string>();
  let cambio = false;
  for (const op of ops) {
    const id = servicioDe(op);
    if (!id) continue;
    if (op.tipo === 'servicio.crear') {
      if (servicios.has(id)) continue;
      const nuevo = servicioNuevo(base, op);
      if (!nuevo) continue;
      servicios.set(id, nuevo);
      cambio = true;
      if (nuevo.moto) tocadas.add(nuevo.moto.id);
      continue;
    }
    const antes = servicios.get(id);
    if (!antes) continue;
    const despues = aplicarAServicio(base, antes, op);
    if (despues === antes) continue;
    servicios.set(id, despues);
    cambio = true;
    for (const s of [antes, despues]) if (s.moto) tocadas.add(s.moto.id);
    if (op.tipo === 'servicio.cambiar_moto' && op.carga.a_mantenimiento === true && antes.moto)
      enMantenimiento.add(antes.moto.id);
  }
  if (!cambio) return base;
  return conMotos({ ...base, servicios: [...servicios.values()] }, tocadas, enMantenimiento);
}

/** Lo que se muestra: las operaciones pendientes que sí se enviarán. */
export const visibles = (ops: readonly OperacionLocal[]): OperacionLocal[] =>
  ops.filter((o) => o.situacion === 'pendiente' && !o.en_espera);

/** M-11: el último ahorro anotado sin señal. La comisión se recalcula al sincronizar. */
export function aplicarAhorro(dia: MiDia, ops: readonly Operacion[]): MiDia {
  const m = dia.motorista;
  if (!m) return dia;
  const op = ops
    .filter((o) => o.tipo === 'motorista.ahorro' && o.entidad_id === m.empleado_id)
    .at(-1);
  if (!op) return dia;
  const ahorro = aTexto(new Decimal(String(op.carga.valor)));
  if (ahorro === m.ahorro) return dia;
  const anterior = new Decimal(m.neto).minus(m.transferencia);
  return {
    ...dia,
    motorista: {
      ...m,
      ahorro,
      // Solo se descuenta de la transferencia si la empresa lo retiene (P-L).
      transferencia: anterior.equals(m.ahorro)
        ? aTexto(new Decimal(m.neto).minus(ahorro))
        : m.transferencia,
      // Cambiar el ahorro deja la firma sin efecto, igual que en el servidor (RF-065).
      firma: { estado: 'pendiente', firmado_en: null },
    },
  };
}
