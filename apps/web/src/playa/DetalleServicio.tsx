// T101 · M-06 Moto en el agua (RF-018, RF-020, RF-022): cronómetro grande (transcurrido, contratado y
// restante); «Marcar llegada» de un toque con confirmación; resumen de minutos, exceso y valor con
// acceso al cobro y a «Reportar novedad»; corrección de horas para JP y ADM con motivo.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ServicioRespuesta } from '@malibu/contratos';
import { api } from '../comun/api/cliente.js';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { HojaInferior } from '../comun/componentes/HojaInferior.js';
import { useToast } from '../comun/componentes/Toast.js';
import { useEnLinea } from '../comun/conexion.js';
import { formatearCronometro, formatearHora, formatearMonto } from '../comun/formato.js';
import { useSesion } from '../comun/sesion/ContextoSesion.js';
import { RegistrarDevolucion } from '../comun/resolucion/RegistrarDevolucion.js';
import { porDevolver } from '../comun/resolucion/reglas.js';
import { CLAVE_JORNADA } from '../comun/tiempo-real.js';
import { ContratoServicio } from '../comun/contrato/ContratoServicio.js';
import { AmpliarTiempo } from './componentes/AmpliarTiempo.js';
import { CorregirMoto } from './componentes/CorregirMoto.js';
import { CambiarMoto } from './componentes/CambiarMoto.js';
import {
  decisionExceso,
  ExcesoSinCobro,
  NotasServicio,
  TEXTO_DECISION,
} from './componentes/ExcesoSinCobro.js';
import { ModalMarca } from './componentes/ModalMarca.js';
import { EditarAcompanantes } from './componentes/EditarAcompanantes.js';
import { QuienAtiende } from './componentes/QuienAtiende.js';
import { useCronometro } from './hooks/useCronometro.js';
import { AvisoPendiente, SoloConSenal } from './componentes/SinConexion.js';
import { RetirarDeLaFila, retirable } from './componentes/RetirarDeLaFila.js';
import { nombreServicio, totalDe } from './fila.js';
import { useJornada, useServiciosPendientes } from './hooks/useJornada.js';
import { useMarcas } from './hooks/useMarcas.js';
import { useServicio } from './hooks/useServicio.js';
import { accionDe, instanteLocal, TEXTO_ACCION } from './logica.js';

const ESTADO: Record<ServicioRespuesta['estado'], string> = {
  vendido: 'Vendido',
  pagado: 'Pagado',
  en_agua: 'En el agua',
  finalizado: 'Finalizado',
  liquidado: 'Liquidado',
  anulado: 'Anulado',
};

const TONO = { normal: 'text-slate-900', por_vencer: 'text-amber-700', vencido: 'text-rose-700' };

function Dato({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{rotulo}</dt>
      <dd className="cifra text-base font-semibold">{valor}</dd>
    </div>
  );
}

