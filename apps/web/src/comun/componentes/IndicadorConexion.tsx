// T055 · Indicador de conexión (SRS 7.1): «En línea» (punto verde con ping), «Sin conexión» (gris, con
// lo que falta por enviar), «Sincronizando n» (azul con giro) y «n por resolver» (rojo).
import { Icono } from './Icono.js';

export type EstadoConexion =
  | { tipo: 'en_linea' }
  | { tipo: 'sin_conexion'; pendientes?: number }
  | { tipo: 'sincronizando'; pendientes: number }
  | { tipo: 'por_resolver'; problemas: number };

export function IndicadorConexion({ estado }: { estado: EstadoConexion }) {
  if (estado.tipo === 'en_linea') {
    return (
      <span
        data-tono="exito"
        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700"
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-exito opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-exito" />
        </span>
        En línea
      </span>
    );
  }
  if (estado.tipo === 'sin_conexion') {
    return (
      <span
        data-tono="neutro"
        className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600"
      >
        <Icono nombre="cloud_off" className="!text-sm" />
        Sin conexión
        {estado.pendientes ? <span className="cifra">· {estado.pendientes}</span> : null}
      </span>
    );
  }
  if (estado.tipo === 'por_resolver') {
    return (
      <span
        data-tono="peligro"
        className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700"
      >
        <Icono nombre="sync_problem" className="!text-sm" />
        <span className="cifra">{estado.problemas}</span> por resolver
      </span>
    );
  }
  return (
    <span
      data-tono="info"
      className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700"
    >
      <Icono nombre="sync" className="!text-sm animate-spin" />
      Sincronizando <span className="cifra">{estado.pendientes}</span>
    </span>
  );
}
