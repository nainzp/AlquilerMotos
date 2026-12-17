// T060 · Layout del dueño (SRS 7.6): consulta de solo lectura, encabezado con marca, nombre y salida.
import type { ReactNode } from 'react';
import { Campana } from '../comun/componentes/Campana.js';
import { Icono } from '../comun/componentes/Icono.js';
import { Avatar } from '../comun/componentes/Perfil.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';

export function LayoutDueno({ children }: { children: ReactNode }) {
  const yo = useYo();
  const { salir } = useSesion();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primario to-cian text-white">
            <Icono nombre="sailing" />
          </div>
          <div className="flex-1 leading-tight">
            <p className="text-sm font-semibold text-slate-900">Malibú Sky</p>
            <p className="text-xs text-slate-500">Mis motos</p>
          </div>
          <Campana />
          <Avatar nombre={yo.nombre} />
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
