// T166 · Lógica pura de O-15 (probada en apps/web/test/reportes.test.ts).
import { MAX_DIAS_REPORTE, ReporteRangoEntrada, type TipoReporte } from '@malibu/contratos';

export type Filtro = 'moto' | 'motorista' | 'tipo_beneficiario';

/** Reportes por rango (RF-050) y los filtros que admite cada uno. */
export const REPORTES: Record<
  TipoReporte,
  { titulo: string; descripcion: string; icono: string; filtros: readonly Filtro[] }
> = {
  'ventas-moto-dia': {
    titulo: 'Ventas por moto y día',
    descripcion: 'Servicios, minutos, venta y liquidación de cada moto.',
    icono: 'directions_boat',
    filtros: ['moto'],
  },
  'ventas-medio': {
    titulo: 'Ventas por medio de pago',
    descripcion: 'Lo recibido cada día por efectivo, Nequi, datáfono y los demás medios.',
    icono: 'payments',
    filtros: [],
  },
  'pagos-beneficiario': {
    titulo: 'Pagos por beneficiario',
    descripcion: 'Dueños, motoristas y planilleros: valor, estado y referencia.',
    icono: 'send_money',
    filtros: ['tipo_beneficiario'],
  },
  'fondo-mantenimiento': {
    titulo: 'Fondo de mantenimiento',
    descripcion: 'Saldo de la bolsa común y lo que ha aportado cada moto.',
    icono: 'build',
    filtros: ['moto'],
  },
  'gasolina-moto': {
    titulo: 'Gasolina por moto',
    descripcion: 'Galones y costo a precio fijo.',
    icono: 'local_gas_station',
    filtros: ['moto'],
  },
  'diferencia-gasolina': {
    titulo: 'Diferencia de gasolina',
    descripcion: 'Galones, precio real de cada día y diferencia acumulada.',
    icono: 'trending_up',
    filtros: [],
  },
  motoristas: {
    titulo: 'Comisión y ahorro por motorista',
    descripcion: 'Comisión, mantenimiento, ahorro retenido, transferencia y saldo.',
    icono: 'badge',
    filtros: ['motorista'],
  },
  novedades: {
    titulo: 'Novedades',
    descripcion: 'Novedades reportadas, estado y ajuste.',
    icono: 'report',
    filtros: ['moto'],
  },
  descuadres: {
    titulo: 'Descuadres',
    descripcion: 'Diferencias del arqueo por medio de pago.',
    icono: 'point_of_sale',
    filtros: [],
  },
};

export interface Rango {
  desde: string;
  hasta: string;
}

const iso = (f: Date) => f.toISOString().slice(0, 10);

/** Rangos frecuentes a partir de la fecha del negocio (`aaaa-mm-dd`). La semana empieza el lunes. */
export function rangosRapidos(hoy: string): { texto: string; rango: Rango }[] {
  const base = new Date(`${hoy}T00:00:00Z`);
  const dia = (n: number) => iso(new Date(base.getTime() + n * 86_400_000));
  const [a, m] = [base.getUTCFullYear(), base.getUTCMonth()];
  return [
    { texto: 'Hoy', rango: { desde: hoy, hasta: hoy } },
    { texto: 'Esta semana', rango: { desde: dia(-((base.getUTCDay() + 6) % 7)), hasta: hoy } },
    { texto: 'Este mes', rango: { desde: iso(new Date(Date.UTC(a, m, 1))), hasta: hoy } },
    {
      texto: 'Mes anterior',
      rango: {
        desde: iso(new Date(Date.UTC(a, m - 1, 1))),
        hasta: iso(new Date(Date.UTC(a, m, 0))),
      },
    },
  ];
}

/** Problema del rango antes de pedir el reporte, o `null` (las mismas reglas del contrato). */
export function problemaRango(r: Rango): string | null {
  if (!r.desde || !r.hasta) return 'Indique las dos fechas';
  const v = ReporteRangoEntrada.safeParse({ ...r, formato: 'xlsx' });
  return v.success ? null : (v.error.issues[0]?.message ?? `Máximo ${MAX_DIAS_REPORTE} días`);
}

const LISTADOS: Record<string, string> = {
  'resumen-diario': 'Resumen diario',
  motos: 'Flota',
  duenos: 'Dueños',
  personal: 'Personal',
  servicios: 'Servicios',
  auditoria: 'Auditoría',
  'eventos-seguridad': 'Eventos de seguridad',
};

export function nombreReporte(clave: string): string {
  if (clave in REPORTES) return REPORTES[clave as TipoReporte].titulo;
  const texto = LISTADOS[clave] ?? clave.replace(/[-_]/g, ' ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
