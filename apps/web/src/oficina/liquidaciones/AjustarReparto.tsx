// Cuánto asume cada moto de la planillera y de los almuerzos del día (RF-076). El sistema propone el reparto; aquí
// se cambia a mano antes del cierre. El total no cambia: solo se puede guardar cuando las partes lo suman.
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { LiquidacionJornada, type RepartoCosto } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearMonto } from '../../comun/formato.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import { cuadreReparto, soloPesos } from './liquidacion.js';

const COSTOS = [
  { clave: 'planillera', titulo: 'Planillera' },
  { clave: 'almuerzo', titulo: 'Almuerzos' },
] as const;
type Costo = (typeof COSTOS)[number]['clave'];
type Partes = Record<string, string>;

const partesDe = (r: RepartoCosto | null, campo: 'valor' | 'propuesto'): Partes =>
  Object.fromEntries(
    (r?.por_moto ?? [])
      .filter((p) => p.activa)
      .map((p) => [p.moto.id, String(Math.round(Number(p[campo])))]),
  );

export function AjustarReparto({
  jornadaId,
  repartos,
  alCerrar,
  alGuardar,
}: {
  jornadaId: string;
  repartos: NonNullable<LiquidacionJornada['repartos']>;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const [partes, setPartes] = useState<Record<Costo, Partes>>(() => ({
    planillera: partesDe(repartos.planillera, 'valor'),
    almuerzo: partesDe(repartos.almuerzo, 'valor'),
  }));
  const visibles = COSTOS.filter((c) => repartos[c.clave]?.por_moto.some((p) => p.activa));
  const guardar = useMutation({
    mutationFn: () =>
      api.put(
        `/jornadas/${jornadaId}/reparto-costos`,
        Object.fromEntries(
          visibles.map(({ clave }) => [
            clave,
            Object.entries(partes[clave]).map(([moto_id, v]) => ({
              moto_id,
              valor: soloPesos(v) || '0',
            })),
          ]),
        ),
        { esquema: LiquidacionJornada },
      ),
    onSuccess: () => {
      toast('exito', 'Reparto guardado');
      alGuardar();
      alCerrar();
    },
  });
  const descuadre = visibles
    .map(({ clave, titulo }) => {
      const falta = cuadreReparto(repartos[clave]!.total, Object.values(partes[clave]));
      return falta === 0
        ? null
        : `${titulo}: ${falta > 0 ? 'faltan' : 'sobran'} ${formatearMonto(Math.abs(falta))}`;
    })
    .filter((x): x is string => x !== null);
  const intentar = () => {
    if (descuadre.length === 0) guardar.mutate();
  };
  return (
    <PanelLateral
      abierto
      titulo="Ajustar el reparto entre las motos"
      alCerrar={alCerrar}
      alGuardar={intentar}
      guardando={guardar.isPending}
      error={guardar.error?.message ?? null}
    >
      <p className="text-sm text-slate-600">
        Escriba cuánto asume cada moto. El total del día no cambia: la suma debe ser igual.
      </p>
      {visibles.map(({ clave, titulo }) => {
        const r = repartos[clave]!;
        const falta = cuadreReparto(r.total, Object.values(partes[clave]));
        const cambiar = (motoId: string, valor: string) =>
          setPartes((p) => ({ ...p, [clave]: { ...p[clave], [motoId]: valor } }));
        return (
          <fieldset key={clave} className="space-y-2 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">
              {titulo}: <span className="cifra">{formatearMonto(r.total)}</span>
            </legend>
            {r.por_moto
              .filter((p) => p.activa)
              .map((p) => (
                <label key={p.moto.id} className="flex items-center justify-between gap-3 text-sm">
                  <span>
                    {p.moto.nombre}
                    <span className="block text-xs text-slate-500">
                      Propuesto {formatearMonto(p.propuesto)}
                    </span>
                  </span>
                  <input
                    inputMode="numeric"
                    aria-label={`${titulo} de ${p.moto.nombre}`}
                    className="cifra w-32 rounded-lg border-campo text-right text-sm"
                    value={partes[clave][p.moto.id] ?? ''}
                    onChange={(e) => cambiar(p.moto.id, soloPesos(e.target.value))}
                  />
                </label>
              ))}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span
                role="status"
                className={`text-sm font-medium ${falta === 0 ? 'text-emerald-700' : 'text-rose-700'}`}
              >
                {falta === 0
                  ? 'La suma es correcta'
                  : `${falta > 0 ? 'Faltan' : 'Sobran'} ${formatearMonto(Math.abs(falta))}`}
              </span>
              <Boton
                type="button"
                variante="secundario"
                aria-label={`Usar lo propuesto: ${titulo}`}
                onClick={() => setPartes((p) => ({ ...p, [clave]: partesDe(r, 'propuesto') }))}
              >
                Usar lo propuesto
              </Boton>
            </div>
          </fieldset>
        );
      })}
      {descuadre.length > 0 ? (
        <p className="text-sm text-amber-700">Para guardar, corrija {descuadre.join(' · ')}.</p>
      ) : null}
    </PanelLateral>
  );
}
