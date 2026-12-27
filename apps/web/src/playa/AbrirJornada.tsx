// T098 · M-03 Abrir jornada (RF-006): asistente de 3 pasos con barra de progreso. 1) motos que operan
// hoy (interruptores); 2) gasolina inicial con deslizador 0–100 % y horómetro con su foto; 3) motoristas que trabajan hoy (rotan, no
// tienen moto fija) y planillera, con el resumen. Si la jornada anterior sigue abierta, solo el administrador fuerza con motivo.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  EmpleadoRespuesta,
  type JornadaApertura,
  JornadaRespuesta,
  MotoRespuesta,
  Paginado,
  UltimosHorometros,
} from '@malibu/contratos';
import { api, ErrorApi } from '../comun/api/cliente.js';
import { Boton } from '../comun/componentes/Boton.js';
import { useEnLinea } from '../comun/conexion.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { ModalConfirmacion } from '../comun/componentes/ModalConfirmacion.js';
import { useToast } from '../comun/componentes/Toast.js';
import { useYo } from '../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../comun/tiempo-real.js';
import { formatearFecha, formatearHorometro } from '../comun/formato.js';
import {
  CampoHorometro,
  LECTURA_VACIA,
  type LecturaForm,
  problemaLectura,
} from './componentes/Horometro.js';
import { CasillaMotorista } from './componentes/MotoristasDelDia.js';

export interface MotoElegida {
  incluida: boolean;
  gasolina: number;
  horometro: LecturaForm;
}

/** Cuerpo de POST /jornadas, o el primer problema que impide enviarlo. */
export function cuerpoApertura(
  elegidas: Record<string, MotoElegida>,
  motoristas: readonly string[],
  planilleroId: string,
  /** `horometro.obligatorio`: sin la lectura y la foto de cada moto no se abre. */
  conHorometro: boolean,
): { cuerpo: JornadaApertura } | { problema: string } {
  const motos = Object.entries(elegidas).filter(([, m]) => m.incluida);
  if (motos.length === 0) return { problema: 'Seleccione al menos una moto' };
  if (conHorometro && motos.some(([, m]) => problemaLectura(m.horometro)))
    return { problema: 'Falta el horómetro de una moto, con su foto' };
  if (motoristas.length === 0) return { problema: 'Marque los motoristas que trabajan hoy' };
  if (!planilleroId) return { problema: 'Elija la planillera de la jornada' };
  return {
    cuerpo: {
      motos: motos.map(([id, m]) => ({
        moto_id: id,
        gasolina_inicial_pct: Math.min(100, Math.max(0, Math.round(m.gasolina))),
        // Sin exigirse, se envía si está completa.
        ...(problemaLectura(m.horometro)
          ? {}
          : { horometro: m.horometro.lectura, horometro_foto_id: m.horometro.foto!.id }),
      })),
      motoristas: [...motoristas],
      planillero_id: planilleroId,
    },
  };
}

/** La última lectura conocida; avisa si la nueva es menor. */
function ayudaHorometro(
  lectura: string,
  ultima: UltimosHorometros['motos'][number] | undefined,
): string | undefined {
  if (!ultima) return undefined;
  const antes = `Última lectura: ${formatearHorometro(ultima.lectura)} (${formatearFecha(ultima.fecha)}).`;
  const nueva = Number(lectura.replace(',', '.'));
  return lectura && nueva < Number(ultima.lectura)
    ? `${antes} La de hoy es menor: revísela.`
    : antes;
}

const PASOS = ['Motos', 'Gasolina y horómetro', 'Personal'] as const;

const empleados = (cargo: string) =>
  api.get(`/empleados?cargo=${cargo}&estado=activos&tamano=50`, {
    esquema: Paginado(EmpleadoRespuesta),
  });

