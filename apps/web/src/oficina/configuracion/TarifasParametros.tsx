// T080 · O-16 Tarifas y parámetros (RF-053 a RF-056, RN-21). Pestañas: Planes, Porcentajes y reglas
// (con historial), Pago de planillera y Catálogos. Todo cambio pide la fecha de vigencia y una
// confirmación; no se edita lo vigente: se programa una vigencia nueva desde mañana o después.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import {
  type ClaveParametro,
  MedioPagoRespuesta,
  MotivoCambioMotoRespuesta,
  type ParametroRespuesta,
  ParametrosRespuesta,
  PlanRespuesta,
  problemasTramos,
  type Tramo,
  TramosRespuesta,
  TipoGastoRespuesta,
  TipoNovedadRespuesta,
} from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearMonto } from '../../comun/formato.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { Campo, Interruptor, Selector } from '../comun/Campo.js';
import { AccionFila, Encabezado, EstadoActivo } from '../comun/Encabezado.js';
import { type ErroresCampo, erroresDe, lista, manana } from '../comun/formularios.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import { mostrarValor, PARAMETROS, textoOpcion, valorParaApi } from './parametros.js';

type Pestana = 'planes' | 'parametros' | 'planillera' | 'catalogos';
const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'planes', texto: 'Planes' },
  { id: 'parametros', texto: 'Porcentajes y reglas' },
  { id: 'planillera', texto: 'Pago de planillera' },
  { id: 'catalogos', texto: 'Catálogos' },
];

type Errores = { campos: ErroresCampo; general: string | null };
const SIN_ERRORES: Errores = { campos: {}, general: null };

