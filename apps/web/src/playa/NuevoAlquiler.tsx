// T099 · M-04 Nuevo alquiler (RF-010): solo motos disponibles; los bloques salen del snapshot de la
// jornada (nada de tarifas en el código, principio II); minutos adicionales con +5, +15 y campo
// numérico; total en vivo con `valorContratado` de @malibu/dominio; sugerencia del bloque de 60. Luego, el
// contrato con los datos y las firmas: la venta y el contrato se guardan juntos.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { useToast } from '../comun/componentes/Toast.js';
import { formatearMonto } from '../comun/formato.js';
import { CLAVE_JORNADA } from '../comun/tiempo-real.js';
import { nuevoId } from '../offline/cola.js';
import { reloj } from '../offline/reloj.js';
import { useOperacion } from '../offline/useOperacion.js';
import { useEmpresa } from '../comun/empresa.js';
import { AvisoPrivacidad } from './componentes/AvisoPrivacidad.js';
import { FormularioContrato } from './componentes/FormularioContrato.js';
import {
  type ContratoForm,
  contratoVacio,
  cuerpoContrato,
  pideContrato,
  problemaContrato,
  sinFirmas,
  tieneFirmas,
} from './contrato.js';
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
  const [contrato, setContrato] = useState<ContratoForm>(contratoVacio);
  const [paso, setPaso] = useState<'venta' | 'contrato'>('venta');
  const [intento, setIntento] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo que se firma es esta moto, este tiempo y este valor: si cambian, se firma otra vez.
  const alCambiarVenta = () => setContrato((c) => (tieneFirmas(c) ? sinFirmas(c) : c));

  const planes = useMemo(() => (estado ? planesDeVenta(estado.snapshot) : []), [estado]);
  const total = estado ? totalVenta(estado.snapshot, planId, adicionales) : null;
  const disponibles = estado?.motos.filter((m) => m.estado === 'disponible') ?? [];
  const moto = disponibles.find((m) => m.moto_id === motoId);
  const bloque60 = planes.find((p) => p.minutos === 60);
  const plantilla = estado?.contrato_plantilla ?? null;
  const conContrato = estado ? pideContrato(estado.snapshot, plantilla) : false;
  const problema = conContrato && plantilla ? problemaContrato(contrato, plantilla.id) : null;
  const pideDatos = cliente.nombre.trim() !== '' || cliente.telefono.trim() !== '';
  const mesesPrivacidad = estado?.snapshot.parametros['clientes.meses_anonimizacion'] ?? 24;
  const empresa = useEmpresa();
  const responsablePrivacidad = {
    razonSocial: empresa?.razon_social || empresa?.nombre_comercial,
    nit: empresa?.nit,
    contacto: empresa?.contacto_datos || empresa?.correo,
  };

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
          ...(conContrato && plantilla
            ? { contrato: cuerpoContrato(contrato, plantilla.id, reloj.ahoraCorregido()) }
            : {
                cliente_nombre: cliente.nombre.trim() || null,
                cliente_telefono: cliente.telefono.trim() || null,
                personas: cliente.personas,
              }),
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

  const sumar = (n: number) => {
    alCambiarVenta();
    setAdicionales((a) => Math.min(480, Math.max(0, a + n)));
  };
  if (paso === 'contrato' && plantilla && moto && total) {
    return (
      <div className="space-y-5 pb-36">
        <header className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Volver a la venta"
            className="flex min-h-tactil min-w-12 items-center justify-center rounded-lg text-slate-600"
            onClick={() => setPaso('venta')}
          >
            <Icono nombre="arrow_back" />
          </button>
          <h1 className="text-lg font-semibold">Contrato</h1>
        </header>
        <FormularioContrato
          valor={contrato}
          plantilla={plantilla}
          alCambiar={setContrato}
          resumen={
            <section className="superficie p-4" aria-label="Resumen de la venta">
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Moto</dt>
                  <dd className="font-semibold">{moto.nombre}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Tiempo</dt>
                  <dd className="cifra font-semibold">{total.minutosContratados} min</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Valor</dt>
                  <dd className="cifra font-semibold">{formatearMonto(total.valorContratado)}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                El tiempo total queda en el contrato al devolver la moto.
              </p>
            </section>
          }
          aviso={
            <AvisoPrivacidad
              meses={mesesPrivacidad}
              responsable={responsablePrivacidad}
              conContrato
            />
          }
        />
        <footer className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white p-3">
          {error || (intento && problema) ? (
            <p
              role="alert"
              className={`mb-2 text-sm ${error ? 'text-rose-700' : 'text-amber-700'}`}
            >
              {error ?? problema}
            </p>
          ) : null}
          <Boton
            tactil
            className="w-full"
            cargando={vender.isPending}
            onClick={() => {
              setIntento(true);
              setError(null);
              if (!problema) vender.mutate();
            }}
          >
            Guardar contrato y cobrar
          </Boton>
        </footer>
      </div>
    );
  }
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
                onClick={() => {
                  if (motoId !== m.moto_id) alCambiarVenta();
                  setMotoId(m.moto_id);
                }}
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
              onClick={() => {
                if (planId !== p.id) alCambiarVenta();
                setPlanId(p.id);
              }}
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
            onChange={(e) => {
              alCambiarVenta();
              setAdicionales(Math.min(480, Math.max(0, Math.trunc(Number(e.target.value) || 0))));
            }}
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
              alCambiarVenta();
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

      {conContrato ? null : (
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
          {pideDatos ? (
            <AvisoPrivacidad meses={mesesPrivacidad} responsable={responsablePrivacidad} />
          ) : null}
        </section>
      )}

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
        {conContrato && !plantilla ? (
          <p role="alert" className="mb-2 text-sm text-amber-700">
            Falta el texto del contrato en este celular: conéctese un momento para cargarlo.
          </p>
        ) : null}
        <Boton
          tactil
          className="w-full"
          disabled={!moto || !planId || !total || (conContrato && !plantilla)}
          cargando={vender.isPending}
          onClick={() => {
            setError(null);
            if (!conContrato) return vender.mutate();
            setPaso('contrato');
            window.scrollTo(0, 0);
          }}
        >
          {conContrato ? 'Continuar al contrato' : 'Continuar al cobro'}
        </Boton>
      </footer>
    </div>
  );
}
