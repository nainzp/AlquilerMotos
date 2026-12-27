// El cliente quiere más tiempo antes de devolver la moto (15 minutos y luego otros 15): se suman al mismo contrato
// y queda el saldo por cobrar. Se usa en la playa (también sin señal) y en el detalle de la oficina.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ServicioRespuesta, SnapshotEstadoJornada } from '@malibu/contratos';
import { Boton } from '../../comun/componentes/Boton.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearMonto } from '../../comun/formato.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { useOperacion } from '../../offline/useOperacion.js';
import { nombreServicio } from '../fila.js';
import { ampliacionDe } from '../logica.js';

const OPCIONES = [15, 30, 60];

export function AmpliarTiempo({
  servicio,
  snapshot,
  alCerrar,
}: {
  servicio: ServicioRespuesta;
  snapshot: SnapshotEstadoJornada;
  alCerrar: () => void;
}) {
  const [minutos, setMinutos] = useState(15);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const consultas = useQueryClient();
  const operar = useOperacion();
  const r = ampliacionDe(snapshot, servicio, minutos);
  const ampliar = useMutation({
    mutationFn: () =>
      operar({
        tipo: 'servicio.ampliar',
        entidadId: servicio.id,
        carga: { version: servicio.version, minutos_adicionales: r!.adicionales },
        versionPrevia: servicio.version,
      }),
    onSuccess: ({ encolada }) => {
      toast(
        encolada ? 'info' : 'exito',
        `Tiempo ampliado a ${r!.total} min${encolada ? ' (pendiente de sincronizar)' : ''}. Falta cobrar ${formatearMonto(r!.diferencia)}`,
      );
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      alCerrar();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'No se pudo ampliar el tiempo'),
  });
  return (
    <HojaInferior
      abierta
      titulo="Ampliar tiempo"
      alCerrar={alCerrar}
      pie={
        <Boton
          tactil
          className="w-full"
          disabled={!r}
          cargando={ampliar.isPending}
          onClick={() => {
            setError(null);
            ampliar.mutate();
          }}
        >
          Ampliar {minutos} min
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
          {nombreServicio(servicio)} tiene contratados {servicio.minutos_contratados} min. Los
          minutos nuevos se suman al mismo contrato.
        </p>
        <div role="group" aria-label="Minutos que se suman" className="grid grid-cols-3 gap-2">
          {OPCIONES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={minutos === n}
              onClick={() => setMinutos(n)}
              className={`min-h-tactil rounded-lg border text-sm ${minutos === n ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white'}`}
            >
              +{n} min
            </button>
          ))}
        </div>
        <label className="block text-sm">
          Otra cantidad (minutos)
          <input
            inputMode="numeric"
            className="cifra mt-1 block min-h-tactil w-full rounded-lg border-campo"
            value={minutos || ''}
            maxLength={3}
            onChange={(e) => setMinutos(Number(e.target.value.replace(/\D/g, '')))}
          />
        </label>
        {r ? (
          <dl className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-sm">
            <dt className="text-slate-600">Tiempo contratado</dt>
            <dd className="cifra text-right font-semibold">{r.total} min</dd>
            <dt className="text-slate-600">Valor que se suma</dt>
            <dd className="cifra text-right font-semibold">{formatearMonto(r.diferencia)}</dd>
          </dl>
        ) : (
          <p className="text-sm text-amber-700">
            Escriba al menos 1 minuto. El plan admite hasta 480 minutos adicionales.
          </p>
        )}
      </div>
    </HojaInferior>
  );
}
