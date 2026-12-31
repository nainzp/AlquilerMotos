// Corregir la moto de un alquiler que ya terminó y quedó mal marcado (RF-075). La venta y los minutos pasan a la
// moto correcta. Lo hacen el jefe de playa y el administrador, con el motivo; exige señal. Mientras el alquiler está
// en el agua se usa «Cambiar la moto».
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { LiquidacionJornada, ServicioRespuesta } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearHora, formatearMonto } from '../../comun/formato.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';

const MINIMO = 15;

export function CorregirMoto({
  servicio: s,
  alCerrar,
}: {
  servicio: ServicioRespuesta;
  alCerrar: () => void;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const [motoId, setMotoId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Las motos de la jornada del alquiler, que puede no ser la de hoy.
  const dia = useQuery({
    queryKey: ['liquidacion', s.jornada_id, null],
    queryFn: () =>
      api.get(`/jornadas/${s.jornada_id}/liquidacion`, { esquema: LiquidacionJornada }),
  });
  const motos = (dia.data?.por_moto ?? []).map((m) => m.moto).filter((m) => m.id !== s.moto?.id);
  const nueva = motos.find((m) => m.id === motoId);
  const guardar = useMutation({
    mutationFn: () =>
      api.patch(
        `/servicios/${s.id}/moto`,
        { version: s.version, moto_id: motoId, motivo: motivo.trim() },
        { esquema: ServicioRespuesta },
      ),
    onSuccess: () => {
      toast('exito', `El alquiler pasó de ${s.moto?.nombre} a ${nueva?.nombre}`);
      for (const clave of [['servicios'], ['liquidacion'], CLAVE_JORNADA])
        void consultas.invalidateQueries({ queryKey: clave });
      alCerrar();
    },
    onError: (e) => {
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      setError(e.message);
    },
  });
  return (
    <HojaInferior
      abierta
      titulo="Corregir la moto"
      alCerrar={alCerrar}
      conCambios={motoId !== ''}
      pie={
        <Boton
          tactil
          className="w-full"
          disabled={!nueva || motivo.trim().length < MINIMO}
          cargando={guardar.isPending}
          onClick={() => {
            setError(null);
            guardar.mutate();
          }}
        >
          {nueva ? `Pasar a ${nueva.nombre}` : 'Corregir la moto'}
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
          Este alquiler quedó en {s.moto?.nombre}
          {s.salida_en ? `, de las ${formatearHora(s.salida_en)}` : ''}
          {s.llegada_en ? ` a las ${formatearHora(s.llegada_en)}` : ''}, por{' '}
          {formatearMonto(s.valor_total)}. Su venta y sus minutos pasan a la moto que elija; las
          horas y los pagos no cambian.
        </p>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Moto correcta</p>
          {dia.isLoading ? (
            <EsqueletoFilas />
          ) : dia.isError ? (
            <p role="alert" className="text-sm text-rose-700">
              {dia.error.message}
            </p>
          ) : motos.length === 0 ? (
            <p className="text-sm text-amber-700">No hay otra moto en esta jornada.</p>
          ) : (
            <div role="group" aria-label="Moto correcta" className="grid grid-cols-2 gap-2">
              {motos.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={motoId === m.id}
                  onClick={() => setMotoId(m.id)}
                  className={`min-h-tactil rounded-lg border px-2 text-sm ${motoId === m.id ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white'}`}
                >
                  {m.nombre}
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="block text-sm">
          Motivo
          <textarea
            rows={3}
            maxLength={500}
            className="mt-1 block w-full rounded-lg border-campo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <span className="text-xs text-slate-500">
            Mínimo {MINIMO} caracteres; queda en la auditoría.
          </span>
        </label>
      </div>
    </HojaInferior>
  );
}
