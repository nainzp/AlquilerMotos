// T154 · Cada operación de la cola en palabras, para M-10 y los avisos.
import type { EstadoJornadaActual, TipoOperacion } from '@malibu/contratos';
import { formatearMonto } from '../comun/formato.js';
import type { OperacionLocal } from './cola.js';

export const NOMBRE_OPERACION: Record<TipoOperacion, string> = {
  'servicio.crear': 'Venta',
  'servicio.modificar': 'Cambio de la venta',
  'servicio.ampliar': 'Ampliación de tiempo',
  'servicio.salida': 'Salida',
  'servicio.llegada': 'Llegada',
  'servicio.cambiar_moto': 'Cambio de moto a',
  'pago.crear': 'Cobro',
  'tanqueo.crear': 'Tanqueo',
  'gasto.crear': 'Gasto',
  'novedad.crear': 'Novedad',
  'motorista.ahorro': 'Ahorro del día',
};

export const ICONO_OPERACION: Record<TipoOperacion, string> = {
  'servicio.crear': 'sell',
  'servicio.modificar': 'edit',
  'servicio.ampliar': 'more_time',
  'servicio.salida': 'logout',
  'servicio.llegada': 'login',
  'servicio.cambiar_moto': 'swap_horiz',
  'pago.crear': 'payments',
  'tanqueo.crear': 'local_gas_station',
  'gasto.crear': 'receipt',
  'novedad.crear': 'report',
  'motorista.ahorro': 'savings',
};

type Operacion = Pick<OperacionLocal, 'tipo' | 'entidad_id' | 'servicio_id' | 'carga'>;

/**
 * Moto, valor o galones. `todas` son las operaciones de la cola: una venta que no se pudo aplicar no está en
 * el estado de la jornada, y su cobro debe decir de qué moto es.
 */
export function detalleOperacion(
  op: Operacion,
  estado: EstadoJornadaActual | null | undefined,
  todas: readonly Operacion[] = [],
): string {
  const servicioId =
    op.tipo.startsWith('servicio.') || op.tipo === 'pago.crear' ? op.entidad_id : op.servicio_id;
  const venta = todas.find((o) => o.tipo === 'servicio.crear' && o.entidad_id === servicioId);
  const motoId = op.carga.moto_id ?? venta?.carga.moto_id;
  const servicio = estado?.servicios.find((s) => s.id === servicioId);
  const contrato = venta?.carga.contrato as { titular?: { nombre?: string } } | undefined;
  // En la fila todavía no hay moto: se dice de quién es.
  const moto =
    estado?.motos.find((m) => m.moto_id === motoId)?.nombre ??
    servicio?.moto?.nombre ??
    servicio?.cliente_nombre ??
    contrato?.titular?.nombre;
  const valor = op.carga.valor ? formatearMonto(String(op.carga.valor)) : null;
  const galones = op.carga.galones ? `${String(op.carga.galones).replace('.', ',')} galones` : null;
  return [moto, galones, valor].filter(Boolean).join(' · ');
}
