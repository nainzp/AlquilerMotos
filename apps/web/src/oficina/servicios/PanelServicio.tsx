// T102 · O-05 Detalle del servicio (SRS 7.4): panel lateral con línea de tiempo, pagos, novedades y
// auditoría, y las acciones según el rol: cobrar, corregir hora, cambiar plan o moto y anular (con
// motivo y, si el rol no anula, autorización de un administrador). Igual para anular un pago.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  type MedioPagoBreve,
  PagoRespuesta,
  ResultadoPago,
  ServicioDetalle,
  ServicioRespuesta,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import {
  AUTORIZACION_VACIA,
  type Autorizacion,
  autorizacionCompleta,
  CamposAutorizacion,
  cuerpoAutorizacion,
} from '../../comun/componentes/CamposAutorizacion.js';
import { useCierreProtegido, useFondo } from '../../comun/componentes/cierre.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { ContratoServicio } from '../../comun/contrato/ContratoServicio.js';
import { formatearFecha, formatearHora, formatearMonto } from '../../comun/formato.js';
import { RegistrarDevolucion } from '../../comun/resolucion/RegistrarDevolucion.js';
import { porDevolver } from '../../comun/resolucion/reglas.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { QuienAtiende } from '../../playa/componentes/QuienAtiende.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { CorregirHoras } from '../../playa/DetalleServicio.js';
import { useJornada } from '../../playa/hooks/useJornada.js';
import { AmpliarTiempo } from '../../playa/componentes/AmpliarTiempo.js';
import { EditarAcompanantes } from '../../playa/componentes/EditarAcompanantes.js';
import { RetirarDeLaFila, retirable } from '../../playa/componentes/RetirarDeLaFila.js';
import { nombreServicio, totalDe } from '../../playa/fila.js';
import { CorregirMoto } from '../../playa/componentes/CorregirMoto.js';
import { CambiarMoto } from '../../playa/componentes/CambiarMoto.js';
import { CamposCobro } from '../../playa/componentes/CamposCobro.js';
import {
  decisionExceso,
  ExcesoSinCobro,
  NotasServicio,
  TEXTO_DECISION,
} from '../../playa/componentes/ExcesoSinCobro.js';
import {
  CobroParcial,
  cuadrar,
  cuerpoPago,
  enviarLineas,
  fechaNegocio,
  type LineaCobro,
  lineaCobro,
  problemasCobro,
} from '../../playa/logica.js';

export const TEXTO_ESTADO: Record<ServicioRespuesta['estado'], string> = {
  vendido: 'Vendido',
  pagado: 'Pagado',
  en_agua: 'En el agua',
  finalizado: 'Finalizado',
  liquidado: 'Liquidado',
  anulado: 'Anulado',
};

const HITO: Record<
  ServicioDetalle['linea_tiempo'][number]['tipo'],
  { texto: string; icono: string }
> = {
  venta: { texto: 'Venta', icono: 'shopping_cart' },
  pago: { texto: 'Pago', icono: 'payments' },
  devolucion: { texto: 'Devolución', icono: 'undo' },
  pago_anulado: { texto: 'Pago anulado', icono: 'money_off' },
  salida: { texto: 'Salida', icono: 'directions_boat' },
  llegada: { texto: 'Llegada', icono: 'anchor' },
  cambio_moto: { texto: 'Cambio de moto', icono: 'swap_horiz' },
  anulacion: { texto: 'Anulación', icono: 'block' },
};

