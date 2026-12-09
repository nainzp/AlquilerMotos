// T122, T125 · Líneas por beneficiario de la respuesta (RN-23): nombre del beneficiario, moto, cuenta
// bancaria enmascarada salvo para ADM y SEC (T045) y datos de la transferencia.
import type { LineaBeneficiario, Rol } from '@malibu/contratos';
import { Decimal, type LineaBeneficiario as LineaMotor, aTexto } from '@malibu/dominio';
import type { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import type { EstadoTransferencia, TipoBeneficiario } from '../../bd/tipos.js';
import { enmascararCuenta } from '../../comun/enmascarar.js';
import { iso } from '../../comun/listados.js';

type Bd = UnidadDeTrabajo['bd'];

/** Línea guardada (definitiva) o calculada (preliminar, sin `id`). */
export interface LineaBase {
  id: string | null;
  tipo: TipoBeneficiario;
  duenoId: string | null;
  empleadoId: string | null;
  motoId: string | null;
  operadorNombre: string | null;
  valor: string;
  delta: string;
  estado: EstadoTransferencia;
  referencia: string | null;
  transferidoEn: Date | null;
  transferidoPor: string | null;
  comprobanteId: string | null;
  motivoRetencion: string | null;
}

const NOMBRE_FIJO: Partial<Record<TipoBeneficiario, string>> = {
  empresa: 'Empresa',
  diferencia_gasolina: 'Diferencia de gasolina',
  costos_operacion: 'Costos de operación',
  fondo_mantenimiento: 'Fondo de mantenimiento',
};

/** Tipos de línea que se pagan por transferencia a una cuenta. */
const CON_CUENTA: ReadonlySet<TipoBeneficiario> = new Set(['dueno', 'motorista', 'planillero']);

export function desdeMotor(l: LineaMotor): LineaBase {
  return {
    id: null,
    tipo: l.tipo,
    duenoId: l.duenoId ?? null,
    empleadoId: l.empleadoId ?? null,
    motoId: l.motoId ?? null,
    operadorNombre: l.operadorNombre ?? null,
    valor: l.valor,
    delta: l.deltaVersionAnterior,
    estado: l.estadoTransferencia,
    referencia: null,
    transferidoEn: null,
    transferidoPor: null,
    comprobanteId: null,
    motivoRetencion: l.motivoRetencion ?? null,
  };
}

export async function armarLineas(
  bd: Bd,
  rol: Rol,
  lineas: readonly LineaBase[],
): Promise<LineaBeneficiario[]> {
  const ids = (f: (l: LineaBase) => string | null) => [
    ...new Set(lineas.map(f).filter((id): id is string => !!id)),
  ];
  const [duenos, empleados, motos, usuarios] = await Promise.all([
    ids((l) => l.duenoId).length
      ? bd
          .selectFrom('dueno')
          .select(['id', 'nombre_completo', 'banco', 'tipo_cuenta', 'numero_cuenta'])
          .where(
            'id',
            'in',
            ids((l) => l.duenoId),
          )
          .execute()
      : [],
    ids((l) => l.empleadoId).length
      ? bd
          .selectFrom('empleado')
          .select(['id', 'nombre_completo', 'banco', 'tipo_cuenta', 'numero_cuenta'])
          .where(
            'id',
            'in',
            ids((l) => l.empleadoId),
          )
          .execute()
      : [],
    ids((l) => l.motoId).length
      ? bd
          .selectFrom('moto')
          .select(['id', 'nombre'])
          .where(
            'id',
            'in',
            ids((l) => l.motoId),
          )
          .execute()
      : [],
    ids((l) => l.transferidoPor).length
      ? bd
          .selectFrom('usuario')
          .select(['id', 'nombre_completo'])
          .where(
            'id',
            'in',
            ids((l) => l.transferidoPor),
          )
          .execute()
      : [],
  ]);
  const persona = new Map([...duenos, ...empleados].map((p) => [p.id, p]));
  const moto = new Map(motos.map((m) => [m.id, m]));
  const usuario = new Map(usuarios.map((u) => [u.id, u.nombre_completo]));

  return lineas.map((l) => {
    const p = persona.get(l.duenoId ?? l.empleadoId ?? '');
    const m = l.motoId ? moto.get(l.motoId) : undefined;
    return {
      id: l.id,
      tipo: l.tipo,
      beneficiario: {
        id: l.duenoId ?? l.empleadoId ?? null,
        nombre: NOMBRE_FIJO[l.tipo] ?? p?.nombre_completo ?? l.operadorNombre ?? '',
      },
      moto: m ? { id: m.id, nombre: m.nombre } : null,
      valor: l.valor,
      delta_version_anterior: l.delta,
      cuenta:
        CON_CUENTA.has(l.tipo) && p
          ? {
              banco: p.banco,
              tipo_cuenta: p.tipo_cuenta,
              numero_cuenta: enmascararCuenta(p.numero_cuenta, rol),
            }
          : null,
      estado_transferencia: l.estado,
      referencia: l.referencia,
      transferido_en: iso(l.transferidoEn),
      transferido_por: l.transferidoPor
        ? { id: l.transferidoPor, nombre: usuario.get(l.transferidoPor) ?? null }
        : null,
      comprobante_id: l.comprobanteId,
      motivo_retencion: l.motivoRetencion,
    };
  });
}

/** Columnas de `liquidacion_beneficiario` para `LineaBase`. */
export const COLUMNAS_LINEA = [
  'id',
  'tipo',
  'dueno_id',
  'empleado_id',
  'moto_id',
  'operador_nombre',
  'valor',
  'delta_version_anterior',
  'estado_transferencia',
  'referencia',
  'transferido_en',
  'transferido_por',
  'comprobante_id',
  'motivo_retencion',
] as const;

export function desdeFila(f: {
  id: string;
  tipo: TipoBeneficiario;
  dueno_id: string | null;
  empleado_id: string | null;
  moto_id: string | null;
  operador_nombre: string | null;
  valor: string;
  delta_version_anterior: string;
  estado_transferencia: EstadoTransferencia;
  referencia: string | null;
  transferido_en: Date | null;
  transferido_por: string | null;
  comprobante_id: string | null;
  motivo_retencion: string | null;
}): LineaBase {
  return {
    id: f.id,
    tipo: f.tipo,
    duenoId: f.dueno_id,
    empleadoId: f.empleado_id,
    motoId: f.moto_id,
    operadorNombre: f.operador_nombre,
    valor: monto(f.valor),
    delta: monto(f.delta_version_anterior),
    estado: f.estado_transferencia,
    referencia: f.referencia,
    transferidoEn: f.transferido_en,
    transferidoPor: f.transferido_por,
    comprobanteId: f.comprobante_id,
    motivoRetencion: f.motivo_retencion,
  };
}

/** Numeric de PostgreSQL («50768.00» o «50768») a texto con dos decimales. */
export function monto(v: string | number | null | undefined): string {
  return aTexto(new Decimal(v ?? 0));
}