export function CorregirHoras({
  servicio,
  fecha,
  alCerrar,
}: {
  servicio: ServicioRespuesta;
  fecha: string;
  alCerrar: () => void;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const [salida, setSalida] = useState(servicio.salida_en ? formatearHora(servicio.salida_en) : '');
  const [llegada, setLlegada] = useState(
    servicio.llegada_en ? formatearHora(servicio.llegada_en) : '',
  );
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const corregir = useMutation({
    mutationFn: () => {
      const cuerpo: Record<string, unknown> = { version: servicio.version, motivo: motivo.trim() };
      if (servicio.salida_en && salida !== formatearHora(servicio.salida_en))
        cuerpo.salida_en = instanteLocal(fecha, salida);
      if (servicio.llegada_en && llegada !== formatearHora(servicio.llegada_en))
        cuerpo.llegada_en = instanteLocal(fecha, llegada);
      return api.patch(`/servicios/${servicio.id}/horas`, cuerpo, { esquema: ServicioRespuesta });
    },
    onSuccess: () => {
      toast('exito', 'Horas corregidas');
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      alCerrar();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'No se pudo corregir'),
  });
  return (
    <HojaInferior
      abierta
      titulo="Corregir horas"
      alCerrar={alCerrar}
      pie={
        <Boton
          tactil
          className="w-full"
          disabled={motivo.trim().length < 15}
          cargando={corregir.isPending}
          onClick={() => corregir.mutate()}
        >
          Guardar corrección
        </Boton>
      }
    >
      <div className="space-y-3 p-4">
        {error ? (
          <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            Salida
            <input
              type="time"
              className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
              value={salida}
              disabled={!servicio.salida_en}
              onChange={(e) => setSalida(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Llegada
            <input
              type="time"
              className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
              value={llegada}
              disabled={!servicio.llegada_en}
              onChange={(e) => setLlegada(e.target.value)}
            />
          </label>
        </div>
        <label className="block text-sm">
          Motivo
          <textarea
            rows={3}
            className="mt-1 block w-full rounded-lg border-campo"
            value={motivo}
            maxLength={500}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <span className="text-xs text-slate-500">
            Mínimo 15 caracteres; queda en la auditoría.
          </span>
        </label>
      </div>
    </HojaInferior>
  );
}

export default function DetalleServicio() {
  const { id = '' } = useParams();
  const navegar = useNavigate();
  const { tienePermiso } = useSesion();
  const { data: estado } = useJornada();
  const { servicio: s, cargando } = useServicio(id);
  const pendiente = useServiciosPendientes().has(id);
  const enLinea = useEnLinea();
  const marcas = useMarcas();
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [ampliando, setAmpliando] = useState(false);
  const [acompanantes, setAcompanantes] = useState(false);
  const [retirando, setRetirando] = useState(false);
  const [cambiando, setCambiando] = useState(false);
  const [decidiendo, setDecidiendo] = useState(false);
  const [devolviendo, setDevolviendo] = useState(false);
  const [moviendo, setMoviendo] = useState(false);
  const previos = estado?.snapshot.parametros['alerta.minutos_previos'] ?? 3;
  const crono = useCronometro(
    s?.estado === 'en_agua' ? s.salida_en : null,
    s?.minutos_contratados ?? 0,
    previos,
  );

  if (cargando) return <EsqueletoTarjetas cantidad={2} />;
  if (!s) return <EstadoVacio icono="search_off" titulo="Servicio no encontrado" />;
  const accion = accionDe(s);
  const enEspera = s.moto === null && s.estado !== 'anulado';
  const fecha = estado?.jornada.id === s.jornada_id ? estado.jornada.fecha : null;

  const ampliable =
    tienePermiso('M07', 'C') && fecha && ['vendido', 'pagado', 'en_agua'].includes(s.estado);

  const decision = fecha ? decisionExceso(s) : null;
  const devolver = porDevolver(s);

  return (
    <div className="space-y-4 pb-8">
      <header className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold">{nombreServicio(s)}</h1>
        <span className="text-sm text-slate-500">
          {enEspera ? `En la fila · ${ESTADO[s.estado]}` : ESTADO[s.estado]}
        </span>
      </header>
      {pendiente ? <AvisoPendiente /> : null}

      {crono ? (
        <section className="superficie p-5 text-center">
          <p className={`cifra text-6xl font-bold ${TONO[crono.tono]}`}>
            {crono.tono === 'vencido'
              ? `+${formatearCronometro(-crono.restanteS)}`
              : formatearCronometro(crono.transcurridoS)}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            {crono.tono === 'vencido'
              ? `Exceso de ${crono.excesoMin} min`
              : `Quedan ${formatearCronometro(crono.restanteS)}`}{' '}
            · contratados {s.minutos_contratados} min
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
            <div
              className={`h-full rounded-full ${crono.tono === 'vencido' ? 'bg-peligro' : crono.tono === 'por_vencer' ? 'bg-alerta' : 'bg-primario'}`}
              style={{ width: `${Math.round(crono.progreso * 100)}%` }}
            />
          </div>
        </section>
      ) : null}

      <dl className="superficie grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
        <Dato
          rotulo="Plan"
          valor={`${s.plan.nombre}${s.minutos_adicionales ? ` + ${s.minutos_adicionales} min` : ''}`}
        />
        <Dato rotulo="Contratados" valor={`${s.minutos_contratados} min`} />
        <Dato rotulo="Salida" valor={s.salida_en ? formatearHora(s.salida_en) : '—'} />
        <Dato rotulo="Llegada" valor={s.llegada_en ? formatearHora(s.llegada_en) : '—'} />
        <Dato
          rotulo="Minutos reales"
          valor={s.minutos_reales !== null ? `${s.minutos_reales} min` : '—'}
        />
        <Dato
          rotulo="Exceso"
          valor={
            s.exceso_exonerado
              ? `${s.minutos_exonerados} min sin cobro`
              : `${s.minutos_exceso} min · ${formatearMonto(s.valor_exceso)}`
          }
        />
        {s.dron ? (
          <>
            <Dato rotulo="Alquiler" valor={formatearMonto(s.valor_total)} />
            <Dato rotulo="Dron" valor={formatearMonto(s.dron.valor)} />
          </>
        ) : null}
        <Dato rotulo="Valor total" valor={formatearMonto(totalDe(s))} />
        <Dato rotulo="Pagado" valor={formatearMonto(s.pagado)} />
        <Dato rotulo="Saldo" valor={formatearMonto(s.saldo)} />
      </dl>
      <NotasServicio servicio={s} />
      <QuienAtiende servicio={s} pendiente={pendiente} />
      {s.salida_origen === 'revision' || s.llegada_origen === 'revision' ? (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
          La hora del dispositivo difería de la del servidor: quedó marcada para revisión.
        </p>
      ) : null}

      {s.contrato_numero !== null && tienePermiso('M07', 'C') ? (
        <section className="superficie p-4" aria-label="Contrato">
          {enLinea ? (
            <>
              <ContratoServicio servicioId={s.id} version={s.version} tactil />
              {ampliable ? (
                <Boton
                  tactil
                  variante="secundario"
                  icono="person_add"
                  className="mt-2 w-full"
                  disabled={pendiente}
                  onClick={() => setAcompanantes(true)}
                >
                  Cambiar acompañantes
                </Boton>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-slate-600">
              Contrato N.º {s.contrato_numero}. Para verlo se necesita señal.
            </p>
          )}
        </section>
      ) : null}

      <div className="flex flex-col gap-2">
        {accion === 'cobrar' && tienePermiso('M08', 'C') ? (
          <Boton tactil icono="payments" onClick={() => navegar(`/playa/servicios/${s.id}/cobro`)}>
            {TEXTO_ACCION.cobrar}
          </Boton>
        ) : (accion === 'salida' || accion === 'llegada') && tienePermiso('M09', 'C') ? (
          <Boton
            tactil
            icono={accion === 'salida' ? 'directions_boat' : 'anchor'}
            onClick={() => marcas.pedir(accion, s)}
          >
            {TEXTO_ACCION[accion]}
          </Boton>
        ) : null}
        {devolver && tienePermiso('M08', 'C') ? (
          <>
            <Boton
              tactil
              icono="undo"
              disabled={!enLinea || pendiente}
              onClick={() => setDevolviendo(true)}
            >
              Registrar devolución de {formatearMonto(devolver)}
            </Boton>
            <SoloConSenal accion="Registrar la devolución" />
          </>
        ) : null}
        {/* Hasta que se registra la llegada. */}
        {s.estado === 'en_agua' && fecha && tienePermiso('M09', 'C') ? (
          <Boton tactil variante="secundario" icono="swap_horiz" onClick={() => setCambiando(true)}>
            Cambiar la moto
          </Boton>
        ) : null}
        {decision && tienePermiso('M09', 'A') ? (
          <>
            <Boton
              tactil
              variante="secundario"
              icono={decision === 'descartar' ? 'money_off' : 'payments'}
              disabled={!enLinea || pendiente}
              onClick={() => setDecidiendo(true)}
            >
              {TEXTO_DECISION[decision]}
            </Boton>
            <SoloConSenal accion={TEXTO_DECISION[decision]} />
          </>
        ) : null}
        {ampliable ? (
          <Boton tactil variante="secundario" icono="more_time" onClick={() => setAmpliando(true)}>
            Ampliar tiempo
          </Boton>
        ) : null}
        {/* En el agua la tarjeta ofrece la llegada; lo ampliado se puede cobrar sin esperar a que vuelva. */}
        {s.estado === 'en_agua' && Number(s.saldo) > 0 && tienePermiso('M08', 'C') ? (
          <Boton
            tactil
            variante="secundario"
            icono="payments"
            onClick={() => navegar(`/playa/servicios/${s.id}/cobro`)}
          >
            {TEXTO_ACCION.cobrar}
          </Boton>
        ) : null}
        {retirable(s) && ampliable ? (
          <>
            <Boton
              tactil
              variante="secundario"
              icono="close"
              disabled={!enLinea || pendiente}
              onClick={() => setRetirando(true)}
            >
              Retirar de la fila
            </Boton>
            <SoloConSenal accion="Retirar de la fila" />
          </>
        ) : null}
        {tienePermiso('M12', 'C') && s.estado !== 'anulado' ? (
          <Boton
            tactil
            variante="secundario"
            icono="report"
            onClick={() => navegar(`/playa/registrar/novedad?servicio=${s.id}`)}
          >
            Reportar novedad
          </Boton>
        ) : null}
        {tienePermiso('M09', 'A') &&
        fecha &&
        (s.salida_en || s.llegada_en) &&
        s.estado !== 'liquidado' ? (
          <>
            <Boton
              tactil
              variante="secundario"
              icono="edit_calendar"
              // La corrección exige la versión del servidor: con operaciones en la cola, primero se envían.
              disabled={!enLinea || pendiente}
              onClick={() => setCorrigiendo(true)}
            >
              Corregir horas
            </Boton>
            <SoloConSenal accion="Corregir horas" />
          </>
        ) : null}
        {tienePermiso('M09', 'A') && fecha && s.estado === 'finalizado' ? (
          <>
            <Boton
              tactil
              variante="secundario"
              icono="swap_horiz"
              disabled={!enLinea || pendiente}
              onClick={() => setMoviendo(true)}
            >
              Corregir la moto
            </Boton>
            <SoloConSenal accion="Corregir la moto" />
          </>
        ) : null}
      </div>

      {ampliando && ampliable && estado ? (
        <AmpliarTiempo
          servicio={s}
          snapshot={estado.snapshot}
          alCerrar={() => setAmpliando(false)}
        />
      ) : null}
      {acompanantes && ampliable ? (
        <EditarAcompanantes servicio={s} alCerrar={() => setAcompanantes(false)} />
      ) : null}
      {retirando ? (
        <RetirarDeLaFila
          servicio={s}
          alCerrar={() => setRetirando(false)}
          alRetirar={() => navegar('/playa', { replace: true })}
        />
      ) : null}
      {corrigiendo && fecha ? (
        <CorregirHoras servicio={s} fecha={fecha} alCerrar={() => setCorrigiendo(false)} />
      ) : null}
      {cambiando && s.estado === 'en_agua' ? (
        <CambiarMoto servicio={s} alCerrar={() => setCambiando(false)} />
      ) : null}
      {moviendo && s.estado === 'finalizado' ? (
        <CorregirMoto servicio={s} alCerrar={() => setMoviendo(false)} />
      ) : null}
      {decidiendo && decision ? (
        <ExcesoSinCobro servicio={s} alCerrar={() => setDecidiendo(false)} />
      ) : null}
      {devolviendo ? (
        <RegistrarDevolucion servicioId={s.id} alCerrar={() => setDevolviendo(false)} />
      ) : null}
      <ModalMarca marcas={marcas} />
    </div>
  );
}
