// Pestaña «Registrar» de la playa: accesos a M-07 Tanqueo, M-08 Gasto y M-09 Novedad según el rol.
import { useNavigate } from 'react-router-dom';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { useSesion, useYo } from '../comun/sesion/ContextoSesion.js';

/** Roles que registran tanqueos según el contrato (la matriz también da C de M10 a la secretaria). */
export const REGISTRAN_TANQUEOS = ['planillero', 'jefe_playa', 'administrador'] as const;

export default function Registrar() {
  const navegar = useNavigate();
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const accesos = [
    {
      ruta: 'tanqueo',
      icono: 'local_gas_station',
      titulo: 'Tanqueo',
      detalle: 'Galones al precio fijo y foto del recibo',
      visible: (REGISTRAN_TANQUEOS as readonly string[]).includes(yo.rol),
    },
    {
      ruta: 'gasto',
      icono: 'receipt',
      titulo: 'Gasto',
      detalle: 'Almuerzo, otros gastos de playa e insumos',
      visible: tienePermiso('M11', 'C'),
    },
    {
      ruta: 'novedad',
      icono: 'report',
      titulo: 'Novedad',
      detalle: 'Daño, incidente o exceso, con fotos',
      visible: tienePermiso('M12', 'C'),
    },
  ].filter((a) => a.visible);
  if (accesos.length === 0) {
    return <EstadoVacio icono="lock" titulo="Su rol no registra en playa" />;
  }
  return (
    <div className="space-y-2">
      <h1 className="px-1 text-lg font-semibold text-slate-900">Registrar</h1>
      {accesos.map((a) => (
        <button
          key={a.ruta}
          type="button"
          onClick={() => navegar(`/playa/registrar/${a.ruta}`)}
          className="superficie flex min-h-tactil w-full items-center gap-3 p-4 text-left"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-primario">
            <Icono nombre={a.icono} />
          </span>
          <span className="flex-1">
            <span className="block font-medium text-slate-900">{a.titulo}</span>
            <span className="block text-sm text-slate-500">{a.detalle}</span>
          </span>
          <Icono nombre="chevron_right" className="text-slate-400" />
        </button>
      ))}
    </div>
  );
}
