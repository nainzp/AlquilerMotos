// Quién atendió un alquiler: lo definen o corrigen el jefe de playa y el administrador después de la salida
// (M-06 y O-05). Con la bolsa común no cambia el pago; queda en la auditoría.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ServicioRespuesta } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { useEnLinea } from '../../comun/conexion.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { useJornada } from '../hooks/useJornada.js';
import { rotacion } from '../logica.js';
import { textoTurno } from './ModalMarca.js';

function Elegir({ servicio, alCerrar }: { servicio: ServicioRespuesta; alCerrar: () => void }) {
  const { data: estado } = useJornada();
  const toast = useToast();
  const consultas = useQueryClient();
  const [elegido, setElegido] = useState(servicio.motorista?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const guardar = useMutation({
    mutationFn: () =>
      api.patch(
        `/servicios/${servicio.id}/motorista`,
        { version: servicio.version, motorista_id: elegido || null },
        { esquema: ServicioRespuesta },
      ),
    onSuccess: () => {
      toast('exito', 'Motorista actualizado');
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      alCerrar();
    },
    onError: (e) => setError(e.message),
  });
  return (
    <HojaInferior
      abierta
      titulo="¿Quién atendió?"
      alCerrar={alCerrar}
      pie={
        <Boton
          className="w-full"
          disabled={elegido === (servicio.motorista?.id ?? '')}
          cargando={guardar.isPending}
          onClick={() => guardar.mutate()}
        >
          Guardar
        </Boton>
      }
    >
      {error ? (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      <label className="block text-sm">
        Motorista
        <select
          className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
          value={elegido}
          onChange={(e) => setElegido(e.target.value)}
        >
          <option value="">Por definir</option>
          {rotacion(estado?.motoristas ?? [], estado?.servicios ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {textoTurno(t)}
            </option>
          ))}
        </select>
      </label>
    </HojaInferior>
  );
}

export function QuienAtiende({
  servicio,
  pendiente = false,
}: {
  servicio: ServicioRespuesta;
  /** Con operaciones en la cola, primero se envían: el cambio exige la versión del servidor. */
  pendiente?: boolean;
}) {
  const { tienePermiso } = useSesion();
  const enLinea = useEnLinea();
  const { data: estado } = useJornada();
  const [abierto, setAbierto] = useState(false);
  const cambia =
    tienePermiso('M09', 'A') &&
    estado?.jornada.id === servicio.jornada_id &&
    estado.jornada.estado === 'abierta' &&
    servicio.salida_en !== null &&
    !['anulado', 'liquidado'].includes(servicio.estado);
  return (
    <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
      <span>Motorista: {servicio.motorista?.nombre ?? 'por definir'}</span>
      {cambia ? (
        <Boton
          variante="secundario"
          tactil
          disabled={!enLinea || pendiente}
          onClick={() => setAbierto(true)}
        >
          {servicio.motorista ? 'Cambiar' : 'Definir'}
        </Boton>
      ) : null}
      {abierto ? <Elegir servicio={servicio} alCerrar={() => setAbierto(false)} /> : null}
    </div>
  );
}
