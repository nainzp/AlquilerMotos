// Confirmación de salida o llegada (RF-017, RF-020), compartida por M-02, M-06 y O-03. En la salida se elige la
// moto y, si va un menor de edad, el motorista que lo acompaña.
import { useId } from 'react';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import type { useMarcas } from '../hooks/useMarcas.js';
import { nombreServicio } from '../fila.js';

export function ModalMarca({ marcas }: { marcas: ReturnType<typeof useMarcas> }) {
  const id = useId();
  const { pendiente, servicio: s } = marcas;
  const esSalida = pendiente?.tipo === 'salida';
  return (
    <ModalConfirmacion
      abierto={pendiente !== null}
      titulo={marcas.titulo}
      resumen={marcas.resumen}
      textoConfirmar={marcas.textoConfirmar}
      cargando={marcas.cargando}
      deshabilitado={marcas.faltaMoto}
      alConfirmar={marcas.confirmar}
      alCancelar={marcas.cancelar}
    >
      {esSalida && s ? (
        <div className="mt-4 space-y-4 text-sm">
          {marcas.fila.length > 1 ? (
            <label className="block font-medium text-slate-700">
              Turno
              <select
                className="mt-1 block min-h-tactil w-full rounded-lg border-campo font-normal"
                value={s.id}
                onChange={(e) => marcas.elegirTurno(e.target.value)}
              >
                {marcas.fila.map((x, i) => (
                  <option key={x.id} value={x.id}>
                    {i + 1}. {nombreServicio(x)} · {x.minutos_contratados} min
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div role="group" aria-labelledby={id}>
            <p id={id} className="font-medium text-slate-700">
              ¿En cuál moto sale?
            </p>
            {marcas.motos.length === 0 ? (
              <p className="mt-1 text-amber-700">No hay motos disponibles en este momento.</p>
            ) : (
              <div className="mt-1 grid max-h-56 grid-cols-2 gap-2 overflow-y-auto">
                {marcas.motos.map((m) => {
                  const elegida = pendiente.motoId === m.moto_id;
                  return (
                    <button
                      key={m.moto_id}
                      type="button"
                      aria-pressed={elegida}
                      onClick={() => marcas.elegir({ motoId: m.moto_id })}
                      className={`min-h-tactil rounded-lg border px-2 ${elegida ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white text-slate-700'}`}
                    >
                      {m.nombre}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {s.con_menor ? (
            <label className="block font-medium text-slate-700">
              Motorista que acompaña al menor
              <select
                className="mt-1 block min-h-tactil w-full rounded-lg border-campo font-normal"
                value={pendiente.menorId ?? ''}
                onChange={(e) => marcas.elegir({ menorId: e.target.value || null })}
              >
                <option value="">Elija el motorista</option>
                {marcas.motoristas.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
    </ModalConfirmacion>
  );
}
