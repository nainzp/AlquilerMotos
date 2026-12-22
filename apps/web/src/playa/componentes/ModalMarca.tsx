// Confirmación de salida o llegada (RF-017, RF-020), compartida por M-02, M-06 y O-03. En la salida propone el
// motorista que sigue en la rotación: se confirma con el mismo toque, se cambia o se deja por definir.
import { useId } from 'react';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import type { useMarcas } from '../hooks/useMarcas.js';
import type { Turno } from '../logica.js';

export const textoTurno = (t: Turno): string =>
  `${t.nombre} · ${t.enAgua ? 'en el agua' : 'libre'} · ${t.salidas} ${t.salidas === 1 ? 'salida' : 'salidas'}`;

export function ModalMarca({ marcas }: { marcas: ReturnType<typeof useMarcas> }) {
  const id = useId();
  return (
    <ModalConfirmacion
      abierto={marcas.pendiente !== null}
      titulo={marcas.titulo}
      resumen={marcas.resumen}
      textoConfirmar={marcas.titulo}
      cargando={marcas.cargando}
      alConfirmar={marcas.confirmar}
      alCancelar={marcas.cancelar}
    >
      {marcas.eligeMotorista ? (
        <div className="mt-4 text-sm">
          <label htmlFor={id} className="font-medium text-slate-700">
            ¿Quién atiende?
          </label>
          <select
            id={id}
            className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
            value={marcas.motoristaId ?? ''}
            onChange={(e) => marcas.elegirMotorista(e.target.value || null)}
          >
            {marcas.turnos.map((t) => (
              <option key={t.id} value={t.id}>
                {textoTurno(t)}
              </option>
            ))}
            <option value="">Por definir</option>
          </select>
        </div>
      ) : null}
    </ModalConfirmacion>
  );
}
