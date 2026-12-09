// T055 · Insignia de estado: pill con punto de 6 px, icono y texto (nunca solo color, SRS 7.1).
import { Icono } from './Icono.js';

export type EstadoInsignia =
  | 'disponible'
  | 'en_agua'
  | 'por_vencer'
  | 'vencido'
  | 'tanqueando'
  | 'mantenimiento'
  | 'anulado'
  | 'con_novedad'
  | 'pendiente'
  | 'transferido'
  | 'retenido'
  | 'no_aplica'
  | 'firmado';

type Tono = 'exito' | 'info' | 'alerta' | 'peligro' | 'neutro' | 'especial';

const ESTADOS: Record<
  EstadoInsignia,
  { texto: string; icono: string; tono: Tono; punto: string; clases: string }
> = {
  disponible: {
    texto: 'Disponible',
    icono: 'check_circle',
    tono: 'exito',
    punto: 'bg-exito',
    clases: 'bg-emerald-50 text-emerald-700',
  },
  en_agua: {
    texto: 'En el agua',
    icono: 'kayaking',
    tono: 'info',
    punto: 'bg-primario',
    clases: 'bg-sky-50 text-sky-700',
  },
  por_vencer: {
    texto: 'Por vencer',
    icono: 'schedule',
    tono: 'alerta',
    punto: 'bg-alerta',
    clases: 'bg-amber-50 text-amber-700',
  },
  vencido: {
    texto: 'Vencido',
    icono: 'alarm',
    tono: 'peligro',
    punto: 'bg-peligro animate-pulse',
    clases: 'bg-rose-50 text-rose-700',
  },
  tanqueando: {
    texto: 'Tanqueando',
    icono: 'local_gas_station',
    tono: 'alerta',
    punto: 'bg-alerta-oro',
    clases: 'bg-amber-50 text-amber-700',
  },
  mantenimiento: {
    texto: 'Mantenimiento',
    icono: 'build',
    tono: 'neutro',
    punto: 'bg-slate-400',
    clases: 'bg-slate-100 text-slate-600',
  },
  anulado: {
    texto: 'Anulado',
    icono: 'block',
    tono: 'neutro',
    punto: 'bg-slate-400',
    clases: 'bg-slate-100 text-slate-500 line-through',
  },
  con_novedad: {
    texto: 'Con novedad',
    icono: 'report',
    tono: 'especial',
    punto: 'bg-especial',
    clases: 'bg-orange-50 text-orange-700',
  },
  pendiente: {
    texto: 'Pendiente',
    icono: 'hourglass_empty',
    tono: 'alerta',
    punto: 'bg-alerta',
    clases: 'bg-amber-50 text-amber-700',
  },
  transferido: {
    texto: 'Transferido',
    icono: 'task_alt',
    tono: 'exito',
    punto: 'bg-exito',
    clases: 'bg-emerald-50 text-emerald-700',
  },
  retenido: {
    texto: 'Retenido',
    icono: 'block',
    tono: 'peligro',
    punto: 'bg-peligro',
    clases: 'bg-rose-50 text-rose-700',
  },
  no_aplica: {
    texto: 'No se transfiere',
    icono: 'remove',
    tono: 'neutro',
    punto: 'bg-slate-400',
    clases: 'bg-slate-100 text-slate-600',
  },
  firmado: {
    texto: 'Firmado',
    icono: 'draw',
    tono: 'exito',
    punto: 'bg-exito',
    clases: 'bg-emerald-50 text-emerald-700',
  },
};

export function Insignia({ estado, texto }: { estado: EstadoInsignia; texto?: string }) {
  const e = ESTADOS[estado];
  return (
    <span
      data-tono={e.tono}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${e.clases}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${e.punto}`} aria-hidden />
      <Icono nombre={e.icono} className="!text-sm" />
      {texto ?? e.texto}
    </span>
  );
}
