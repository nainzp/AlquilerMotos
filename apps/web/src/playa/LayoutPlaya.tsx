// T060 · Layout de la playa (SRS 7.3, RNF-12): encabezado compacto con conexión, pendientes y campana;
// barra inferior de 4 pestañas (Playa, Servicios, Registrar, Mi día) y «Más» en hoja inferior con alto
// contraste y cierre de sesión. Pensado para < 640 px; entre 640 y 1023 px las tarjetas van en 2 columnas.
import { type ReactNode, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { HojaInferior } from '../comun/componentes/HojaInferior.js';
import { Icono } from '../comun/componentes/Icono.js';
import { type EstadoConexion, IndicadorConexion } from '../comun/componentes/IndicadorConexion.js';
import { NOMBRE_ROL } from '../comun/componentes/Perfil.js';
import { altoContrasteGuardado, aplicarAltoContraste, useEnLinea } from '../comun/conexion.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';

export const PESTANAS_PLAYA = [
  { etiqueta: 'Playa', icono: 'beach_access', ruta: '/playa', fin: true },
  { etiqueta: 'Servicios', icono: 'receipt_long', ruta: '/playa/servicios', fin: false },
  { etiqueta: 'Registrar', icono: 'add_circle', ruta: '/playa/registrar', fin: false },
  { etiqueta: 'Mi día', icono: 'today', ruta: '/playa/mi-dia', fin: false },
] as const;

export function LayoutPlaya({
  children,
  pendientes = 0,
}: {
  children: ReactNode;
  pendientes?: number;
}) {
  const yo = useYo();
  const { salir } = useSesion();
  const enLinea = useEnLinea();
  const [mas, setMas] = useState(false);
  const [contraste, setContraste] = useState(altoContrasteGuardado);
  const conexion: EstadoConexion = !enLinea
    ? { tipo: 'sin_conexion' }
    : pendientes > 0
      ? { tipo: 'sincronizando', pendientes }
      : { tipo: 'en_linea' };

  const pestana =
    'flex min-h-tactil flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium';
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-primario to-cian text-white">
          <Icono nombre="sailing" className="!text-lg" />
        </div>
        <span className="flex-1 truncate text-sm font-semibold text-slate-900">Malibú Sky</span>
        <IndicadorConexion estado={conexion} />
        <button
          type="button"
          aria-label="Notificaciones"
          className="flex min-h-tactil min-w-[48px] items-center justify-center rounded-lg text-slate-600"
        >
          <Icono nombre="notifications" />
        </button>
      </header>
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
        <button type="button" onClick={() => setMas(true)} className={`${pestana} text-slate-500`}>
          <Icono nombre="more_horiz" />
          Más
        </button>
      </nav>
      <HojaInferior abierta={mas} titulo="Más" alCerrar={() => setMas(false)}>
        <div className="space-y-2">
          <div className="superficie p-4">
            <p className="font-medium text-slate-900">{yo.nombre}</p>
            <p className="text-sm text-slate-500">{NOMBRE_ROL[yo.rol]}</p>
          </div>
          <label className="superficie flex min-h-tactil items-center justify-between p-4">
            <span className="flex items-center gap-2 text-slate-700">
              <Icono nombre="contrast" />
              Alto contraste
            </span>
            <input
              type="checkbox"
              role="switch"
              className="h-6 w-6 rounded border-slate-300 text-primario"
              checked={contraste}
              onChange={(e) => {
                setContraste(e.target.checked);
                aplicarAltoContraste(e.target.checked);
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => void salir()}
            className="superficie flex min-h-tactil w-full items-center gap-2 p-4 text-left text-rose-700"
          >
            <Icono nombre="logout" />
            Cerrar sesión
          </button>
        </div>
      </HojaInferior>
    </div>
  );
}
