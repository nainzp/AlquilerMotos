// T100 · M-05 Cobro (RF-012, RF-013): total y saldo grandes; un botón por medio de pago; en efectivo,
// «Recibido» y «Cambio»; en los demás, referencia obligatoria y foto opcional del comprobante;
// «Agregar otro medio» para pagos mixtos y «Confirmar cobro». Cada línea es un POST /pagos idempotente.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import type { MedioPagoBreve } from '@malibu/contratos';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { Icono } from '../comun/componentes/Icono.js';
import { useToast } from '../comun/componentes/Toast.js';
import { formatearMonto } from '../comun/formato.js';
import { CLAVE_JORNADA } from '../comun/tiempo-real.js';
import { nuevoId } from '../offline/cola.js';
import { useOperacion } from '../offline/useOperacion.js';
import { AvisoRecargo } from './componentes/AvisoRecargo.js';
import { useSubirFoto } from './componentes/Formularios.js';
import { nombreServicio, totalDe } from './fila.js';
import { useJornada } from './hooks/useJornada.js';
import { useServicio } from './hooks/useServicio.js';
import {
  cambioDe,
  cuerpoPago,
  type LineaCobro,
  problemasCobro,
  recargoDePago,
  saldoRestante,
} from './logica.js';

const lineaNueva = (medio: MedioPagoBreve | undefined, valor: string): LineaCobro => ({
  clave: nuevoId(),
  medioId: medio?.id ?? null,
  valor,
  referencia: '',
  recibido: '',
  comprobanteId: null,
});

/** Lo que paga el cliente en esa línea, con el recargo del medio si lo tiene. */
const aCobrar = (l: LineaCobro, medio: MedioPagoBreve | undefined) =>
  recargoDePago(l.valor, medio)?.total ?? l.valor;

/** Monto decimal de la API → texto para el campo («80000»). */
const paraCampo = (monto: string) => String(Math.max(0, Math.round(Number(monto))));

