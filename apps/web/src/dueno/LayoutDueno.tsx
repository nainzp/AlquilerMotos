// T060 · Layout del dueño (SRS 7.6): consulta de solo lectura, encabezado con marca, nombre y salida.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Campana } from '../comun/componentes/Campana.js';
import { Icono } from '../comun/componentes/Icono.js';
import { Avatar } from '../comun/componentes/Perfil.js';
import { LogoEmpresa, nombreEmpresa, useEmpresa } from '../comun/empresa.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';

export function LayoutDueno({ children }: { children: ReactNode }) {
  const yo = useYo();
  const empresa = useEmpresa();
  const { salir } = useSesion();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <LogoEmpresa empresa={empresa} />
          <div className="flex-1 leading-tight">
            <p className="text-sm font-semibold text-slate-900">{nombreEmpresa(empresa)}</p>
            <p className="text-xs text-slate-500">Mis motos</p>
          </div>
          <Campana />
          <Avatar nombre={yo.nombre} />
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
      <main className="mx-auto max-w-5xl p-4">{children}</main>
    </div>
  );
}
