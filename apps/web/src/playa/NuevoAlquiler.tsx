// T099 · M-04 Nuevo alquiler (RF-010): solo motos disponibles; los bloques salen del snapshot de la
// jornada (nada de tarifas en el código, principio II); minutos adicionales con +5, +15 y campo
// numérico; total en vivo con `valorContratado` de @malibu/dominio; sugerencia del bloque de 60.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { useToast } from '../comun/componentes/Toast.js';
import { formatearMonto } from '../comun/formato.js';
import { CLAVE_JORNADA } from '../comun/tiempo-real.js';
import { nuevoId } from '../offline/cola.js';
import { useOperacion } from '../offline/useOperacion.js';
import { AvisoPrivacidad } from './componentes/AvisoPrivacidad.js';
import { useJornada } from './hooks/useJornada.js';
import { planesDeVenta, totalVenta } from './logica.js';

export default function NuevoAlquiler() {
  const { data: estado, isLoading } = useJornada();
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  // Mismo id en los reintentos: la API responde 200 con el servicio ya creado (idempotencia).
  const idVenta = useRef(nuevoId());
  const operar = useOperacion();
  const [motoId, setMotoId] = useState<string | null>(null);
  const [planId, setPlanId] = useState<number | null>(null);
  const [adicionales, setAdicionales] = useState(0);
  const [cliente, setCliente] = useState({ nombre: '', telefono: '', personas: 1 });
  const [error, setError] = useState<string | null>(null);

  const planes = useMemo(() => (estado ? planesDeVenta(estado.snapshot) : []), [estado]);
  const total = estado ? totalVenta(estado.snapshot, planId, adicionales) : null;
  const disponibles = estado?.motos.filter((m) => m.estado === 'disponible') ?? [];
  const moto = disponibles.find((m) => m.moto_id === motoId);
  const bloque60 = planes.find((p) => p.minutos === 60);
  const pideDatos = cliente.nombre.trim() !== '' || cliente.telefono.trim() !== '';
  const mesesPrivacidad = estado?.snapshot.parametros['clientes.meses_anonimizacion'] ?? 24;

  const vender = useMutation({
    mutationFn: () =>
      operar({
        tipo: 'servicio.crear',
        entidadId: idVenta.current,
        carga: {
          id: idVenta.current,
          moto_id: motoId,
          plan_tarifa_id: planId,
          minutos_adicionales: adicionales,
          cliente_nombre: cliente.nombre.trim() || null,
          cliente_telefono: cliente.telefono.trim() || null,
          personas: cliente.personas,
        },
      }),
    onSuccess: async (r) => {
      toast(
        r.encolada ? 'info' : 'exito',
        `Venta registrada: ${moto?.nombre ?? ''}${r.encolada ? ' (pendiente de sincronizar)' : ''}`,
      );
      // El cobro toma el servicio del estado de la jornada: se espera a que ya lo traiga.
      if (!r.encolada) await consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      navegar(`/playa/servicios/${idVenta.current}/cobro`, { replace: true });
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'No se pudo registrar la venta'),
  });

  if (isLoading) return <EsqueletoTarjetas />;
  if (!estado || estado.jornada.estado !== 'abierta') {
    return <EstadoVacio icono="event_busy" titulo="No hay una jornada abierta" />;
  }

  const sumar = (n: number) => setAdicionales((a) => Math.min(480, Math.max(0, a + n)));
  return (
    <div className="space-y-5 pb-36">
      <h1 className="text-lg font-semibold">Nuevo alquiler</h1>

      <section>
        <h2 className="text-sm font-medium text-slate-700">Moto</h2>
        {disponibles.length === 0 ? (
          <p className="mt-2 text-sm text-amber-700">No hay motos disponibles en este momento.</p>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-2">
            {disponibles.map((m) => (
              <button
                key={m.moto_id}
                type="button"
                aria-pressed={motoId === m.moto_id}
                onClick={() => setMotoId(m.moto_id)}
                className={`min-h-tactil rounded-xl border p-3 text-left ${motoId === m.moto_id ? 'border-primario bg-sky-50 ring-1 ring-primario' : 'border-slate-200 bg-white'}`}
              >
                <span className="block font-medium">{m.nombre}</span>
                <span className="flex items-center gap-1 text-xs text-slate-500">
                  <Icono nombre="local_gas_station" className="!text-sm" />
                  <span className="cifra">{m.gasolina_inicial_pct} %</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {moto ? (
          <p className="mt-2 text-xs text-slate-500">
            Motorista: {moto.motorista?.nombre ?? 'sin asignar'}
          </p>
        ) : null}
      </section>

      <section>
        <h2 className="text-sm font-medium text-slate-700">Bloque</h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {planes.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={planId === p.id}
              onClick={() => setPlanId(p.id)}
              className={`min-h-tactil rounded-xl border p-3 text-left ${planId === p.id ? 'border-primario bg-sky-50 ring-1 ring-primario' : 'border-slate-200 bg-white'}`}
            >
              <span className="block font-medium">{p.nombre}</span>
              <span className="cifra text-sm text-slate-600">
                {p.minutos} min · {formatearMonto(p.valor)}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-medium text-slate-700">Minutos adicionales</h2>
        <div className="mt-2 flex items-center gap-2">
          <Boton
            tactil
            variante="secundario"
            onClick={() => sumar(-5)}
            aria-label="Restar 5 minutos"
          >
            −5
          </Boton>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={480}
            aria-label="Minutos adicionales"
            className="cifra min-h-tactil w-24 rounded-lg border-campo text-center"
            value={adicionales}
            onChange={(e) =>
              setAdicionales(Math.min(480, Math.max(0, Math.trunc(Number(e.target.value) || 0))))
            }
          />
          <Boton tactil variante="secundario" onClick={() => sumar(5)}>
            +5
          </Boton>
          <Boton tactil variante="secundario" onClick={() => sumar(15)}>
            +15
          </Boton>
        </div>
        {total?.sugerirBloque60 && bloque60 ? (
          <button
            type="button"
            onClick={() => {
              setPlanId(bloque60.id);
              setAdicionales(0);
            }}
            className="mt-2 flex w-full items-center gap-2 rounded-lg bg-amber-50 p-3 text-left text-sm text-amber-700"
          >
            <Icono nombre="lightbulb" />
            Le sale mejor el bloque de 60 min ({formatearMonto(bloque60.valor)}). Toque para
            cambiar.
          </button>
        ) : null}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-slate-700">Cliente (opcional)</h2>
        <input
          aria-label="Nombre del cliente"
          placeholder="Nombre"
          className="min-h-tactil w-full rounded-lg border-campo"
          value={cliente.nombre}
          maxLength={120}
          onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })}
        />
        <div className="flex gap-2">
          <input
            aria-label="Teléfono del cliente"
            placeholder="Teléfono (10 dígitos)"
            inputMode="tel"
            className="min-h-tactil flex-1 rounded-lg border-campo"
            value={cliente.telefono}
            maxLength={10}
            onChange={(e) =>
              setCliente({ ...cliente, telefono: e.target.value.replace(/\D/g, '') })
            }
          />
          <select
            aria-label="Personas"
            className="min-h-tactil rounded-lg border-campo"
            value={cliente.personas}
            onChange={(e) => setCliente({ ...cliente, personas: Number(e.target.value) })}
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'persona' : 'personas'}
              </option>
            ))}
          </select>
        </div>
        {pideDatos ? <AvisoPrivacidad meses={mesesPrivacidad} /> : null}
      </section>

      <footer className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white p-3">
        {error ? (
          <p role="alert" className="mb-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-sm text-slate-600">
            Total{total ? ` · ${total.minutosContratados} min` : ''}
          </span>
          <span className="cifra text-2xl font-semibold">
            {total ? formatearMonto(total.valorContratado) : '—'}
          </span>
        </div>
        <Boton
          tactil
          className="w-full"
          disabled={!motoId || !planId || !total}
          cargando={vender.isPending}
          onClick={() => {
            setError(null);
            vender.mutate();
          }}
        >
          Continuar al cobro
        </Boton>
      </footer>
    </div>
  );
}
