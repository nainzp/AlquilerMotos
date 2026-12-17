// T168 · Lógica pura de D-01 y D-02 (probada en apps/web/test/dueno.test.ts).
import type { EstadoTransferencia, LiquidacionDueno } from '@malibu/contratos';

const NOMBRES_MES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** `2026-12` → «diciembre de 2026». */
export function nombreMes(mes: string): string {
  const [a, m] = mes.split('-');
  return `${NOMBRES_MES[Number(m) - 1]} de ${a}`;
}

/** Mes anterior o siguiente (`aaaa-mm`). */
export function moverMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1 + n, 1)).toISOString().slice(0, 7);
}

export const TEXTO_TRANSFERENCIA: Record<EstadoTransferencia, string> = {
  pendiente: 'Su transferencia está pendiente.',
  transferido: 'La transferencia ya se hizo.',
  retenido: 'La transferencia está retenida.',
  no_aplica: 'No hay valor por transferir.',
};

type Moto = LiquidacionDueno['por_moto'][number];

/** Cuenta de una moto en el orden de la planilla, para leerla de arriba abajo. */
export function cuentaDeMoto(m: Moto): { rotulo: string; valor: string; total?: boolean }[] {
  return [
    { rotulo: 'Valor de venta', valor: m.valor_venta },
    { rotulo: `Empresa (${Number(m.pct_empresa)} %)`, valor: `-${m.ingreso_empresa}` },
    { rotulo: 'Neto', valor: m.neto, total: true },
    { rotulo: `Gasolina (${Number(m.galones)} gal)`, valor: `-${m.gasolina}` },
    { rotulo: 'Otros gastos de playa', valor: `-${m.otros_playa}` },
    { rotulo: 'Planillera', valor: `-${m.planillera}` },
    { rotulo: 'Almuerzo', valor: `-${m.almuerzo}` },
    { rotulo: 'Base de cálculo', valor: m.base_calculo, total: true },
    { rotulo: 'Motorista', valor: `-${m.motorista}` },
    { rotulo: 'Ingreso del dueño', valor: m.ingreso_dueno, total: true },
  ];
}