export default function Cobro() {
  const { id = '' } = useParams();
  const [parametros] = useSearchParams();
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  const { data: estado } = useJornada();
  const { servicio: s, cargando } = useServicio(id);
  const operar = useOperacion();
  const foto = useSubirFoto('comprobante_pago', s?.jornada_id);
  const medios = estado?.medios_pago ?? [];
  const [lineas, setLineas] = useState<LineaCobro[] | null>(null);
  const claveInicial = useRef<{ servicioId: string; clave: string } | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const efectivo = medios.find((m) => m.es_efectivo);
  const servicioId = s?.id;
  const saldoInicial = s?.saldo;
  const primerMedioId = efectivo?.id ?? medios[0]?.id ?? null;

  // Estabiliza la primera línea una sola vez por servicio para preservar el UUID de idempotencia
  // entre re-renders y reintentos (NEG-02).
  useEffect(() => {
    if (!servicioId || saldoInicial === undefined || primerMedioId === null) return;
    if (claveInicial.current?.servicioId !== servicioId) {
      claveInicial.current = { servicioId, clave: nuevoId() };
      setLineas([
        {
          clave: claveInicial.current.clave,
          medioId: primerMedioId,
          valor: paraCampo(saldoInicial),
          referencia: '',
          recibido: '',
          comprobanteId: null,
        },
      ]);
    }
  }, [servicioId, saldoInicial, primerMedioId]);

  const actuales = lineas ?? [];

  const cobrar = useMutation({
    mutationFn: async () => {
      // Secuencial: el saldo de cada pago depende del anterior. Una línea ya enviada se reenvía con el
      // mismo id y la API responde 200 sin duplicarla.
      let encolado = false;
      let cambio: string | null = null;
      for (const [i, l] of actuales.entries()) {
        const medio = medios.find((m) => m.id === l.medioId)!;
        const r = await operar({
          tipo: 'pago.crear',
          entidadId: s!.id,
          carga: cuerpoPago(s!, l, medio),
          // Cada pago sube en uno la versión del servicio.
          versionPrevia: s!.version + i,
        });
        encolado ||= r.encolada;
        cambio = medio.es_efectivo ? cambioDe(aCobrar(l, medio), l.recibido) : null;
      }
      return { encolado, cambio };
    },
    onSuccess: ({ encolado, cambio }) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      const aviso = encolado ? 'Cobro registrado (pendiente de sincronizar)' : 'Cobro registrado';
      toast(
        encolado ? 'info' : 'exito',
        cambio && Number(cambio) > 0 ? `${aviso}. Cambio: ${formatearMonto(cambio)}` : aviso,
      );
      // El que esperaba sale ya en la moto que quedó libre; el que llegó con exceso le deja el turno al siguiente.
      const moto = parametros.get('moto');
      const destino = moto
        ? `/playa?salir=${s!.id}&moto=${moto}`
        : s!.estado === 'finalizado' && s!.moto
          ? `/playa?moto=${s!.moto.id}`
          : '/playa';
      navegar(destino, { replace: true });
    },
    onError: (e) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      setError(e instanceof Error ? e.message : 'No se pudo registrar el cobro');
    },
  });

  if (cargando || !estado) return <EsqueletoTarjetas cantidad={2} />;
  if (!s) return <EstadoVacio icono="search_off" titulo="Servicio no encontrado" />;
  // Mientras se confirma, el saldo ya baja con lo que quedó en la cola: la pantalla no cambia.
  if (Number(s.saldo) <= 0 && !cobrar.isPending && !cobrar.isSuccess) {
    return (
      <EstadoVacio
        icono="task_alt"
        titulo="Este servicio no tiene saldo pendiente"
        accion={<Boton onClick={() => navegar('/playa')}>Volver a la playa</Boton>}
      />
    );
  }

  const cambiar = (clave: string, cambio: Partial<LineaCobro>) =>
    setLineas(actuales.map((l) => (l.clave === clave ? { ...l, ...cambio } : l)));
  const restante = saldoRestante(s.saldo, actuales);
  const problemas = problemasCobro(s.saldo, actuales, medios);

  const adjuntar = async (clave: string, archivo: File | undefined) => {
    if (!archivo) return;
    setSubiendo(clave);
    const subida = await foto.subir(archivo);
    if (subida) cambiar(clave, { comprobanteId: subida.id });
    setSubiendo(null);
  };

  return (
    <div className="space-y-4 pb-40">
      <header className="superficie p-4">
        <p className="text-sm text-slate-500">
          {nombreServicio(s)} · {s.plan.nombre}
          {s.minutos_adicionales > 0 ? ` + ${s.minutos_adicionales} min` : ''}
          {s.minutos_exceso > 0 ? ` · exceso ${s.minutos_exceso} min` : ''}
        </p>
        <div className="mt-2 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">Total</p>
            <p className="cifra text-2xl font-semibold">{formatearMonto(totalDe(s))}</p>
            {s.dron ? (
              <p className="text-xs text-slate-600">
                Alquiler <span className="cifra">{formatearMonto(s.valor_total)}</span> + dron{' '}
                <span className="cifra">{formatearMonto(s.dron.valor)}</span>
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Saldo</p>
            <p className="cifra text-3xl font-bold text-primario">{formatearMonto(s.saldo)}</p>
          </div>
        </div>
      </header>

      {actuales.map((l, i) => {
        const medio = medios.find((m) => m.id === l.medioId);
        const conRecargo = recargoDePago(l.valor, medio);
        const cambio = medio?.es_efectivo ? cambioDe(aCobrar(l, medio), l.recibido) : null;
        return (
          <section key={l.clave} className="superficie space-y-3 p-4" aria-label={`Pago ${i + 1}`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Pago {i + 1}</h2>
              {actuales.length > 1 ? (
                <button
                  type="button"
                  aria-label={`Quitar pago ${i + 1}`}
                  className="rounded p-1 text-slate-500"
                  onClick={() => setLineas(actuales.filter((x) => x.clave !== l.clave))}
                >
                  <Icono nombre="close" />
                </button>
              ) : null}
            </div>
            <div
              className="grid grid-cols-2 gap-2 sm:grid-cols-3"
              role="group"
              aria-label="Medio de pago"
            >
              {medios.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={l.medioId === m.id}
                  onClick={() => cambiar(l.clave, { medioId: m.id })}
                  className={`min-h-tactil rounded-lg border px-2 text-sm ${l.medioId === m.id ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white'}`}
                >
                  {m.nombre}
                </button>
              ))}
            </div>
            <label className="block text-sm">
              Valor
              <input
                inputMode="numeric"
                className="cifra mt-1 block min-h-tactil w-full rounded-lg border-campo text-lg"
                value={l.valor}
                onChange={(e) => cambiar(l.clave, { valor: e.target.value.replace(/[^\d]/g, '') })}
              />
            </label>
            {conRecargo ? <AvisoRecargo medio={medio!} {...conRecargo} /> : null}
            {medio?.es_efectivo ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-sm">
                  Recibido
                  <input
                    inputMode="numeric"
                    className="cifra mt-1 block min-h-tactil w-full rounded-lg border-campo"
                    value={l.recibido}
                    onChange={(e) =>
                      cambiar(l.clave, { recibido: e.target.value.replace(/[^\d]/g, '') })
                    }
                  />
                </label>
                <div className="text-sm">
                  Cambio
                  <p className="cifra mt-1 flex min-h-tactil items-center text-lg font-semibold text-emerald-700">
                    {cambio ? formatearMonto(cambio) : '—'}
                  </p>
                </div>
              </div>
            ) : medio ? (
              <div className="space-y-2">
                {medio.requiere_referencia ? (
                  <label className="block text-sm">
                    Referencia
                    <input
                      className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
                      maxLength={60}
                      value={l.referencia}
                      onChange={(e) => cambiar(l.clave, { referencia: e.target.value })}
                    />
                  </label>
                ) : null}
                <label className="flex min-h-tactil cursor-pointer items-center gap-2 rounded-lg border border-dashed border-campo px-3 text-sm text-slate-600">
                  <Icono nombre={l.comprobanteId ? 'check_circle' : 'photo_camera'} />
                  {subiendo === l.clave
                    ? 'Subiendo…'
                    : l.comprobanteId
                      ? 'Comprobante adjunto'
                      : 'Foto del comprobante (opcional)'}
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => void adjuntar(l.clave, e.target.files?.[0])}
                  />
                </label>
              </div>
            ) : null}
          </section>
        );
      })}

      {restante.greaterThan(0) ? (
        <Boton
          tactil
          variante="secundario"
          icono="add"
          className="w-full"
          onClick={() =>
            setLineas([
              ...actuales,
              lineaNueva(
                medios.find((m) => !m.es_efectivo) ?? efectivo,
                paraCampo(restante.toFixed(2)),
              ),
            ])
          }
        >
          Agregar otro medio
        </Boton>
      ) : null}

      <footer className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white p-3">
        {(error ?? problemas[0]) ? (
          <p role="alert" className={`mb-2 text-sm ${error ? 'text-rose-700' : 'text-amber-700'}`}>
            {error ?? problemas[0]}
          </p>
        ) : restante.greaterThan(0) ? (
          <p className="mb-2 text-sm text-slate-600">
            Queda por cobrar <span className="cifra font-semibold">{formatearMonto(restante)}</span>
          </p>
        ) : null}
        <Boton
          tactil
          className="w-full"
          disabled={problemas.length > 0 || subiendo !== null}
          cargando={cobrar.isPending}
          onClick={() => {
            setError(null);
            cobrar.mutate();
          }}
        >
          Confirmar cobro
        </Boton>
      </footer>
    </div>
  );
}
