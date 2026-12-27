// T099 · M-04 Nuevo alquiler (RF-010): la moto se elige al marcar la salida, así que se puede vender y firmar
// aunque todas estén ocupadas y dejar al cliente en la fila de espera; los bloques salen del snapshot de la
// jornada (nada de tarifas en el código, principio II); minutos adicionales con +5, +15 y campo
// numérico; total en vivo con `valorContratado` de @malibu/dominio; sugerencia del bloque de 60. Luego, el
// contrato con los datos y las firmas: la venta y el contrato se guardan juntos.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Decimal } from '@malibu/dominio';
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
import { fila, motosLibres } from './fila.js';
import { montoDigitado, planesDeVenta, totalVenta } from './logica.js';

export default function NuevoAlquiler() {
  const { data: estado, isLoading } = useJornada();
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  // Mismo id en los reintentos: la API responde 200 con el servicio ya creado (idempotencia).
  const idVenta = useRef(nuevoId());
  const operar = useOperacion();
  const [planId, setPlanId] = useState<number | null>(null);
  const [adicionales, setAdicionales] = useState(0);
  const [cliente, setCliente] = useState({ nombre: '', telefono: '', personas: 1 });
  const [contrato, setContrato] = useState<ContratoForm>(contratoVacio);
  const [paso, setPaso] = useState<'venta' | 'contrato'>('venta');
  const [intento, setIntento] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo que se firma es este tiempo y este valor: si cambian, se firma otra vez.
  const alCambiarVenta = () => setContrato((c) => (tieneFirmas(c) ? sinFirmas(c) : c));

  const planes = useMemo(() => (estado ? planesDeVenta(estado.snapshot) : []), [estado]);
  const total = estado ? totalVenta(estado.snapshot, planId, adicionales) : null;
  const espera = fila(estado?.servicios ?? []);
  // Cada turno de la fila ocupa una de las motos libres.
  const disponibles = Math.max(0, motosLibres(estado?.motos ?? []).length - espera.length);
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
    mutationFn: (reservar: boolean) =>
      operar({
        tipo: 'servicio.crear',
        entidadId: idVenta.current,
        carga: {
          id: idVenta.current,
          es_reserva: reservar || disponibles === 0,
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
    onSuccess: async (r, reservar) => {
      const que = reservar
        ? `En la fila de espera: turno ${espera.length + 1}`
        : 'Venta registrada';
      toast(
        r.encolada ? 'info' : 'exito',
        `${que}${r.encolada ? ' (pendiente de sincronizar)' : ''}`,
      );
      // El cobro toma el servicio del estado de la jornada: se espera a que ya lo traiga.
      if (!r.encolada) await consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      navegar(reservar ? '/playa' : `/playa/servicios/${idVenta.current}/cobro`, { replace: true });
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
  const valorDron = contrato.usaDron ? montoDigitado(contrato.valorDron) : null;
  const guardar = (reservar: boolean) => {
    setIntento(true);
    setError(null);
    if (!problema) vender.mutate(reservar);
  };
  const botones = (textoCobrar: string, deshabilitado = false) => (
    <div className="grid grid-cols-2 gap-2">
      <Boton
        tactil
        variante="secundario"
        icono="hourglass_top"
        disabled={deshabilitado}
        cargando={vender.isPending && vender.variables}
        onClick={() => guardar(true)}
      >
        Dejar en la fila
      </Boton>
      <Boton
        tactil
        disabled={deshabilitado}
        cargando={vender.isPending && !vender.variables}
        onClick={() => guardar(false)}
      >
        {textoCobrar}
      </Boton>
    </div>
  );
  if (paso === 'contrato' && plantilla && total) {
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
          motoristas={estado.motoristas}
          resumen={
            <section className="superficie p-4" aria-label="Resumen de la venta">
              <dl className="grid grid-cols-2 gap-3 text-sm">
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
                La moto se elige al marcar la salida, y el tiempo total queda en el contrato al
                devolverla.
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
          {valorDron ? (
            <p className="mb-2 flex items-baseline justify-between text-sm text-slate-600">
              Total con el dron
              <span className="cifra text-xl font-semibold text-slate-900">
                {formatearMonto(new Decimal(total.valorContratado).plus(valorDron).toFixed(2))}
              </span>
            </p>
          ) : null}
          {botones('Guardar y cobrar')}
        </footer>
      </div>
    );
  }
  return (
    <div className="space-y-5 pb-36">
      <h1 className="text-lg font-semibold">Nuevo alquiler</h1>

      <p
        className={`flex items-start gap-2 rounded-lg p-3 text-sm ${disponibles > 0 ? 'bg-sky-50 text-sky-800' : 'bg-amber-50 text-amber-800'}`}
      >
        <Icono nombre={disponibles > 0 ? 'info' : 'hourglass_top'} className="!text-lg" />
        <span>
          {disponibles > 0
            ? `${disponibles === 1 ? 'Hay 1 moto disponible' : `Hay ${disponibles} motos disponibles`}. La moto se elige al marcar la salida.`
            : `No hay motos disponibles: el cliente queda en la fila de espera, en el turno ${espera.length + 1}.`}
        </span>
      </p>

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
        {conContrato ? (
          <Boton
            tactil
            className="w-full"
            disabled={!total || !plantilla}
            onClick={() => {
              setError(null);
              setPaso('contrato');
              window.scrollTo(0, 0);
            }}
          >
            Continuar al contrato
          </Boton>
        ) : (
          botones('Continuar al cobro', !total)
        )}
      </footer>
    </div>
  );
}
