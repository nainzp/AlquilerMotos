// No cobrar los minutos adicionales de un alquiler que ya volvió (RF-073), o volver a cobrarlos. Lo decide el
// jefe de playa o el administrador, siempre con una nota; exige señal porque puede dejar una devolución.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ServicioRespuesta } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearHora, formatearMonto } from '../../comun/formato.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { nombreServicio } from '../fila.js';

const MINIMO = 15;

/** Qué se puede decidir sobre el exceso de este servicio; `null` si no hay nada que decidir. */
export function decisionExceso(
  s: Pick<ServicioRespuesta, 'estado' | 'minutos_exceso' | 'exceso_exonerado'>,
): 'descartar' | 'cobrar' | null {
  if (s.estado !== 'finalizado') return null;
  if (s.exceso_exonerado) return 'cobrar';
  return s.minutos_exceso > 0 ? 'descartar' : null;
}

export const TEXTO_DECISION = {
  descartar: 'No cobrar el exceso',
  cobrar: 'Volver a cobrar el exceso',
} as const;

export function ExcesoSinCobro({
  servicio,
  alCerrar,
  alGuardar,
}: {
  servicio: ServicioRespuesta;
  alCerrar: () => void;
  alGuardar?: (s: ServicioRespuesta) => void;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cobrar = servicio.exceso_exonerado;
  const guardar = useMutation({
    mutationFn: () =>
      api.patch(
        `/servicios/${servicio.id}/exceso`,
        { version: servicio.version, cobrar, motivo: motivo.trim() },
        { esquema: ServicioRespuesta },
      ),
    onSuccess: (s) => {
      toast(
        'exito',
        cobrar
          ? `El exceso se vuelve a cobrar: ${formatearMonto(s.valor_exceso)}`
          : `Los ${s.minutos_exonerados} min de más no se cobran`,
      );
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      alCerrar();
      alGuardar?.(s);
    },
    onError: (e) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      setError(e.message);
    },
  });
  return (
    <HojaInferior
      abierta
      titulo={TEXTO_DECISION[cobrar ? 'cobrar' : 'descartar']}
      alCerrar={alCerrar}
      pie={
        <Boton
          tactil
          className="w-full"
          disabled={motivo.trim().length < MINIMO}
          cargando={guardar.isPending}
          onClick={() => {
            setError(null);
            guardar.mutate();
          }}
        >
          {TEXTO_DECISION[cobrar ? 'cobrar' : 'descartar']}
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
          {cobrar
            ? `${nombreServicio(servicio)} tiene ${servicio.minutos_exonerados} min de más sin cobrar. Al guardar, quedan otra vez en el saldo.`
            : `${nombreServicio(servicio)} volvió con ${servicio.minutos_exceso} min de más, por ${formatearMonto(servicio.valor_exceso)}. Al guardar, el cliente no los paga y el tiempo real queda registrado.`}
        </p>
        <label className="block text-sm">
          {cobrar ? 'Por qué se vuelve a cobrar' : 'Por qué no se cobra'}
          <textarea
            autoFocus
            rows={3}
            maxLength={500}
            className="mt-1 block w-full rounded-lg border-campo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <span className="text-xs text-slate-500">
            Mínimo {MINIMO} caracteres; queda en el cierre y en la auditoría.
          </span>
        </label>
      </div>
    </HojaInferior>
  );
}

/** Cambios de moto y exceso sin cobro de un servicio, para el detalle. */
export function NotasServicio({ servicio: s }: { servicio: ServicioRespuesta }) {
  const cambios = s.cambios_moto ?? [];
  if (cambios.length === 0 && !s.exceso_exonerado) return null;
  return (
    <ul className="space-y-1 rounded-lg bg-slate-100 p-3 text-sm text-slate-700">
      {cambios.map((c) => (
        <li key={c.id}>
          <span className="cifra">{formatearHora(c.en)}</span> · Cambio de moto: {c.anterior.nombre}{' '}
          → {c.nueva.nombre} · {c.motivo}
          {c.nota ? ` · ${c.nota}` : ''}
        </li>
      ))}
      {s.exceso_exonerado ? (
        <li>
          {s.minutos_exonerados} min de más sin cobrar
          {s.exoneracion_motivo ? ` · ${s.exoneracion_motivo}` : ''}
        </li>
      ) : null}
    </ul>
  );
}