function Vigencia({
  desde,
  hasta,
  vigente,
}: {
  desde: string;
  hasta: string | null;
  vigente: boolean;
}) {
  const texto = hasta ? `${desde} → ${hasta}` : `Desde ${desde}`;
  const estado = vigente ? 'Vigente' : hasta ? 'Histórico' : 'Programado';
  const clases = vigente
    ? 'bg-emerald-50 text-emerald-700'
    : hasta
      ? 'bg-slate-100 text-slate-600'
      : 'bg-sky-50 text-sky-700';
  return (
    <span className="flex items-center gap-2">
      <span className="cifra text-slate-600">{texto}</span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${clases}`}>{estado}</span>
    </span>
  );
}

/** Confirmación común: «El cambio rige desde …». */
function useConfirmacion() {
  const [pendiente, setPendiente] = useState<{ resumen: string; accion: () => void } | null>(null);
  const modal = (
    <ModalConfirmacion
      abierto={pendiente !== null}
      titulo="Confirmar cambio de configuración"
      resumen={pendiente?.resumen ?? ''}
      textoConfirmar="Programar cambio"
      alConfirmar={() => {
        pendiente?.accion();
        setPendiente(null);
      }}
      alCancelar={() => setPendiente(null)}
    />
  );
  return {
    confirmar: (resumen: string, accion: () => void) => setPendiente({ resumen, accion }),
    modal,
  };
}

// Planes -----------------------------------------------------------------------------------------

function PestanaPlanes({ edita }: { edita: boolean }) {
  const consultas = useQueryClient();
  const toast = useToast();
  const { confirmar, modal } = useConfirmacion();
  const [form, setForm] = useState<{
    nombre: string;
    minutos: string;
    valor: string;
    vigente_desde: string;
  } | null>(null);
  const [errores, setErrores] = useState<Errores>(SIN_ERRORES);
  const planes = useQuery({
    queryKey: ['planes'],
    queryFn: () => api.get('/planes?ver=todos', { esquema: lista(PlanRespuesta) }),
  });
  const crear = useMutation({
    mutationFn: () =>
      api.post('/planes', { ...form!, minutos: Number(form!.minutos), valor: form!.valor.trim() }),
    onSuccess: () => {
      toast('exito', 'Vigencia programada');
      setForm(null);
      void consultas.invalidateQueries({ queryKey: ['planes'] });
    },
    onError: (e) => setErrores(erroresDe(e)),
  });
  const inactivar = useMutation({
    mutationFn: (id: number) => api.post(`/planes/${id}/inactivar`),
    onSuccess: () => void consultas.invalidateQueries({ queryKey: ['planes'] }),
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo inactivar'),
  });
  const campo = (clave: 'nombre' | 'minutos' | 'valor' | 'vigente_desde') => ({
    id: `plan-${clave}`,
    value: form?.[clave] ?? '',
    error: errores.campos[clave],
    onChange: (e: { target: { value: string } }) => setForm({ ...form!, [clave]: e.target.value }),
  });

  return (
    <div className="space-y-3">
      <div className="flex justify-between gap-3">
        <p className="text-sm text-slate-500">
          Bloques fijos de tarifa. Los minutos adicionales se cobran con el parámetro «Valor del
          minuto adicional».
        </p>
        {edita ? (
          <Boton
            icono="add"
            onClick={() => {
              setErrores(SIN_ERRORES);
              setForm({ nombre: '', minutos: '', valor: '', vigente_desde: manana() });
            }}
          >
            Nueva vigencia
          </Boton>
        ) : null}
      </div>
      {planes.isPending ? (
        <EsqueletoFilas />
      ) : (
        <div className="superficie divide-y divide-slate-100">
          {(planes.data ?? []).map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-40 font-medium text-slate-900">{p.nombre}</span>
              <span className="cifra w-20 text-right">{p.minutos} min</span>
              <span className="cifra w-28 text-right">{formatearMonto(p.valor)}</span>
              <span className="flex-1">
                {p.activo ? (
                  <Vigencia desde={p.vigente_desde} hasta={p.vigente_hasta} vigente={p.vigente} />
                ) : (
                  <EstadoActivo activo={false} />
                )}
              </span>
              {edita && p.activo && (p.vigente || p.vigente_hasta === null) ? (
                <AccionFila
                  icono="block"
                  etiqueta="Dejar de ofrecer"
                  peligro
                  alPulsar={() =>
                    confirmar(`El plan «${p.nombre}» dejará de ofrecerse en la venta.`, () =>
                      inactivar.mutate(p.id),
                    )
                  }
                />
              ) : null}
            </div>
          ))}
        </div>
      )}
      <PanelLateral
        abierto={form !== null}
        titulo="Nueva vigencia de plan"
        alCerrar={() => setForm(null)}
        guardando={crear.isPending}
        error={errores.general}
        textoGuardar="Revisar y programar"
        alGuardar={() =>
          confirmar(
            `El plan «${form?.nombre}» de ${form?.minutos} min a ${formatearMonto(form?.valor || '0')} rige desde el ${form?.vigente_desde}. La vigencia anterior de esos minutos termina ese día.`,
            () => crear.mutate(),
          )
        }
      >
        <Campo etiqueta="Nombre" required {...campo('nombre')} />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Minutos" inputMode="numeric" required {...campo('minutos')} />
          <Campo etiqueta="Valor" inputMode="numeric" required {...campo('valor')} />
        </div>
        <Campo
          etiqueta="Vigente desde"
          type="date"
          required
          ayuda="No puede empezar en un día que ya tiene jornada abierta"
          {...campo('vigente_desde')}
        />
      </PanelLateral>
      {modal}
    </div>
  );
}

// Parámetros -------------------------------------------------------------------------------------

function PestanaParametros({ edita }: { edita: boolean }) {
  const consultas = useQueryClient();
  const toast = useToast();
  const { confirmar, modal } = useConfirmacion();
  const [cambio, setCambio] = useState<{
    clave: ClaveParametro;
    valor: string;
    vigente_desde: string;
  } | null>(null);
  const [errores, setErrores] = useState<Errores>(SIN_ERRORES);
  const [historial, setHistorial] = useState<string | null>(null);
  const datos = useQuery({
    queryKey: ['parametros'],
    queryFn: () => api.get('/parametros', { esquema: ParametrosRespuesta }),
  });
  const guardar = useMutation({
    mutationFn: () =>
      api.post('/parametros', {
        clave: cambio!.clave,
        valor: valorParaApi(cambio!.clave, cambio!.valor),
        vigente_desde: cambio!.vigente_desde,
      }),
    onSuccess: () => {
      toast('exito', 'Cambio programado');
      setCambio(null);
      void consultas.invalidateQueries({ queryKey: ['parametros'] });
    },
    onError: (e) => setErrores(erroresDe(e)),
  });

  const porClave = new Map<string, ParametroRespuesta[]>();
  for (const p of datos.data?.historial ?? [])
    porClave.set(p.clave, [...(porClave.get(p.clave) ?? []), p]);
  const grupos = [...new Set(Object.values(PARAMETROS).map((d) => d.grupo))];
  const descripcion = cambio ? PARAMETROS[cambio.clave] : null;

  return (
    <div className="space-y-4">
      {datos.isPending ? <EsqueletoFilas /> : null}
      {grupos.map((grupo) => (
        <section key={grupo} className="superficie">
          <h3 className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold">{grupo}</h3>
          <ul className="divide-y divide-slate-100">
            {(Object.keys(PARAMETROS) as ClaveParametro[])
              .filter((c) => PARAMETROS[c].grupo === grupo)
              .map((clave) => {
                const filas = porClave.get(clave) ?? [];
                const vigente = filas.find((f) => f.vigente);
                const programado = filas.find((f) => !f.vigente && f.vigente_hasta === null);
                return (
                  <li key={clave} className="px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex-1 text-slate-700">{PARAMETROS[clave].rotulo}</span>
                      <span className="cifra font-medium text-slate-900">
                        {vigente ? mostrarValor(clave, vigente.valor) : '—'}
                      </span>
                      {programado ? (
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-700">
                          {mostrarValor(clave, programado.valor)} desde {programado.vigente_desde}
                        </span>
                      ) : null}
                      <AccionFila
                        icono="history"
                        etiqueta="Historial"
                        alPulsar={() => setHistorial(historial === clave ? null : clave)}
                      />
                      {edita ? (
                        <AccionFila
                          icono="edit_calendar"
                          etiqueta="Programar cambio"
                          alPulsar={() => {
                            setErrores(SIN_ERRORES);
                            setCambio({
                              clave,
                              valor: vigente ? String(vigente.valor) : '',
                              vigente_desde: manana(),
                            });
                          }}
                        />
                      ) : null}
                    </div>
                    {historial === clave ? (
                      <ul className="mt-2 space-y-1 rounded-lg bg-slate-50 p-3">
                        {filas.map((f) => (
                          <li key={f.id} className="flex justify-between gap-3">
                            <span className="cifra">{mostrarValor(clave, f.valor)}</span>
                            <Vigencia
                              desde={f.vigente_desde}
                              hasta={f.vigente_hasta}
                              vigente={f.vigente}
                            />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      <PanelLateral
        abierto={cambio !== null}
        titulo={descripcion?.rotulo ?? ''}
        alCerrar={() => setCambio(null)}
        guardando={guardar.isPending}
        error={errores.general}
        textoGuardar="Revisar y programar"
        alGuardar={() =>
          confirmar(
            `«${descripcion?.rotulo}» pasa a ${mostrarValor(cambio!.clave, valorParaApi(cambio!.clave, cambio!.valor))} desde el ${cambio?.vigente_desde}. Las jornadas ya abiertas conservan el valor anterior.`,
            () => guardar.mutate(),
          )
        }
      >
        {descripcion?.tipo === 'booleano' ? (
          <Interruptor
            etiqueta={descripcion.rotulo}
            marcado={cambio?.valor === 'true'}
            alCambiar={(v) => setCambio({ ...cambio!, valor: String(v) })}
          />
        ) : descripcion?.tipo === 'opcion' ? (
          <Selector
            id="parametro-valor"
            etiqueta="Valor"
            value={cambio?.valor ?? ''}
            error={errores.campos.valor}
            opciones={(descripcion.opciones ?? []).map((o) => ({
              valor: o,
              texto: textoOpcion(o),
            }))}
            onChange={(e) => setCambio({ ...cambio!, valor: e.target.value })}
          />
        ) : (
          <Campo
            id="parametro-valor"
            etiqueta={descripcion?.tipo === 'porcentaje' ? 'Valor (%)' : 'Valor'}
            inputMode={descripcion?.tipo === 'texto' ? 'text' : 'decimal'}
            value={cambio?.valor ?? ''}
            error={errores.campos.valor}
            onChange={(e) => setCambio({ ...cambio!, valor: e.target.value })}
          />
        )}
        <Campo
          id="parametro-vigente_desde"
          etiqueta="Vigente desde"
          type="date"
          value={cambio?.vigente_desde ?? ''}
          error={errores.campos.vigente_desde}
          ayuda="Rige a partir del día siguiente a la última jornada abierta"
          onChange={(e) => setCambio({ ...cambio!, vigente_desde: e.target.value })}
        />
      </PanelLateral>
      {modal}
    </div>
  );
}

// Tramos de la planillera ------------------------------------------------------------------------

function PestanaPlanillera({ edita }: { edita: boolean }) {
  const consultas = useQueryClient();
  const toast = useToast();
  const { confirmar, modal } = useConfirmacion();
  const [juego, setJuego] = useState<{ vigente_desde: string; tramos: Tramo[] } | null>(null);
  const [errores, setErrores] = useState<Errores>(SIN_ERRORES);
  const datos = useQuery({
    queryKey: ['tramos'],
    queryFn: () => api.get('/tramos-planillera', { esquema: TramosRespuesta }),
  });
  const guardar = useMutation({
    mutationFn: () => api.post('/tramos-planillera', juego),
    onSuccess: () => {
      toast('exito', 'Tramos programados');
      setJuego(null);
      void consultas.invalidateQueries({ queryKey: ['tramos'] });
    },
    onError: (e) => setErrores(erroresDe(e)),
  });
  const problemas = juego ? problemasTramos(juego.tramos) : [];
  const actual = datos.data?.juegos.find((j) => j.vigente);
  const cambiarTramo = (i: number, cambio: Partial<Tramo>) =>
    setJuego({
      ...juego!,
      tramos: juego!.tramos.map((t, j) => (j === i ? { ...t, ...cambio } : t)),
    });

  return (
    <div className="space-y-3">
      <div className="flex justify-between gap-3">
        <p className="text-sm text-slate-500">
          Pago del día según los minutos cobrados de todas las motos. Después del último tramo, cada
          hora suma el parámetro «Valor de cada hora adicional», y la hora incompleta se paga por la
          fracción. El total se reparte entre las motos según sus minutos.
        </p>
        {edita ? (
          <Boton
            icono="edit_calendar"
            onClick={() => {
              setErrores(SIN_ERRORES);
              setJuego({
                vigente_desde: manana(),
                tramos: (actual?.tramos ?? [{ desde: 1, hasta: 180, valor: '0' }]).map((t) => ({
                  ...t,
                })),
              });
            }}
          >
            Programar tramos
          </Boton>
        ) : null}
      </div>
      {(datos.data?.juegos ?? []).map((j) => (
        <section key={`${j.vigente_desde}-${j.vigente_hasta}`} className="superficie p-4">
          <Vigencia desde={j.vigente_desde} hasta={j.vigente_hasta} vigente={j.vigente} />
          <table className="mt-2 text-sm">
            <tbody>
              {j.tramos.map((t) => (
                <tr key={t.desde}>
                  <td className="cifra py-1 pr-6">
                    {t.desde} a {t.hasta} min
                  </td>
                  <td className="cifra py-1 text-right">{formatearMonto(t.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <PanelLateral
        abierto={juego !== null}
        titulo="Programar tramos de la planillera"
        alCerrar={() => setJuego(null)}
        guardando={guardar.isPending}
        error={errores.general ?? (problemas.length > 0 ? problemas.join('. ') : null)}
        textoGuardar="Revisar y programar"
        alGuardar={() =>
          problemas.length === 0 &&
          confirmar(
            `El juego de ${juego?.tramos.length} tramos reemplaza al vigente desde el ${juego?.vigente_desde}.`,
            () => guardar.mutate(),
          )
        }
      >
        {juego?.tramos.map((t, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_1.4fr_auto] items-end gap-2">
            <Campo
              id={`tramo-${i}-desde`}
              etiqueta="Desde"
              inputMode="numeric"
              value={String(t.desde)}
              onChange={(e) => cambiarTramo(i, { desde: Number(e.target.value) || 0 })}
            />
            <Campo
              id={`tramo-${i}-hasta`}
              etiqueta="Hasta"
              inputMode="numeric"
              value={String(t.hasta)}
              onChange={(e) => cambiarTramo(i, { hasta: Number(e.target.value) || 0 })}
            />
            <Campo
              id={`tramo-${i}-valor`}
              etiqueta="Valor"
              inputMode="numeric"
              value={t.valor}
              onChange={(e) => cambiarTramo(i, { valor: e.target.value })}
            />
            <AccionFila
              icono="delete"
              etiqueta="Quitar tramo"
              peligro
              alPulsar={() =>
                setJuego({ ...juego, tramos: juego.tramos.filter((_, j) => j !== i) })
              }
            />
          </div>
        ))}
        <Boton
          variante="secundario"
          icono="add"
          onClick={() => {
            const ultimo = juego?.tramos.at(-1);
            const desde = (ultimo?.hasta ?? 0) + 1;
            setJuego({
              ...juego!,
              tramos: [...juego!.tramos, { desde, hasta: desde + 59, valor: '0' }],
            });
          }}
        >
          Agregar tramo
        </Boton>
        <Campo
          id="tramos-vigente_desde"
          etiqueta="Vigente desde"
          type="date"
          value={juego?.vigente_desde ?? ''}
          error={errores.campos.vigente_desde}
          onChange={(e) => setJuego({ ...juego!, vigente_desde: e.target.value })}
        />
      </PanelLateral>
      {modal}
    </div>
  );
}

// Catálogos simples ------------------------------------------------------------------------------

interface ItemCatalogo {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
}

function ListaCatalogo<T extends ItemCatalogo>({
  titulo,
  ruta,
  esquema,
  detalle,
  extra,
  edita,
}: {
  titulo: string;
  ruta: string;
  esquema: { parse: (valor: unknown) => T };
  detalle: (item: T) => string;
  /** Control propio de cada fila (por ejemplo, el recargo del medio de pago). */
  extra?: (item: T) => ReactNode;
  edita: boolean;
}) {
  const consultas = useQueryClient();
  const toast = useToast();
  const [nuevo, setNuevo] = useState({ codigo: '', nombre: '' });
  const [errores, setErrores] = useState<Errores>(SIN_ERRORES);
  const datos = useQuery({
    queryKey: ['catalogo', ruta],
    queryFn: () => api.get(`/${ruta}`, { esquema: lista(esquema) }),
  });
  const invalidar = () => void consultas.invalidateQueries({ queryKey: ['catalogo', ruta] });
  const crear = useMutation({
    mutationFn: () =>
      api.post(`/${ruta}`, { codigo: nuevo.codigo.trim(), nombre: nuevo.nombre.trim() }),
    onSuccess: () => {
      setNuevo({ codigo: '', nombre: '' });
      setErrores(SIN_ERRORES);
      invalidar();
    },
    onError: (e) => setErrores(erroresDe(e)),
  });
  const alternar = useMutation({
    mutationFn: (item: T) => api.patch(`/${ruta}/${item.id}`, { activo: !item.activo }),
    onSuccess: invalidar,
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo cambiar'),
  });
  return (
    <section className="superficie">
      <h3 className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold">{titulo}</h3>
      <ul className="divide-y divide-slate-100">
        {(datos.data ?? []).map((item) => (
          <li key={item.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="flex-1">
              <span className="font-medium text-slate-900">{item.nombre}</span>
              <span className="ml-2 text-xs text-slate-500">{detalle(item)}</span>
            </span>
            {edita && extra ? extra(item) : null}
            <EstadoActivo activo={item.activo} />
            {edita ? (
              <AccionFila
                icono={item.activo ? 'toggle_on' : 'toggle_off'}
                etiqueta={item.activo ? 'Inactivar' : 'Activar'}
                alPulsar={() => alternar.mutate(item)}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {edita ? (
        <form
          className="flex flex-wrap items-end gap-2 border-t border-slate-100 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            crear.mutate();
          }}
        >
          <Campo
            id={`${ruta}-codigo`}
            etiqueta="Código"
            value={nuevo.codigo}
            error={errores.campos.codigo}
            onChange={(e) => setNuevo({ ...nuevo, codigo: e.target.value })}
          />
          <div className="flex-1">
            <Campo
              id={`${ruta}-nombre`}
              etiqueta="Nombre"
              value={nuevo.nombre}
              error={errores.campos.nombre ?? errores.general ?? undefined}
              onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
            />
          </div>
          <Boton type="submit" variante="secundario" icono="add" cargando={crear.isPending}>
            Agregar
          </Boton>
        </form>
      ) : null}
    </section>
  );
}

/** Porcentaje que se cobra de más con ese medio; rige para los cobros que se registren desde ahora. */
function RecargoMedio({ medio }: { medio: MedioPagoRespuesta }) {
  const consultas = useQueryClient();
  const toast = useToast();
  const [pct, setPct] = useState(String(Number(medio.recargo_pct)));
  const limpio = pct.trim().replace(',', '.');
  const valido = /^\d{1,3}(\.\d{1,2})?$/.test(limpio) && Number(limpio) <= 100;
  const cambio = valido && Number(limpio) !== Number(medio.recargo_pct);
  const guardar = useMutation({
    mutationFn: () => api.patch(`/medios-pago/${medio.id}`, { recargo_pct: limpio }),
    onSuccess: () => {
      toast('exito', `Recargo de ${medio.nombre}: ${Number(limpio)} %`);
      void consultas.invalidateQueries({ queryKey: ['catalogo', 'medios-pago'] });
    },
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo cambiar'),
  });
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (cambio) guardar.mutate();
      }}
    >
      <input
        aria-label={`Recargo de ${medio.nombre} en porcentaje`}
        aria-invalid={!valido}
        inputMode="decimal"
        maxLength={6}
        className="cifra w-14 rounded-lg border-campo px-2 py-1 text-right text-sm"
        value={pct}
        onChange={(e) => setPct(e.target.value)}
      />
      <span className="text-xs text-slate-500">%</span>
      {cambio ? (
        <Boton type="submit" variante="secundario" cargando={guardar.isPending}>
          Guardar
        </Boton>
      ) : null}
    </form>
  );
}

/** Con esa razón, la moto que vuelve se propone para mantenimiento. */
function DejaEnMantenimiento({ motivo }: { motivo: MotivoCambioMotoRespuesta }) {
  const consultas = useQueryClient();
  const toast = useToast();
  const guardar = useMutation({
    mutationFn: (a_mantenimiento: boolean) =>
      api.patch(`/motivos-cambio-moto/${motivo.id}`, { a_mantenimiento }),
    onSuccess: () =>
      void consultas.invalidateQueries({ queryKey: ['catalogo', 'motivos-cambio-moto'] }),
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo cambiar'),
  });
  return (
    <label className="flex items-center gap-2 text-xs text-slate-600">
      <input
        type="checkbox"
        className="rounded border-campo"
        checked={motivo.a_mantenimiento}
        disabled={guardar.isPending}
        onChange={(e) => guardar.mutate(e.target.checked)}
      />
      A mantenimiento
    </label>
  );
}

function PestanaCatalogos({ edita }: { edita: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ListaCatalogo
        titulo="Medios de pago"
        ruta="medios-pago"
        esquema={MedioPagoRespuesta}
        edita={edita}
        extra={(m) => <RecargoMedio key={m.recargo_pct} medio={m} />}
        detalle={(m) =>
          [
            m.es_efectivo ? 'Efectivo' : null,
            m.requiere_referencia ? 'Pide referencia' : null,
            Number(m.recargo_pct) > 0 ? `Recargo ${Number(m.recargo_pct)} %` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        }
      />
      <ListaCatalogo
        titulo="Tipos de gasto"
        ruta="tipos-gasto"
        esquema={TipoGastoRespuesta}
        edita={edita}
        detalle={(t) =>
          t.columna_liquidacion === 'almuerzo'
            ? 'Columna almuerzo'
            : t.columna_liquidacion === 'otros_playa'
              ? 'Otros gastos de playa'
              : 'No entra en la liquidación'
        }
      />
      <ListaCatalogo
        titulo="Tipos de novedad"
        ruta="tipos-novedad"
        esquema={TipoNovedadRespuesta}
        edita={edita}
        detalle={(t) =>
          [t.requiere_foto ? 'Pide foto' : null, t.permite_ajuste_valor ? 'Ajusta el valor' : null]
            .filter(Boolean)
            .join(' · ')
        }
      />
      <ListaCatalogo
        titulo="Razones para cambiar la moto en el agua"
        ruta="motivos-cambio-moto"
        esquema={MotivoCambioMotoRespuesta}
        edita={edita}
        extra={(m) => <DejaEnMantenimiento motivo={m} />}
        detalle={(m) => (!edita && m.a_mantenimiento ? 'Deja la moto en mantenimiento' : '')}
      />
    </div>
  );
}

export default function TarifasParametros() {
  const { tienePermiso } = useSesion();
  const [pestana, setPestana] = useState<Pestana>('planes');
  const edita = tienePermiso('M01', 'C');
  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Tarifas y parámetros"
        descripcion="Cada cambio rige desde una fecha; las jornadas ya abiertas conservan sus valores"
      />
      <div role="tablist" className="flex gap-1 border-b border-slate-200">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={pestana === p.id}
            onClick={() => setPestana(p.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${pestana === p.id ? 'border-primario text-primario' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {p.texto}
          </button>
        ))}
      </div>
      {pestana === 'planes' ? <PestanaPlanes edita={edita} /> : null}
      {pestana === 'parametros' ? <PestanaParametros edita={edita} /> : null}
      {pestana === 'planillera' ? <PestanaPlanillera edita={edita} /> : null}
      {pestana === 'catalogos' ? <PestanaCatalogos edita={tienePermiso('M01', 'A')} /> : null}
    </div>
  );
}
