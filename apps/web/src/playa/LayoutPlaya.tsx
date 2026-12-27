// T060 · Layout de la playa (SRS 7.3, RNF-12): encabezado compacto con conexión, pendientes y campana;
// barra inferior de 4 pestañas (Playa, Servicios, Registrar, Mi día) y «Más» (M-12: alto contraste,
// sonido, PIN, versión y cierre de sesión). Pensado para < 640 px; entre 640 y 1023 px las tarjetas van en 2 columnas.
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { Campana } from '../comun/componentes/Campana.js';
import { Icono } from '../comun/componentes/Icono.js';
import { type EstadoConexion, IndicadorConexion } from '../comun/componentes/IndicadorConexion.js';
import { useEnLinea } from '../comun/conexion.js';
import { LogoEmpresa, nombreEmpresa, useEmpresa } from '../comun/empresa.js';
import { cercaDelLimite } from '../offline/cola.js';
import { useCola } from '../offline/SincronizacionPlaya.js';
import { useAlertas } from './hooks/useAlertas.js';
import { useJornada } from './hooks/useJornada.js';

export const PESTANAS_PLAYA = [
  { etiqueta: 'Playa', icono: 'beach_access', ruta: '/playa', fin: true },
  { etiqueta: 'Servicios', icono: 'receipt_long', ruta: '/playa/servicios', fin: false },
  { etiqueta: 'Registrar', icono: 'add_circle', ruta: '/playa/registrar', fin: false },
  { etiqueta: 'Mi día', icono: 'today', ruta: '/playa/mi-dia', fin: false },
  { etiqueta: 'Más', icono: 'more_horiz', ruta: '/playa/mas', fin: false },
] as const;

/** Los avisos del cronómetro suenan en cualquier pantalla de la playa, no solo en M-02. */
function VigilarTiempos() {
  useAlertas(useJornada().data);
  return null;
}

export function LayoutPlaya({ children }: { children: ReactNode }) {
  const enLinea = useEnLinea();
  const vista = useCola();
  const pendientes = vista.operaciones.length;
  const empresa = useEmpresa();
  const problemas = vista.operaciones.filter((o) => o.situacion !== 'pendiente').length;
  const conexion: EstadoConexion = !enLinea
    ? { tipo: 'sin_conexion', pendientes }
    : problemas > 0
      ? { tipo: 'por_resolver', problemas }
      : pendientes > 0
        ? { tipo: 'sincronizando', pendientes }
        : { tipo: 'en_linea' };

  const pestana =
    'flex min-h-tactil flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium';
  return (
    <div className="flex min-h-dvh flex-col">
      <VigilarTiempos />
      <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur">
        <LogoEmpresa empresa={empresa} tamano="sm" />
        <span className="flex-1 truncate text-sm font-semibold text-slate-900">
          {nombreEmpresa(empresa)}
        </span>
        <Link to="/playa/sincronizacion" className="flex min-h-tactil items-center">
          {/* El nombre accesible incluye el texto visible del indicador (WCAG 2.5.3). */}
          <span className="sr-only">Ver la sincronización:</span>
          <IndicadorConexion estado={conexion} />
        </Link>
        <Campana />
      </header>
      {cercaDelLimite(vista) ? (
        <p role="alert" className="bg-amber-50 px-4 py-2 text-sm text-amber-800">
          Este dispositivo tiene muchas operaciones o fotos sin enviar. Busque señal pronto.
        </p>
      ) : null}
      <main className="mx-auto w-full max-w-5xl flex-1 p-3 pb-24 sm:p-4 sm:pb-24">{children}</main>
      <nav
        aria-label="Playa"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
      >
        {PESTANAS_PLAYA.map((p) => (
          <NavLink
            key={p.ruta}
            to={p.ruta}
            end={p.fin}
            className={({ isActive }) =>
              `${pestana} ${isActive ? 'text-primario' : 'text-slate-500'}`
            }
          >
            <Icono nombre={p.icono} />
            {p.etiqueta}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
