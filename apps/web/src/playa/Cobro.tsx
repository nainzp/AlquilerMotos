// T100 · M-05 Cobro (RF-012, RF-013): total y saldo grandes; una o varias formas de pago con el valor de cada una,
// que deben sumar el saldo (CamposCobro); en efectivo, «Recibido» y «Cambio»; en las demás, referencia y foto
// opcional del comprobante. Cada forma de pago es un POST /pagos idempotente.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { useToast } from '../comun/componentes/Toast.js';
import { useEnLinea } from '../comun/conexion.js';
import { formatearMonto } from '../comun/formato.js';
import { useSesion } from '../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../comun/tiempo-real.js';
import { useOperacion } from '../offline/useOperacion.js';
import { CamposCobro } from './componentes/CamposCobro.js';
import { decisionExceso, ExcesoSinCobro, TEXTO_DECISION } from './componentes/ExcesoSinCobro.js';
import { useSubirFoto } from './componentes/Formularios.js';
import { nombreServicio, totalDe } from './fila.js';
import { SoloConSenal } from './componentes/SinConexion.js';
import { useJornada, useServiciosPendientes } from './hooks/useJornada.js';
import { useServicio } from './hooks/useServicio.js';
import {
  cambioDe,
  CobroParcial,
  cuadrar,
  cuerpoPago,
  enviarLineas,
  type LineaCobro,
  lineaCobro,
  problemasCobro,
  recargoDePago,
} from './logica.js';

export default function Cobro() {
  const { id = '' } = useParams();
  const [parametros] = useSearchParams();
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  const { data: estado } = useJornada();
  const { servicio: s, cargando } = useServicio(id);
  const operar = useOperacion();
  const { tienePermiso } = useSesion();
  const enLinea = useEnLinea();
  const pendiente = useServiciosPendientes().has(id);
  const [sinExceso, setSinExceso] = useState(false);
  const foto = useSubirFoto('comprobante_pago', s?.jornada_id);
  const medios = estado?.medios_pago ?? [];
  const [lineas, setLineas] = useState<LineaCobro[] | null>(null);
  const servicioCobrado = useRef<string | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const efectivo = medios.find((m) => m.es_efectivo);
  const servicioId = s?.id;
  const saldoInicial = s?.saldo;
  const primerMedioId = efectivo?.id ?? medios[0]?.id ?? null;

  // La primera línea se crea una sola vez por servicio: conserva su UUID de idempotencia entre re-renders y
  // reintentos (NEG-02).
  useEffect(() => {
    if (!servicioId || saldoInicial === undefined || primerMedioId === null) return;
    if (servicioCobrado.current === servicioId) return;
    servicioCobrado.current = servicioId;
    setLineas(cuadrar(saldoInicial, [lineaCobro(primerMedioId)]));
  }, [servicioId, saldoInicial, primerMedioId]);

  const actuales = lineas ?? [];

  /** Después del cobro, o si se decide no cobrar el exceso. */
  const seguir = () => {
    // El que esperaba sale ya en la moto que quedó libre; el que llegó con exceso le deja el turno al siguiente.
    const moto = parametros.get('moto');
    const destino = moto
      ? `/playa?salir=${s!.id}&moto=${moto}`
      : s!.estado === 'finalizado' && s!.moto
        ? `/playa?moto=${s!.moto.id}`
        : '/playa';
    navegar(destino, { replace: true });
  };

  const cobrar = useMutation({
    mutationFn: async () => {
      let cambio = 0;
      const hechas = await enviarLineas(actuales, medios, async (l, medio, i) => {
        const r = await operar({
          tipo: 'pago.crear',
          entidadId: s!.id,
          carga: cuerpoPago(s!, l, medio),
          // Cada pago sube en uno la versión del servicio.
          versionPrevia: s!.version + i,
        });
        if (medio.es_efectivo) {
          const total = recargoDePago(l.valor, medio)?.total ?? l.valor;
          cambio += Number(cambioDe(total, l.recibido) ?? 0);
        }
        return r.encolada;
      });
      return { encolado: hechas.includes(true), cambio };
    },
    onSuccess: ({ encolado, cambio }) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      const aviso = encolado ? 'Cobro registrado (pendiente de sincronizar)' : 'Cobro registrado';
      toast(
        encolado ? 'info' : 'exito',
        cambio > 0 ? `${aviso}. Cambio: ${formatearMonto(cambio)}` : aviso,
      );
      seguir();
    },
    onError: (e) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      // Lo que ya quedó registrado sale de la pantalla: solo se reintenta lo que falta.
      if (e instanceof CobroParcial) {
        const quedan = actuales.filter((l) => !e.registradas.includes(l.clave));
        setLineas(quedan.map((l) => ({ ...l, manual: quedan.length > 1 })));
      }
      setError(e instanceof Error ? e.message : 'No se pudo registrar el cobro');
    },
  });

  if (cargando || !estado) return <EsqueletoTarjetas cantidad={2} />;
  if (!s) return <EstadoVacio icono="search_off" titulo="Servicio no encontrado" />;
  // Mientras se confirma, el saldo ya baja con lo que quedó en la cola: la pantalla no cambia.
  if (Number(s.saldo) <= 0 && !cobrar.isPending && !cobrar.isSuccess && !sinExceso) {
    return (
      <EstadoVacio
        icono="task_alt"
        titulo="Este servicio no tiene saldo pendiente"
        accion={<Boton onClick={() => navegar('/playa')}>Volver a la playa</Boton>}
      />
    );
  }

  const problemas = problemasCobro(s.saldo, actuales, medios);

  const adjuntar = async (clave: string, archivo: File | undefined) => {
    if (!archivo) return;
    setSubiendo(clave);
    const subida = await foto.subir(archivo);
    if (subida)
      setLineas((ls) =>
        (ls ?? []).map((l) => (l.clave === clave ? { ...l, comprobanteId: subida.id } : l)),
      );
    setSubiendo(null);
  };
  const decision = decisionExceso(s);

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

      {decision === 'descartar' ? (
        tienePermiso('M09', 'A') ? (
          <>
            <Boton
              tactil
              variante="secundario"
              icono="money_off"
              className="w-full"
              disabled={!enLinea || pendiente}
              onClick={() => setSinExceso(true)}
            >
              {TEXTO_DECISION.descartar}
            </Boton>
            <SoloConSenal accion={TEXTO_DECISION.descartar} />
          </>
        ) : (
          <p className="text-sm text-slate-600">
            Si no se va a cobrar el exceso, lo decide el jefe de playa.
          </p>
        )
      ) : null}

      <CamposCobro
        saldo={s.saldo}
        lineas={actuales}
        medios={medios}
        ocupado={cobrar.isPending || cobrar.isSuccess}
        alCambiar={setLineas}
        adjuntar={{ subiendo, subir: (clave, archivo) => void adjuntar(clave, archivo) }}
      />

      <footer className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white p-3">
        {(error ?? problemas[0]) ? (
          <p role="alert" className={`mb-2 text-sm ${error ? 'text-rose-700' : 'text-amber-700'}`}>
            {error ?? problemas[0]}
          </p>
        ) : null}
        <Boton
          tactil
          className="w-full"
          disabled={actuales.length === 0 || problemas.length > 0 || subiendo !== null}
          cargando={cobrar.isPending}
          onClick={() => {
            setError(null);
            cobrar.mutate();
          }}
        >
          Confirmar cobro
        </Boton>
      </footer>
      {sinExceso ? (
        <ExcesoSinCobro servicio={s} alCerrar={() => setSinExceso(false)} alGuardar={seguir} />
      ) : null}
    </div>
  );
}