export default function AbrirJornada() {
  const yo = useYo();
  const enLinea = useEnLinea();
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  const [paso, setPaso] = useState(0);
  const [elegidas, setElegidas] = useState<Record<string, MotoElegida>>({});
  const [deHoy, setDeHoy] = useState<string[]>([]);
  const [planillero, setPlanillero] = useState('');
  const [forzar, setForzar] = useState(false);

  const motos = useQuery({
    queryKey: ['apertura', 'motos'],
    queryFn: () => api.get('/motos?estado=activos&tamano=50', { esquema: Paginado(MotoRespuesta) }),
  });
  const motoristas = useQuery({
    queryKey: ['apertura', 'motoristas'],
    queryFn: () => empleados('motorista'),
  });
  const planilleros = useQuery({
    queryKey: ['apertura', 'planilleros'],
    queryFn: () => empleados('planillero'),
  });

  const horometros = useQuery({
    queryKey: ['apertura', 'horometros'],
    queryFn: () => api.get('/jornadas/horometros', { esquema: UltimosHorometros }),
  });
  const conHorometro = horometros.data?.obligatorio ?? true;

  useEffect(() => {
    if (!motos.data) return;
    setElegidas((previas) =>
      Object.fromEntries(
        motos.data.datos.map((m) => [
          m.id,
          previas[m.id] ?? { incluida: true, gasolina: 100, horometro: LECTURA_VACIA },
        ]),
      ),
    );
  }, [motos.data]);
  useEffect(() => {
    const unica = planilleros.data?.datos;
    if (unica?.length === 1 && !planillero) setPlanillero(unica[0]!.id);
  }, [planilleros.data, planillero]);

  const armado = useMemo(
    () => cuerpoApertura(elegidas, deHoy, planillero, conHorometro),
    [elegidas, deHoy, planillero, conHorometro],
  );
  const abrir = useMutation({
    mutationFn: (motivo: string | null) =>
      api.post(
        '/jornadas',
        {
          ...('cuerpo' in armado ? armado.cuerpo : {}),
          ...(motivo ? { forzar_motivo: motivo } : {}),
        },
        { esquema: JornadaRespuesta },
      ),
    onSuccess: () => {
      setForzar(false);
      toast('exito', 'Jornada abierta');
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      navegar('/playa');
    },
    onError: (error) => {
      if (error instanceof ErrorApi && error.codigo === 'JORNADA_EXISTENTE') {
        toast('info', 'La jornada de hoy ya estaba abierta');
        navegar('/playa');
      } else if (
        error instanceof ErrorApi &&
        error.codigo === 'JORNADA_ANTERIOR_ABIERTA' &&
        yo.rol === 'administrador'
      ) {
        setForzar(true);
      } else {
        setForzar(false);
        toast('error', error instanceof Error ? error.message : 'No se pudo abrir la jornada');
      }
    },
  });

  if (motos.isLoading || motoristas.isLoading || planilleros.isLoading || horometros.isLoading)
    return <EsqueletoTarjetas />;
  if (motos.isError || motoristas.isError || planilleros.isError || horometros.isError) {
    return <EstadoVacio icono="cloud_off" titulo="No se pudieron cargar la flota y el personal" />;
  }
  const lista = motos.data?.datos ?? [];
  const incluidas = lista.filter((m) => elegidas[m.id]?.incluida);
  const cambiar = (id: string, cambio: Partial<MotoElegida>) =>
    setElegidas((e) => ({ ...e, [id]: { ...e[id]!, ...cambio } }));
  const cambiarHorometro = (id: string, cambio: Partial<LecturaForm>) =>
    // La foto termina de subir después: se parte del estado de ese momento.
    setElegidas((e) => ({
      ...e,
      [id]: { ...e[id]!, horometro: { ...e[id]!.horometro, ...cambio } },
    }));
  const sinHorometro = conHorometro
    ? incluidas.filter((m) => problemaLectura(elegidas[m.id]!.horometro))
    : [];
  const nombreDe = (id: string, lista?: { id: string; nombre_completo: string }[]) =>
    lista?.find((x) => x.id === id)?.nombre_completo ?? '—';

  return (
    <div className="space-y-4 pb-20">
      <header>
        <h1 className="text-lg font-semibold">Abrir jornada</h1>
        <ol className="mt-3 grid grid-cols-3 gap-2" aria-label="Pasos">
          {PASOS.map((p, i) => (
            <li key={p} aria-current={i === paso ? 'step' : undefined}>
              <div className={`h-1.5 rounded-full ${i <= paso ? 'bg-primario' : 'bg-slate-200'}`} />
              <span
                className={`mt-1 block text-xs ${i === paso ? 'font-semibold text-primario' : 'text-slate-500'}`}
              >
                {i + 1}. {p}
              </span>
            </li>
          ))}
        </ol>
      </header>

      {paso === 0 ? (
        <section className="space-y-2">
          <p className="text-sm text-slate-600">¿Qué motos operan hoy?</p>
          {lista.map((m) => (
            <label
              key={m.id}
              className="superficie flex min-h-tactil items-center justify-between gap-3 p-4"
            >
              <span>
                <span className="font-medium">{m.nombre}</span>
                <span className="block text-xs text-slate-500">
                  {m.codigo} · {m.dueno}
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="h-6 w-6 rounded border-campo text-primario"
                checked={elegidas[m.id]?.incluida ?? false}
                onChange={(e) => cambiar(m.id, { incluida: e.target.checked })}
              />
            </label>
          ))}
        </section>
      ) : paso === 1 ? (
        <section className="space-y-2">
          <p className="text-sm text-slate-600">
            Gasolina inicial y horómetro de cada moto, con la foto del horómetro.
          </p>
          {incluidas.map((m) => (
            <section key={m.id} className="superficie space-y-3 p-4" aria-label={m.nombre}>
              <label className="block">
                <span className="flex justify-between text-sm">
                  <span className="font-medium">{m.nombre}</span>
                  <span className="cifra">{elegidas[m.id]!.gasolina} %</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  className="min-h-tactil w-full accent-sky-600"
                  value={elegidas[m.id]!.gasolina}
                  onChange={(e) => cambiar(m.id, { gasolina: Number(e.target.value) })}
                />
              </label>
              <CampoHorometro
                moto={m.nombre}
                valor={elegidas[m.id]!.horometro}
                ayuda={ayudaHorometro(
                  elegidas[m.id]!.horometro.lectura,
                  horometros.data?.motos.find((x) => x.moto_id === m.id),
                )}
                alCambiar={(c) => cambiarHorometro(m.id, c)}
              />
            </section>
          ))}
        </section>
      ) : (
        <section className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="text-sm text-slate-600">
              ¿Qué motoristas trabajan hoy? La comisión del día se reparte por igual entre ellos.
            </legend>
            {motoristas.data?.datos.map((e) => (
              <CasillaMotorista
                key={e.id}
                nombre={e.nombre_completo}
                marcado={deHoy.includes(e.id)}
                alCambiar={(si) =>
                  setDeHoy((x) => (si ? [...x, e.id] : x.filter((id) => id !== e.id)))
                }
              />
            ))}
          </fieldset>
          <label className="block text-sm">
            <span className="font-medium">Planillera</span>
            <select
              className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
              value={planillero}
              onChange={(e) => setPlanillero(e.target.value)}
            >
              <option value="">Elija la planillera</option>
              {planilleros.data?.datos.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre_completo}
                </option>
              ))}
            </select>
          </label>
          <div className="superficie p-4 text-sm">
            <h2 className="font-semibold">Resumen</h2>
            <ul className="mt-2 space-y-1 text-slate-600">
              {incluidas.map((m) => (
                <li key={m.id} className="flex justify-between gap-2">
                  <span>{m.nombre}</span>
                  <span className="cifra">
                    {elegidas[m.id]!.horometro.lectura
                      ? `${elegidas[m.id]!.horometro.lectura} h · `
                      : ''}
                    {elegidas[m.id]!.gasolina} %
                  </span>
                </li>
              ))}
              <li>
                Motoristas:{' '}
                {deHoy.map((id) => nombreDe(id, motoristas.data?.datos)).join(', ') || '—'}
              </li>
              <li>Planillera: {nombreDe(planillero, planilleros.data?.datos)}</li>
            </ul>
          </div>
          {'problema' in armado ? (
            <p className="text-sm text-amber-700">{armado.problema}</p>
          ) : null}
        </section>
      )}

      <footer className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white p-3">
        {paso === 1 && sinHorometro.length > 0 ? (
          <p className="mb-2 text-sm text-amber-700">
            Falta el horómetro con su foto: {sinHorometro.map((m) => m.nombre).join(', ')}.
          </p>
        ) : null}
        <div className="flex gap-2">
          <Boton
            tactil
            variante="secundario"
            className="flex-1"
            onClick={() => (paso === 0 ? navegar('/playa') : setPaso(paso - 1))}
          >
            {paso === 0 ? 'Cancelar' : 'Atrás'}
          </Boton>
          {paso < 2 ? (
            <Boton
              tactil
              className="flex-1"
              disabled={incluidas.length === 0 || (paso === 1 && sinHorometro.length > 0)}
              onClick={() => setPaso(paso + 1)}
            >
              Siguiente
            </Boton>
          ) : (
            <Boton
              tactil
              className="flex-1"
              disabled={!enLinea || 'problema' in armado}
              cargando={abrir.isPending && !forzar}
              onClick={() => abrir.mutate(null)}
            >
              Abrir jornada
            </Boton>
          )}
        </div>
      </footer>

      <ModalConfirmacion
        abierto={forzar}
        titulo="La jornada anterior no está cerrada"
        resumen="Como administrador puede abrir la de hoy de todos modos. Quedará registrado con su motivo y se notificará a la administración."
        textoConfirmar="Abrir de todos modos"
        pedirMotivo
        cargando={abrir.isPending}
        alConfirmar={(motivo) => abrir.mutate(motivo)}
        alCancelar={() => setForzar(false)}
      />
    </div>
  );
}