/** Cuerpo de una anulación: motivo y, si el rol no anula por sí mismo, la autorización del ADM. */
export function cuerpoAnulacion(
  motivo: string,
  autorizacion: Autorizacion | null,
  version?: number,
) {
  return {
    ...(version !== undefined ? { version } : {}),
    motivo: motivo.trim(),
    ...(autorizacion ? { autorizacion: cuerpoAutorizacion(autorizacion) } : {}),
  };
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Modal de anulación (RF-014): motivo de 15 a 500 caracteres y, si hace falta, usuario y contraseña del ADM. */
function ModalAnulacion({
  titulo,
  resumen,
  pideAutorizacion,
  cargando,
  error,
  alConfirmar,
  alCancelar,
}: {
  titulo: string;
  resumen: string;
  pideAutorizacion: boolean;
  cargando: boolean;
  error: string | null;
  alConfirmar: (motivo: string, autorizacion: Autorizacion | null) => void;
  alCancelar: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [autorizacion, setAutorizacion] = useState(AUTORIZACION_VACIA);
  const valido =
    motivo.trim().length >= 15 && (!pideAutorizacion || autorizacionCompleta(autorizacion));
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
      >
        <h2 className="text-lg font-semibold">{titulo}</h2>
        <p className="mt-2 text-sm text-slate-600">{resumen}</p>
        {error ? (
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        <label className="mt-4 block text-sm">
          <span className="font-medium text-slate-700">Motivo</span>
          <textarea
            rows={3}
            maxLength={500}
            className="mt-1 w-full rounded-lg border-campo text-sm"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <span className="text-xs text-slate-500">Mínimo 15 caracteres.</span>
        </label>
        {pideAutorizacion ? (
          <div className="mt-3">
            <CamposAutorizacion
              titulo="Autorización del administrador"
              de="del administrador"
              valor={autorizacion}
              alCambiar={setAutorizacion}
            />
          </div>
        ) : null}
        <div className="mt-6 flex justify-end gap-2">
          <Boton variante="secundario" onClick={alCancelar}>
            Cancelar
          </Boton>
          <Boton
            variante="peligro"
            disabled={!valido}
            cargando={cargando}
            onClick={() => alConfirmar(motivo, pideAutorizacion ? autorizacion : null)}
          >
            Anular
          </Boton>
        </div>
      </div>
    </div>
  );
}

function FormularioCobro({
  servicio,
  medios,
  alTerminar,
  alCobrar,
}: {
  servicio: ServicioDetalle;
  medios: readonly MedioPagoBreve[];
  alTerminar: () => void;
  alCobrar?: (() => void) | undefined;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  // El identificador de cada pago se conserva entre reintentos: el servidor no lo repite.
  const [lineas, setLineas] = useState<LineaCobro[]>([]);
  const primero = medios[0]?.id;
  useEffect(() => {
    if (primero !== undefined)
      setLineas((ls) => (ls.length > 0 ? ls : cuadrar(servicio.saldo, [lineaCobro(primero)])));
  }, [primero, servicio.saldo]);
  const problemas = problemasCobro(servicio.saldo, lineas, medios);
  const invalidar = () => {
    void consultas.invalidateQueries({ queryKey: ['servicios'] });
    void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
  };
  const cobrar = useMutation({
    mutationFn: () =>
      enviarLineas(lineas, medios, (l, medio) =>
        api.post('/pagos', cuerpoPago(servicio, l, medio), { esquema: ResultadoPago }),
      ),
    onSuccess: (hechas) => {
      toast('exito', hechas.length > 1 ? 'Pagos registrados' : 'Pago registrado');
      invalidar();
      alTerminar();
      alCobrar?.();
    },
    onError: (e) => {
      invalidar();
      if (e instanceof CobroParcial) {
        const quedan = lineas.filter((l) => !e.registradas.includes(l.clave));
        setLineas(quedan.map((l) => ({ ...l, manual: quedan.length > 1 })));
      }
      toast('error', e.message);
    },
  });
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3">
      <CamposCobro
        saldo={servicio.saldo}
        lineas={lineas}
        medios={medios}
        ocupado={cobrar.isPending || cobrar.isSuccess}
        alCambiar={setLineas}
      />
      {problemas[0] ? <p className="text-sm text-amber-700">{problemas[0]}</p> : null}
      <div className="flex justify-end gap-2">
        <Boton variante="secundario" onClick={alTerminar}>
          Cancelar
        </Boton>
        <Boton
          cargando={cobrar.isPending}
          disabled={lineas.length === 0 || problemas.length > 0}
          onClick={() => cobrar.mutate()}
        >
          Registrar pago
        </Boton>
      </div>
    </div>
  );
}

function CambioPlan({
  servicio,
  alTerminar,
}: {
  servicio: ServicioDetalle;
  alTerminar: () => void;
}) {
  const { data: estado } = useJornada();
  const toast = useToast();
  const consultas = useQueryClient();
  const [planId, setPlanId] = useState(servicio.plan.id);
  const [motoId, setMotoId] = useState(servicio.moto?.id ?? '');
  const [adicionales, setAdicionales] = useState(servicio.minutos_adicionales);
  const guardar = useMutation({
    mutationFn: () => {
      const cuerpo: Record<string, unknown> = { version: servicio.version };
      if (planId !== servicio.plan.id) cuerpo.plan_tarifa_id = planId;
      if (motoId && motoId !== servicio.moto?.id) cuerpo.moto_id = motoId;
      if (adicionales !== servicio.minutos_adicionales) cuerpo.minutos_adicionales = adicionales;
      return api.patch(`/servicios/${servicio.id}`, cuerpo, { esquema: ServicioRespuesta });
    },
    onSuccess: () => {
      toast('exito', 'Servicio actualizado');
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      alTerminar();
    },
    onError: (e) => toast('error', e instanceof Error ? e.message : 'No se pudo actualizar'),
  });
  if (!estado || estado.jornada.id !== servicio.jornada_id) {
    return (
      <p className="text-sm text-slate-500">Solo se cambian servicios de la jornada en curso.</p>
    );
  }
  const motos = estado.motos.filter(
    (m) => m.estado === 'disponible' || m.moto_id === servicio.moto?.id,
  );
  const sinCambios =
    planId === servicio.plan.id &&
    motoId === (servicio.moto?.id ?? '') &&
    adicionales === servicio.minutos_adicionales;
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
      <label className="block">
        Plan
        <select
          className="mt-1 block w-full rounded-lg border-campo text-sm"
          value={planId}
          onChange={(e) => setPlanId(Number(e.target.value))}
        >
          {estado.snapshot.planes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} · {p.minutos} min · {formatearMonto(p.valor)}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Minutos adicionales
        <input
          type="number"
          min={0}
          max={480}
          className="cifra mt-1 block w-full rounded-lg border-campo text-sm"
          value={adicionales}
          onChange={(e) =>
            setAdicionales(Math.min(480, Math.max(0, Math.trunc(Number(e.target.value) || 0))))
          }
        />
      </label>
      <label className="block">
        Moto
        <select
          className="mt-1 block w-full rounded-lg border-campo text-sm"
          value={motoId}
          onChange={(e) => setMotoId(e.target.value)}
        >
          {servicio.moto ? null : <option value="">Se elige al marcar la salida</option>}
          {motos.map((m) => (
            <option key={m.moto_id} value={m.moto_id}>
              {m.nombre}
            </option>
          ))}
        </select>
      </label>
      <div className="flex justify-end gap-2">
        <Boton variante="secundario" onClick={alTerminar}>
          Cancelar
        </Boton>
        <Boton disabled={sinCambios} cargando={guardar.isPending} onClick={() => guardar.mutate()}>
          Guardar
        </Boton>
      </div>
    </div>
  );
}

type Anulando = { tipo: 'servicio' } | { tipo: 'pago'; pago: PagoRespuesta };

export function PanelServicio({
  id,
  alCerrar,
  alSaldar,
}: {
  id: string;
  alCerrar: () => void;
  /** El saldo quedó en $0 desde este panel. */
  alSaldar?: (() => void) | undefined;
}) {
  const { tienePermiso } = useSesion();
  const toast = useToast();
  const consultas = useQueryClient();
  const { data: estado } = useJornada();
  const [accion, setAccion] = useState<
    | 'cobrar'
    | 'plan'
    | 'horas'
    | 'ampliar'
    | 'acompanantes'
    | 'retirar'
    | 'moto'
    | 'corregir-moto'
    | 'exceso'
    | 'devolver'
    | null
  >(null);
  const [anulando, setAnulando] = useState<Anulando | null>(null);
  const [errorAnulacion, setErrorAnulacion] = useState<string | null>(null);
  const consulta = useQuery({
    queryKey: ['servicios', 'detalle', id],
    queryFn: () => api.get(`/servicios/${id}`, { esquema: ServicioDetalle }),
  });
  const cierre = useCierreProtegido<HTMLElement>({
    activo: true,
    alCerrar,
    formulario: accion ?? '',
  });
  // Consultando se cierra con un clic afuera; con un formulario abierto, no.
  const fondo = useFondo(() => {
    if (accion === null && !anulando) alCerrar();
  });

  const anular = useMutation({
    mutationFn: ({
      motivo,
      autorizacion,
    }: {
      motivo: string;
      autorizacion: Autorizacion | null;
    }): Promise<unknown> =>
      anulando?.tipo === 'pago'
        ? api.post(`/pagos/${anulando.pago.id}/anular`, cuerpoAnulacion(motivo, autorizacion), {
            esquema: PagoRespuesta,
          })
        : api.post(
            `/servicios/${id}/anular`,
            cuerpoAnulacion(motivo, autorizacion, consulta.data!.version),
            {
              esquema: ServicioRespuesta,
            },
          ),
    onSuccess: () => {
      toast('exito', anulando?.tipo === 'pago' ? 'Pago anulado' : 'Servicio anulado');
      setAnulando(null);
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
    },
    onError: (e) => setErrorAnulacion(e instanceof Error ? e.message : 'No se pudo anular'),
  });

  const s = consulta.data;
  const abierto = s && !['anulado', 'liquidado'].includes(s.estado);
  const conSaldo = s && Number(s.saldo) > 0;
  const devolver = s ? porDevolver(s) : null;
  const decision = s ? decisionExceso(s) : null;
  const medios = estado?.medios_pago ?? [];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" {...fondo}>
      <aside
        ref={cierre.raiz}
        onChangeCapture={cierre.alCambiar}
        role="dialog"
        aria-modal="true"
        aria-label="Detalle del servicio"
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">
              {s ? `${nombreServicio(s)} · ${s.plan.nombre}` : 'Servicio'}
            </h2>
            {s ? (
              <p className="text-xs text-slate-500">
                {formatearFecha(s.creado_en)} {formatearHora(s.creado_en)} ·{' '}
                {s.moto || s.estado === 'anulado' ? '' : 'En la fila · '}
                {TEXTO_ESTADO[s.estado]}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={cierre.intentar}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <Icono nombre="close" />
          </button>
        </header>
        {consulta.isError ? (
          <div className="space-y-3 p-5 text-sm">
            <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-700">
              {consulta.error instanceof Error
                ? consulta.error.message
                : 'No se pudo cargar el detalle del servicio'}
            </p>
            <Boton variante="secundario" onClick={() => void consulta.refetch()}>
              Reintentar
            </Boton>
          </div>
        ) : !s ? (
          <div className="p-5">
            <EsqueletoFilas />
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <dl className="grid grid-cols-3 gap-3 text-sm">
              {[
                ['Salida', s.salida_en ? formatearHora(s.salida_en) : '—'],
                ['Llegada', s.llegada_en ? formatearHora(s.llegada_en) : '—'],
                ['Contratados', `${s.minutos_contratados} min`],
                ['Tiempo de uso', s.minutos_reales !== null ? `${s.minutos_reales} min` : '—'],
                [
                  'Exceso',
                  s.exceso_exonerado
                    ? `${s.minutos_exonerados} min sin cobro`
                    : `${s.minutos_exceso} min`,
                ],
                ...(s.dron
                  ? [
                      ['Alquiler', formatearMonto(s.valor_total)],
                      ['Dron', formatearMonto(s.dron.valor)],
                    ]
                  : []),
                ['Total', formatearMonto(totalDe(s))],
                ['Pagado', formatearMonto(s.pagado)],
                ['Saldo', formatearMonto(s.saldo)],
              ].map(([r, v]) => (
                <div key={r}>
                  <dt className="text-xs text-slate-500">{r}</dt>
                  <dd className="cifra font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <NotasServicio servicio={s} />
            <QuienAtiende servicio={s} />
            {s.vendedor || s.cliente_nombre ? (
              <p className="text-sm text-slate-600">
                {[
                  s.vendedor ? `Vendedor: ${s.vendedor.nombre}` : null,
                  s.cliente_nombre ? `Cliente: ${s.cliente_nombre}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
            {s.anulado_motivo ? (
              <p className="rounded-lg bg-slate-100 p-2 text-sm">Anulado: {s.anulado_motivo}</p>
            ) : null}

            {abierto ? (
              <div className="flex flex-wrap gap-2">
                {conSaldo && tienePermiso('M08', 'C') ? (
                  <Boton variante="secundario" icono="payments" onClick={() => setAccion('cobrar')}>
                    Cobrar
                  </Boton>
                ) : null}
                {devolver && (tienePermiso('M08', 'N') || tienePermiso('M08', 'C')) ? (
                  <Boton icono="undo" onClick={() => setAccion('devolver')}>
                    Registrar devolución
                  </Boton>
                ) : null}
                {tienePermiso('M07', 'C') &&
                estado?.jornada.id === s.jornada_id &&
                ['vendido', 'pagado', 'en_agua'].includes(s.estado) ? (
                  <Boton
                    variante="secundario"
                    icono="more_time"
                    onClick={() => setAccion('ampliar')}
                  >
                    Ampliar tiempo
                  </Boton>
                ) : null}
                {s.estado === 'en_agua' &&
                estado?.jornada.id === s.jornada_id &&
                (tienePermiso('M09', 'C') || tienePermiso('M09', 'A')) ? (
                  <Boton variante="secundario" icono="swap_horiz" onClick={() => setAccion('moto')}>
                    Cambiar la moto
                  </Boton>
                ) : null}
                {decision && tienePermiso('M09', 'A') ? (
                  <Boton
                    variante="secundario"
                    icono={decision === 'descartar' ? 'money_off' : 'payments'}
                    onClick={() => setAccion('exceso')}
                  >
                    {TEXTO_DECISION[decision]}
                  </Boton>
                ) : null}
                {s.contrato_numero !== null &&
                tienePermiso('M07', 'C') &&
                estado?.jornada.id === s.jornada_id &&
                ['vendido', 'pagado', 'en_agua'].includes(s.estado) ? (
                  <Boton
                    variante="secundario"
                    icono="person_add"
                    onClick={() => setAccion('acompanantes')}
                  >
                    Cambiar acompañantes
                  </Boton>
                ) : null}
                {retirable(s) && tienePermiso('M07', 'C') ? (
                  <Boton variante="secundario" icono="close" onClick={() => setAccion('retirar')}>
                    Retirar de la fila
                  </Boton>
                ) : null}
                {tienePermiso('M09', 'A') && (s.salida_en || s.llegada_en) ? (
                  <Boton
                    variante="secundario"
                    icono="edit_calendar"
                    onClick={() => setAccion('horas')}
                  >
                    Corregir hora
                  </Boton>
                ) : null}
                {tienePermiso('M09', 'A') && s.estado === 'finalizado' ? (
                  <Boton
                    variante="secundario"
                    icono="swap_horiz"
                    onClick={() => setAccion('corregir-moto')}
                  >
                    Corregir la moto
                  </Boton>
                ) : null}
                {tienePermiso('M07', 'A') && ['vendido', 'pagado'].includes(s.estado) ? (
                  <Boton variante="secundario" icono="swap_horiz" onClick={() => setAccion('plan')}>
                    Cambiar plan o moto
                  </Boton>
                ) : null}
                {s.estado !== 'en_agua' &&
                (tienePermiso('M07', 'N') || tienePermiso('M07', 'C')) ? (
                  <Boton
                    variante="peligro"
                    icono="block"
                    onClick={() => {
                      setErrorAnulacion(null);
                      setAnulando({ tipo: 'servicio' });
                    }}
                  >
                    Anular
                  </Boton>
                ) : null}
              </div>
            ) : null}
            {devolver ? (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                El cliente pagó{' '}
                <span className="cifra font-semibold">{formatearMonto(devolver)}</span> de más.
                Entréguele el dinero y use «Registrar devolución».
              </p>
            ) : null}
            {s.jornada_id === estado?.jornada.id &&
            ['vendido', 'pagado', 'en_agua'].includes(s.estado) ? (
              <p className="text-sm text-slate-600">
                La salida y la llegada se marcan en{' '}
                <Link to="/admin/operacion" className="font-semibold text-primario underline">
                  Operación en vivo
                </Link>
                .
              </p>
            ) : null}
            {accion === 'cobrar' ? (
              <FormularioCobro
                servicio={s}
                medios={medios}
                alTerminar={() => setAccion(null)}
                alCobrar={alSaldar}
              />
            ) : null}
            {accion === 'devolver' ? (
              <RegistrarDevolucion
                servicioId={s.id}
                alCerrar={() => setAccion(null)}
                alGuardar={alSaldar}
              />
            ) : null}
            {accion === 'ampliar' && estado ? (
              <AmpliarTiempo
                servicio={s}
                snapshot={estado.snapshot}
                alCerrar={() => setAccion(null)}
              />
            ) : null}
            {accion === 'moto' && s.estado === 'en_agua' ? (
              <CambiarMoto servicio={s} alCerrar={() => setAccion(null)} />
            ) : null}
            {accion === 'corregir-moto' && s.estado === 'finalizado' ? (
              <CorregirMoto servicio={s} alCerrar={() => setAccion(null)} />
            ) : null}
            {accion === 'exceso' ? (
              <ExcesoSinCobro servicio={s} alCerrar={() => setAccion(null)} />
            ) : null}
            {accion === 'acompanantes' ? (
              <EditarAcompanantes servicio={s} alCerrar={() => setAccion(null)} />
            ) : null}
            {accion === 'retirar' ? (
              <RetirarDeLaFila servicio={s} alCerrar={() => setAccion(null)} />
            ) : null}
            {accion === 'plan' ? (
              <CambioPlan servicio={s} alTerminar={() => setAccion(null)} />
            ) : null}
            {accion === 'horas' ? (
              <CorregirHoras
                servicio={s}
                fecha={fechaNegocio(s.salida_en ?? s.creado_en)}
                alCerrar={() => {
                  setAccion(null);
                  void consultas.invalidateQueries({ queryKey: ['servicios'] });
                }}
              />
            ) : null}

            {s.contrato_numero !== null && tienePermiso('M07', 'C') ? (
              <Seccion titulo="Contrato">
                <ContratoServicio servicioId={s.id} version={s.version} />
              </Seccion>
            ) : null}

            <Seccion titulo="Línea de tiempo">
              <ol className="space-y-2">
                {s.linea_tiempo.map((h, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <Icono nombre={HITO[h.tipo].icono} className="!text-lg text-primario" />
                    <span className="cifra w-12 text-slate-500">{formatearHora(h.en)}</span>
                    <span>
                      {HITO[h.tipo].texto}
                      {h.detalle ? <span className="text-slate-500"> · {h.detalle}</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
            </Seccion>

            <Seccion titulo="Pagos">
              {s.pagos.length === 0 ? (
                <p className="text-sm text-slate-500">Sin pagos.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {s.pagos.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                      <span className={p.anulado ? 'text-slate-500 line-through' : ''}>
                        {Number(p.valor) < 0 ? 'Devolución · ' : ''}
                        {p.medio_pago.nombre}
                        {p.concepto === 'dron' ? ' · dron' : ''}
                        {p.referencia ? ` · ${p.referencia}` : ''} ·{' '}
                        {formatearHora(p.registrado_en)}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="text-right">
                          <span className="cifra font-semibold">{formatearMonto(p.valor)}</span>
                          {Number(p.recargo) > 0 ? (
                            <span className="block text-xs text-slate-500">
                              + recargo {formatearMonto(p.recargo)}
                            </span>
                          ) : null}
                        </span>
                        {!p.anulado &&
                        abierto &&
                        tienePermiso('M08', 'L') &&
                        (tienePermiso('M08', 'N') || tienePermiso('M08', 'C')) ? (
                          <button
                            type="button"
                            aria-label="Anular pago"
                            className="rounded p-1 text-rose-600 hover:bg-rose-50"
                            onClick={() => {
                              setErrorAnulacion(null);
                              setAnulando({ tipo: 'pago', pago: p });
                            }}
                          >
                            <Icono nombre="money_off" className="!text-lg" />
                          </button>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Seccion>

            <Seccion titulo="Novedades">
              {s.novedades.length === 0 ? (
                <p className="text-sm text-slate-500">Sin novedades.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {s.novedades.map((n) => (
                    <li key={n.id}>
                      {n.tipo} · {n.estado}: {n.descripcion}
                    </li>
                  ))}
                </ul>
              )}
            </Seccion>

            <Seccion titulo="Auditoría">
              <ul className="space-y-1 text-xs text-slate-600">
                {s.auditoria.map((a, i) => (
                  <li key={i}>
                    <span className="cifra">
                      {formatearFecha(a.en)} {formatearHora(a.en)}
                    </span>{' '}
                    · {a.usuario ?? 'Sistema'} ·{' '}
                    {a.campos.join(', ') || (a.accion === 'I' ? 'creación' : '—')}
                    {a.motivo ? ` · «${a.motivo}»` : ''}
                  </li>
                ))}
              </ul>
            </Seccion>
          </div>
        )}
      </aside>
      {anulando && s ? (
        <div>
          <ModalAnulacion
            titulo={anulando.tipo === 'pago' ? 'Anular pago' : 'Anular servicio'}
            resumen={
              anulando.tipo === 'pago'
                ? Number(anulando.pago.valor) < 0
                  ? `Se anula la devolución de ${formatearMonto(anulando.pago.valor.replace('-', ''))} por ${anulando.pago.medio_pago.nombre}. El dinero vuelve a contar en la caja y queda otra vez por devolver.`
                  : `Se anula el pago de ${formatearMonto(anulando.pago.valor)} en ${anulando.pago.medio_pago.nombre}. Si queda saldo, el servicio vuelve a «vendido».`
                : `Se anula el servicio de ${nombreServicio(s)} y sus pagos. Si se recibió dinero, se registra la devolución como novedad.`
            }
            pideAutorizacion={!tienePermiso(anulando.tipo === 'pago' ? 'M08' : 'M07', 'N')}
            cargando={anular.isPending}
            error={errorAnulacion}
            alConfirmar={(motivo, autorizacion) => anular.mutate({ motivo, autorizacion })}
            alCancelar={() => setAnulando(null)}
          />
        </div>
      ) : null}
      {cierre.modal}
    </div>
  );
}
