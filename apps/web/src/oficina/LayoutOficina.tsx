// T059 · Layout de la oficina (SRS 7.2, RNF-12): sidebar fijo de 260 px con la navegación filtrada por
// la matriz, encabezado de h-14 con breadcrumb, pill de jornada, campana y perfil. Entre 640 y 1023 px
// el sidebar se colapsa en un panel que se abre con el botón de menú.
import { type ReactNode, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Campana } from '../comun/componentes/Campana.js';
import { Icono } from '../comun/componentes/Icono.js';
import { IndicadorConexion } from '../comun/componentes/IndicadorConexion.js';
import { Avatar, NOMBRE_ROL } from '../comun/componentes/Perfil.js';
import { useEnLinea } from '../comun/conexion.js';
import { LogoEmpresa, nombreEmpresa, useEmpresa } from '../comun/empresa.js';
import { formatearFecha } from '../comun/formato.js';
import { regresoAlCierre } from '../comun/resolucion/reglas.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';
import { puedeEntrar } from '../comun/sesion/experiencias.js';
import { entradaActiva, menuVisible } from './menu.js';

export const VERSION = import.meta.env.VITE_VERSION ?? '0.1.0';

function Marca() {
  const empresa = useEmpresa();
  return (
    <div className="flex items-center gap-3 px-5 py-5">
      <LogoEmpresa empresa={empresa} />
      <div className="min-w-0">
        <p className="truncate font-semibold text-slate-900">{nombreEmpresa(empresa)}</p>
        <p className="text-xs text-slate-500">Gestión de alquileres</p>
      </div>
    </div>
  );
}

export function LayoutOficina({
  children,
  jornada,
}: {
  children: ReactNode;
  jornada?: string | null;
}) {
  const yo = useYo();
  const { salir } = useSesion();
  const enLinea = useEnLinea();
  const { pathname, search } = useLocation();
  const regreso = regresoAlCierre(search);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const activa = entradaActiva(pathname);

  const navegacion = (
    <nav aria-label="Principal" className="flex-1 overflow-y-auto pb-4">
      {menuVisible(yo).map((g) => (
        <div key={g.titulo} className="mt-4">
          <p className="px-5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {g.titulo}
          </p>
          <ul>
            {g.entradas.map((e) => (
              <li key={e.ruta}>
                <NavLink
                  to={e.ruta}
                  end={e.ruta === '/admin'}
                  onClick={() => setMenuAbierto(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-5 py-2 text-sm ${isActive ? 'border-r-2 border-primario bg-cielo/20 font-semibold text-primario' : 'text-slate-600 hover:bg-slate-50'}`
                  }
                >
                  <Icono nombre={e.icono} />
                  {e.etiqueta}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  const lateral = (
    <>
      <Marca />
      {navegacion}
      {puedeEntrar(yo.rol, 'playa') ? (
        <Link
          to="/playa"
          className="flex items-center gap-3 border-t border-slate-100 px-5 py-3 text-sm text-slate-600 hover:bg-slate-50"
        >
          <Icono nombre="beach_access" />
          Ir a la playa
        </Link>
      ) : null}
      <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
        <span>v{VERSION}</span>
        <IndicadorConexion estado={enLinea ? { tipo: 'en_linea' } : { tipo: 'sin_conexion' }} />
      </div>
    </>
  );

  return (
    <div className="min-h-dvh lg:pl-[260px]">
      <aside className="fixed inset-y-0 left-0 hidden w-sidebar flex-col border-r border-slate-200 bg-white lg:flex">
        {lateral}
      </aside>
      {menuAbierto ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Cerrar menú"
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setMenuAbierto(false)}
          />
          <aside className="relative flex h-full w-sidebar flex-col bg-white shadow-xl">
            {lateral}
          </aside>
        </div>
      ) : null}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:px-6">
        <button
          type="button"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          aria-label="Abrir menú"
          onClick={() => setMenuAbierto(true)}
        >
          <Icono nombre="menu" />
        </button>
        <nav aria-label="Ubicación" className="min-w-0 flex-1 truncate text-sm text-slate-500">
          {activa ? (
            <>
              {activa.grupo} <span aria-hidden>/</span>{' '}
              <span className="font-medium text-slate-900">{activa.entrada.etiqueta}</span>
            </>
          ) : null}
        </nav>
        {jornada ? (
          <span className="hidden items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-exito opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-exito" />
            </span>
            {jornada}
          </span>
        ) : null}
        <Campana />
        <div className="flex items-center gap-2">
          <Avatar nombre={yo.nombre} />
          <div className="hidden text-sm leading-tight md:block">
            <p className="font-medium text-slate-900">{yo.nombre}</p>
            <p className="text-xs text-slate-500">{NOMBRE_ROL[yo.rol]}</p>
          </div>
          <Link
            to="/cambiar-clave"
            aria-label="Cambiar contraseña"
            title="Cambiar contraseña"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <Icono nombre="lock" />
          </Link>
          <button
            type="button"
            aria-label="Cerrar sesión"
            onClick={() => void salir()}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <Icono nombre="logout" />
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 lg:p-6">
        {regreso ? (
          <Link
            to={regreso.ruta}
            className="mb-4 flex items-center gap-2 rounded-lg bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-100"
          >
            <Icono nombre="arrow_back" className="!text-base" />
            Volver al cierre del {formatearFecha(regreso.fecha)}
          </Link>
        ) : null}
        {children}
      </main>
    </div>
  );
}
