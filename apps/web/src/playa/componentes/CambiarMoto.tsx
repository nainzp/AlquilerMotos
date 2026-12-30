// Cambiar la moto de un alquiler que ya salió (RF-072), por ejemplo por una falla mecánica. Se puede hasta que
// se registra la llegada, también sin señal. El tiempo contratado sigue corriendo con la moto nueva.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ServicioRespuesta } from '@malibu/contratos';
import { Boton } from '../../comun/componentes/Boton.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { nuevoId } from '../../offline/cola.js';
import { useOperacion } from '../../offline/useOperacion.js';
import { motosLibres, nombreServicio } from '../fila.js';
import { useJornada } from '../hooks/useJornada.js';

export function CambiarMoto({
  servicio,
  alCerrar,
}: {
  servicio: ServicioRespuesta;
  alCerrar: () => void;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const operar = useOperacion();
  const { data: estado } = useJornada();
  // El mismo identificador en cada reintento: el servidor no repite el cambio.
  const [id] = useState(nuevoId);
  const [motoId, setMotoId] = useState('');
  const [motivoId, setMotivoId] = useState('');
  const [aMantenimiento, setAMantenimiento] = useState(false);
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const libres = motosLibres(estado?.motos ?? []);
  const motivos = estado?.motivos_cambio_moto ?? [];
  const nueva = libres.find((m) => m.moto_id === motoId);
  const anterior = nombreServicio(servicio);
  const cambiar = useMutation({
    mutationFn: () =>
      operar({
        tipo: 'servicio.cambiar_moto',
        entidadId: servicio.id,
        carga: {
          id,
          version: servicio.version,
          moto_id: motoId,
          motivo_id: Number(motivoId),
          nota: nota.trim() || null,
          a_mantenimiento: aMantenimiento,
        },
        versionPrevia: servicio.version,
      }),
    onSuccess: ({ encolada }) => {
      toast(
        encolada ? 'info' : 'exito',
        `${anterior} cambió a ${nueva?.nombre ?? 'la otra moto'}${encolada ? ' (pendiente de sincronizar)' : ''}`,
      );
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      alCerrar();
    },
    onError: (e) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      setError(e.message);
    },
  });
  return (
    <HojaInferior
      abierta
      titulo="Cambiar la moto"
      alCerrar={alCerrar}
      conCambios={motoId !== ''}
      pie={
        <Boton
          tactil
          className="w-full"
          disabled={!nueva || !motivoId}
          cargando={cambiar.isPending}
          onClick={() => {
            setError(null);
            cambiar.mutate();
          }}
        >
          {nueva ? `Cambiar a ${nueva.nombre}` : 'Cambiar la moto'}
        </Boton>
      }
    >
      <div className="space-y-4 p-4">
        {error ? (
          <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        <p className="text-sm text-slate-600">
          {anterior} está en el agua. El tiempo contratado sigue corriendo con la moto nueva.
        </p>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Moto nueva</p>
          {libres.length === 0 ? (
            <p className="text-sm text-amber-700">No hay otra moto disponible ahora.</p>
          ) : (
            <div role="group" aria-label="Moto nueva" className="grid grid-cols-2 gap-2">
              {libres.map((m) => (
                <button
                  key={m.moto_id}
                  type="button"
                  aria-pressed={motoId === m.moto_id}
                  onClick={() => setMotoId(m.moto_id)}
                  className={`min-h-tactil rounded-lg border px-2 text-sm ${motoId === m.moto_id ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white'}`}
                >
                  {m.nombre}
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="block text-sm font-semibold">
          Razón del cambio
          <select
            className="mt-1 block min-h-tactil w-full rounded-lg border-campo font-normal"
            value={motivoId}
            onChange={(e) => {
              setMotivoId(e.target.value);
              setAMantenimiento(
                motivos.find((m) => String(m.id) === e.target.value)?.a_mantenimiento ?? false,
              );
            }}
          >
            <option value="">Elija la razón</option>
            {motivos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-tactil cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 rounded border-campo"
            checked={aMantenimiento}
            onChange={(e) => setAMantenimiento(e.target.checked)}
          />
          Dejar {anterior} en mantenimiento, sin ofrecerla para otra salida
        </label>
        <label className="block text-sm">
          Anotación (opcional)
          <textarea
            rows={3}
            maxLength={300}
            className="mt-1 block w-full rounded-lg border-campo"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </label>
      </div>
    </HojaInferior>
  );
}
