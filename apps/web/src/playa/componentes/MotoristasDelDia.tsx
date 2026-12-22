// RF-007 · Motoristas que trabajan hoy: el orden de la rotación con las salidas de cada uno y, para el jefe de
// playa y el administrador, la lista que decide entre quiénes se reparte la bolsa de comisiones (RN-11).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  EmpleadoRespuesta,
  type EstadoJornadaActual,
  MotoristasJornada,
  Paginado,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { useEnLinea } from '../../comun/conexion.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { rotacion } from '../logica.js';
import { SoloConSenal } from './SinConexion.js';

/** Interruptor de un motorista (apertura y lista del día). */
export function CasillaMotorista({
  nombre,
  detalle,
  marcado,
  alCambiar,
}: {
  nombre: string;
  detalle?: string;
  marcado: boolean;
  alCambiar: (marcado: boolean) => void;
}) {
  return (
    <label className="superficie flex min-h-tactil items-center justify-between gap-3 p-4">
      <span>
        <span className="font-medium">{nombre}</span>
        {detalle ? <span className="block text-xs text-slate-500">{detalle}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="h-6 w-6 rounded border-campo text-primario"
        checked={marcado}
        onChange={(e) => alCambiar(e.target.checked)}
      />
    </label>
  );
}

const salidasDe = (n: number) => `${n} ${n === 1 ? 'salida' : 'salidas'} hoy`;

function Lista({ estado, alCerrar }: { estado: EstadoJornadaActual; alCerrar: () => void }) {
  const { tienePermiso } = useSesion();
  const enLinea = useEnLinea();
  const toast = useToast();
  const consultas = useQueryClient();
  const turnos = rotacion(estado.motoristas ?? [], estado.servicios);
  const [editando, setEditando] = useState(false);
  const [elegidos, setElegidos] = useState(() => new Set(turnos.map((t) => t.id)));
  // La versión que se estaba viendo al abrir: si otro cambió la jornada, el servidor avisa.
  const [version] = useState(estado.version);
  const [error, setError] = useState<string | null>(null);
  const empleados = useQuery({
    queryKey: ['apertura', 'motoristas'],
    enabled: editando,
    queryFn: () =>
      api.get('/empleados?cargo=motorista&estado=activos&tamano=50', {
        esquema: Paginado(EmpleadoRespuesta),
      }),
  });
  const guardar = useMutation({
    mutationFn: () =>
      api.put(
        `/jornadas/${estado.jornada.id}/motoristas`,
        { version, motoristas: [...elegidos] },
        { esquema: MotoristasJornada },
      ),
    onSuccess: () => {
      toast('exito', 'Motoristas de hoy actualizados');
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      alCerrar();
    },
    onError: (e) => {
      setError(e.message);
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
    },
  });
  const cambia = tienePermiso('M06', 'A') && estado.jornada.estado !== 'cerrada';

  return (
    <HojaInferior
      abierta
      titulo="Motoristas de hoy"
      alCerrar={alCerrar}
      pie={
        editando ? (
          <Boton
            className="w-full"
            disabled={elegidos.size === 0 || !enLinea || !empleados.data}
            cargando={guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            Guardar lista
          </Boton>
        ) : cambia ? (
          <>
            <Boton
              className="w-full"
              variante="secundario"
              icono="edit"
              disabled={!enLinea}
              onClick={() => setEditando(true)}
            >
              Agregar o quitar
            </Boton>
            <SoloConSenal accion="Cambiar la lista" />
          </>
        ) : null
      }
    >
      <div className="space-y-2">
        {error ? (
          <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        {editando ? (
          <>
            <p className="text-sm text-slate-600">
              La comisión del día se reparte en partes iguales entre los marcados. Quien ya atendió
              un alquiler no se puede quitar.
            </p>
            {empleados.isError ? (
              <p className="text-sm text-rose-700">No se pudo cargar el personal.</p>
            ) : null}
            {empleados.data?.datos.map((e) => (
              <CasillaMotorista
                key={e.id}
                nombre={e.nombre_completo}
                marcado={elegidos.has(e.id)}
                alCambiar={(si) =>
                  setElegidos((x) => {
                    const n = new Set(x);
                    if (si) n.add(e.id);
                    else n.delete(e.id);
                    return n;
                  })
                }
              />
            ))}
          </>
        ) : turnos.length === 0 ? (
          <p className="text-sm text-slate-600">Todavía no hay motoristas en la lista de hoy.</p>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              En orden de turno: primero los libres que llevan más tiempo esperando.
            </p>
            <ol className="superficie divide-y divide-slate-100">
              {turnos.map((t, i) => (
                <li key={t.id} className="flex items-center gap-3 p-3 text-sm">
                  <span className="cifra w-5 text-slate-500">{i + 1}</span>
                  <span className="flex-1">
                    <span className="font-medium">{t.nombre}</span>
                    <span className="block text-xs text-slate-500">{salidasDe(t.salidas)}</span>
                  </span>
                  <span className={t.enAgua ? 'text-sky-700' : 'text-emerald-700'}>
                    {t.enAgua ? 'En el agua' : 'Libre'}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </HojaInferior>
  );
}

/** Botón que abre la lista, para quienes ven toda la operación. */
export function MotoristasDelDia({ estado }: { estado: EstadoJornadaActual }) {
  const { tienePermiso } = useSesion();
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Boton variante="secundario" icono="person" tactil onClick={() => setAbierta(true)}>
        Motoristas ({(estado.motoristas ?? []).length})
      </Boton>
      {abierta && tienePermiso('M06', 'L') ? (
        <Lista estado={estado} alCerrar={() => setAbierta(false)} />
      ) : null}
    </>
  );
}
