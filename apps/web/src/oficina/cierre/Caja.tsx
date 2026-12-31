// T141 · O-09 Caja (RF-039 a RF-041, RN-13 a RN-15, SRS 7.4): esperado por medio de pago, arqueo con lo
// contado y los soportes, diferencia en vivo, descuadres con su novedad y control del resumen final.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  CajaJornada,
  EmpleadoRespuesta,
  type MedioCaja,
  NovedadRespuesta,
  Paginado,
  TipoNovedadRespuesta,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { subirArchivo } from '../../comun/archivos.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearFecha, formatearHora, formatearMonto } from '../../comun/formato.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { Selector } from '../comun/Campo.js';
import { Encabezado } from '../comun/Encabezado.js';
import { erroresDe } from '../comun/formularios.js';
import { SelectorFecha, useJornadaDelDia } from '../comun/jornada.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import {
  CLASES_TONO,
  cuerpoArqueo,
  diferenciaEnVivo,
  ESTADO_CAJA,
  type FilaArqueo,
  filasIniciales,
  validarArqueo,
} from './cierre.js';

const ESTADO_NOVEDAD: Record<string, string> = {
  reportada: 'Por aprobar',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
};

export default function Caja() {
  const { tiempoReal, tienePermiso } = useSesion();
  const consultas = useQueryClient();
  const toast = useToast();
  const { fecha, setFecha, hoy, jornada, cargando } = useJornadaDelDia();
  const caja = useQuery({
    queryKey: ['caja', jornada?.id],
    enabled: !!jornada,
    queryFn: () => api.get(`/jornadas/${jornada!.id}/caja`, { esquema: CajaJornada }),
  });
  const [filas, setFilas] = useState<Record<number, FilaArqueo>>({});
  const [observaciones, setObservaciones] = useState('');
  const [errores, setErrores] = useState<Record<number, string>>({});
  const [subiendo, setSubiendo] = useState<number | null>(null);
  const [descuadre, setDescuadre] = useState<MedioCaja | null>(null);
  const c = caja.data;

  // El formulario se llena con lo guardado cada vez que llega una caja nueva del servidor.
  useEffect(() => {
    if (!c) return;
    setFilas(filasIniciales(c));
    setObservaciones(c.observaciones ?? '');
    setErrores({});
  }, [c]);

  // Cada pago, gasto o compra cambia el esperado (D-6).
  useEffect(() => {
    if (!tiempoReal) return;
    const refrescar = () => void consultas.invalidateQueries({ queryKey: ['caja'] });
    const quitar = [
      tiempoReal.escuchar('caja.actualizada', refrescar, 'aviso:caja'),
      tiempoReal.escuchar('novedad.creada', refrescar, 'aviso:caja-novedad'),
      tiempoReal.escuchar('novedad.resuelta', refrescar, 'aviso:caja-novedad'),
    ];
    return () => quitar.forEach((q) => q());
  }, [tiempoReal, consultas]);

  const guardar = useMutation({
    mutationFn: () =>
      api.put(
        `/jornadas/${jornada!.id}/caja/arqueo`,
        cuerpoArqueo(c!.medios, filas, observaciones),
        {
          esquema: CajaJornada,
        },
      ),
    onSuccess: (nueva) => {
      consultas.setQueryData(['caja', jornada!.id], nueva);
      void consultas.invalidateQueries({ queryKey: ['cierre'] });
      toast('exito', ESTADO_CAJA[nueva.estado].texto);
    },
    onError: (e) => toast('error', erroresDe(e).general ?? e.message),
  });

  const puedeArquear = tienePermiso('M14', 'A') && Boolean(c?.editable);
  const fijar = (id: number, cambio: Partial<FilaArqueo>) =>
    setFilas((f) => ({ ...f, [id]: { contado: '', soporteId: null, ...f[id], ...cambio } }));

  const adjuntar = async (id: number, archivo: File | undefined) => {
    if (!archivo || !jornada) return;
    setSubiendo(id);
    try {
      fijar(id, { soporteId: await subirArchivo(archivo, 'soporte_caja', jornada.id) });
      toast('exito', 'Soporte adjunto');
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'No se pudo subir el soporte');
    } finally {
      setSubiendo(null);
    }
  };

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Caja"
        descripcion="Arqueo por medio de pago frente a lo esperado de la jornada"
        acciones={<SelectorFecha fecha={fecha} hoy={hoy} alCambiar={setFecha} />}
      />
      {cargando || (jornada && caja.isLoading) ? (
        <EsqueletoFilas />
      ) : !jornada ? (
        <EstadoVacio icono="event_busy" titulo="No hay jornada ese día" />
      ) : caja.isError ? (
        <EstadoVacio
          icono="error"
          titulo="No se pudo cargar la caja"
          mensaje={caja.error.message}
        />
      ) : c ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span
              className={`rounded-full px-3 py-1 font-semibold ${CLASES_TONO[ESTADO_CAJA[c.estado].tono]}`}
            >
              {ESTADO_CAJA[c.estado].texto}
            </span>
            <span className="text-slate-500">
              Jornada del {formatearFecha(c.jornada.fecha)} · tolerancia{' '}
              {formatearMonto(c.tolerancia)}
              {c.preparado_por && c.preparado_en
                ? ` · arqueo de ${c.preparado_por.nombre} a las ${formatearHora(c.preparado_en)}`
                : ''}
            </span>
          </div>
          {c.saldos_pendientes > 0 ? (
            <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <Icono nombre="warning" className="!text-base" />
              {c.saldos_pendientes === 1
                ? '1 servicio tiene saldo pendiente: cóbrelo o anúlelo antes del cierre.'
                : `${c.saldos_pendientes} servicios tienen saldo pendiente: cóbrelos o anúlelos antes del cierre.`}
            </p>
          ) : null}
          <div
            tabIndex={0}
            className="superficie overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-primario"
          >
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2.5 text-left font-semibold">
                    Medio
                  </th>
                  {['Ingresos', 'Egresos', 'Esperado', 'Contado', 'Diferencia'].map((t) => (
                    <th key={t} scope="col" className="px-3 py-2.5 text-right font-semibold">
                      {t}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2.5 text-left font-semibold">
                    Soporte y novedad
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {c.medios.map((m) => {
                  const id = m.medio_pago.id;
                  const f = filas[id] ?? { contado: '', soporteId: null };
                  const dif = puedeArquear
                    ? diferenciaEnVivo(m.esperado, f.contado)
                    : m.diferencia === null
                      ? null
                      : Number(m.diferencia);
                  const fuera = dif !== null && Math.abs(dif) > Number(c.tolerancia);
                  return (
                    <tr key={id} className={m.con_movimiento ? '' : 'text-slate-500'}>
                      <td className="whitespace-nowrap px-3 py-2 font-medium">
                        {m.medio_pago.nombre}
                        {m.medio_pago.requiere_soporte_cierre ? (
                          <span className="ml-1 text-xs font-normal text-slate-500">(soporte)</span>
                        ) : null}
                      </td>
                      <td className="cifra px-3 py-2 text-right">
                        {formatearMonto(m.ingresos)}
                        {Number(m.devoluciones) > 0 ? (
                          <span className="block text-xs text-slate-500">
                            ya descuenta {formatearMonto(m.devoluciones)} devueltos
                          </span>
                        ) : null}
                      </td>
                      <td className="cifra px-3 py-2 text-right">{formatearMonto(m.egresos)}</td>
                      <td className="cifra px-3 py-2 text-right font-semibold">
                        {formatearMonto(m.esperado)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {puedeArquear ? (
                          <div>
                            <label className="sr-only" htmlFor={`contado-${id}`}>
                              Contado en {m.medio_pago.nombre}
                            </label>
                            <input
                              id={`contado-${id}`}
                              inputMode="numeric"
                              className={`cifra w-32 rounded-lg text-right text-sm ${errores[id] ? 'border-rose-500' : 'border-campo'}`}
                              value={f.contado}
                              placeholder={m.con_movimiento ? '0' : '—'}
                              aria-invalid={Boolean(errores[id])}
                              aria-describedby={errores[id] ? `contado-${id}-error` : undefined}
                              onChange={(e) => fijar(id, { contado: e.target.value })}
                            />
                            {errores[id] ? (
                              <p id={`contado-${id}-error`} className="mt-1 text-xs text-rose-700">
                                {errores[id]}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="cifra">
                            {m.contado ? formatearMonto(m.contado) : '—'}
                          </span>
                        )}
                      </td>
                      <td
                        className={`cifra px-3 py-2 text-right font-semibold ${
                          dif === null
                            ? 'text-slate-500'
                            : fuera
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {dif === null ? '—' : formatearMonto(dif)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {m.medio_pago.requiere_soporte_cierre && m.con_movimiento ? (
                            f.soporteId ? (
                              <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                                <Icono nombre="attach_file" className="!text-base" /> Soporte
                              </span>
                            ) : puedeArquear ? (
                              <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primario">
                                <Icono nombre="upload_file" className="!text-base" />
                                {subiendo === id ? 'Subiendo…' : 'Adjuntar soporte'}
                                <input
                                  type="file"
                                  accept="image/*,application/pdf"
                                  className="sr-only"
                                  disabled={subiendo !== null}
                                  onChange={(e) => void adjuntar(id, e.target.files?.[0])}
                                />
                              </label>
                            ) : (
                              <span className="text-xs text-rose-700">Sin soporte</span>
                            )
                          ) : null}
                          {m.novedad ? (
                            <span className="text-xs text-slate-600" title={m.novedad.descripcion}>
                              Novedad: {ESTADO_NOVEDAD[m.novedad.estado] ?? m.novedad.estado}
                              {m.novedad.responsable ? ` · ${m.novedad.responsable.nombre}` : ''}
                            </span>
                          ) : m.descuadre && c.editable ? (
                            <button
                              type="button"
                              className="text-xs font-semibold text-rose-700 underline"
                              onClick={() => setDescuadre(m)}
                            >
                              Registrar novedad de descuadre
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                <tr>
                  <td className="px-3 py-2">Totales</td>
                  <td className="cifra px-3 py-2 text-right">
                    {formatearMonto(c.totales.ingresos)}
                  </td>
                  <td className="cifra px-3 py-2 text-right">
                    {formatearMonto(c.totales.egresos)}
                  </td>
                  <td className="cifra px-3 py-2 text-right">
                    {formatearMonto(c.totales.esperado)}
                  </td>
                  <td className="cifra px-3 py-2 text-right">
                    {c.totales.contado ? formatearMonto(c.totales.contado) : '—'}
                  </td>
                  <td className="cifra px-3 py-2 text-right">
                    {c.totales.diferencia ? formatearMonto(c.totales.diferencia) : '—'}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="superficie space-y-3 p-4">
              <h2 className="text-sm font-semibold text-slate-700">Observaciones del arqueo</h2>
              {puedeArquear ? (
                <>
                  <label className="sr-only" htmlFor="observaciones">
                    Observaciones
                  </label>
                  <textarea
                    id="observaciones"
                    rows={3}
                    maxLength={1000}
                    className="block w-full rounded-lg border-campo text-sm"
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                  />
                  <div className="flex justify-end">
                    <Boton
                      icono="save"
                      cargando={guardar.isPending}
                      onClick={() => {
                        const problemas = validarArqueo(c.medios, filas);
                        setErrores(problemas);
                        if (Object.keys(problemas).length === 0) guardar.mutate();
                      }}
                    >
                      Guardar arqueo
                    </Boton>
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-600">{c.observaciones ?? 'Sin observaciones'}</p>
              )}
            </section>
            <Control c={c} />
          </div>
          {descuadre ? (
            <PanelDescuadre
              medio={descuadre}
              diferencia={diferenciaEnVivo(
                descuadre.esperado,
                filas[descuadre.medio_pago.id]?.contado ?? '',
              )}
              alCerrar={() => setDescuadre(null)}
              alGuardar={() => {
                setDescuadre(null);
                void consultas.invalidateQueries({ queryKey: ['caja'] });
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Control de RN-15: vendido + dron en caja − egresos + descuadre = recaudado. */
function Control({ c }: { c: CajaJornada }) {
  const k = c.control;
  return (
    <section className="superficie space-y-3 p-4">
      <h2 className="text-sm font-semibold text-slate-700">Control del resumen final</h2>
      {!k ? (
        <p className="text-sm text-slate-500">Aparece cuando el arqueo esté completo.</p>
      ) : (
        <dl className="space-y-1.5 text-sm">
          {(
            [
              ['Total vendido', k.total_vendido],
              ['+ Dron en caja', k.dron_en_caja],
              ['+ Recargo del datáfono', k.recargos],
              ['− Egresos de caja', k.egresos],
              ['+ Descuadre', k.descuadre],
              ['= Total recaudado', k.total_recaudado],
            ] as const
          ).map(([rotulo, valor]) => (
            <div key={rotulo} className="flex justify-between gap-4 border-b border-slate-100 py-1">
              <dt className="text-slate-600">{rotulo}</dt>
              <dd className="cifra text-right">{formatearMonto(valor)}</dd>
            </div>
          ))}
          <div
            className={`flex items-center gap-2 pt-1 font-semibold ${k.cuadra ? 'text-emerald-700' : 'text-rose-700'}`}
          >
            <Icono nombre={k.cuadra ? 'check_circle' : 'error'} className="!text-base" />
            {k.cuadra
              ? 'El resumen cuadra con lo recaudado'
              : 'El resumen no cuadra con lo recaudado'}
          </div>
        </dl>
      )}
    </section>
  );
}

/** Novedad de descuadre del medio (RF-041): responsable y descripción; la aprueba el administrador. */
function PanelDescuadre({
  medio,
  diferencia,
  alCerrar,
  alGuardar,
}: {
  medio: MedioCaja;
  diferencia: number | null;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const [responsable, setResponsable] = useState('');
  const [descripcion, setDescripcion] = useState(
    diferencia === null
      ? ''
      : `Descuadre de ${formatearMonto(diferencia)} en ${medio.medio_pago.nombre}: `,
  );
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const tipos = useQuery({
    queryKey: ['tipos-novedad'],
    queryFn: () => api.get('/tipos-novedad', { esquema: TipoNovedadRespuesta.array() }),
  });
  const empleados = useQuery({
    queryKey: ['empleados', 'activos'],
    queryFn: () =>
      api.get('/empleados?estado=activos&tamano=50', { esquema: Paginado(EmpleadoRespuesta) }),
  });
  const crear = useMutation({
    mutationFn: () => {
      const tipo = tipos.data?.find((t) => t.codigo === 'descuadre');
      if (!tipo) throw new Error('No existe el tipo de novedad «descuadre»');
      return api.post(
        '/novedades',
        {
          id: crypto.randomUUID(),
          tipo_novedad_id: tipo.id,
          medio_pago_id: medio.medio_pago.id,
          responsable,
          descripcion: descripcion.trim(),
        },
        { esquema: NovedadRespuesta },
      );
    },
    onSuccess: () => {
      toast('exito', 'Novedad registrada: queda por aprobar del administrador');
      alGuardar();
    },
    onError: (e) => {
      const r = erroresDe(e);
      setErrores(r.campos);
      setGeneral(r.general);
    },
  });
  return (
    <PanelLateral
      abierto
      titulo={`Descuadre en ${medio.medio_pago.nombre}`}
      alCerrar={alCerrar}
      guardando={crear.isPending}
      error={general}
      textoGuardar="Registrar novedad"
      alGuardar={() => {
        const p: Record<string, string> = {};
        if (!responsable) p.responsable = 'Elija el responsable';
        if (descripcion.trim().length < 10)
          p.descripcion = 'Describa el descuadre (10 caracteres o más)';
        setErrores(p);
        if (Object.keys(p).length === 0) crear.mutate();
      }}
    >
      <p className="text-sm text-slate-600">
        Guarde primero el arqueo con lo contado. La novedad queda por aprobar del administrador.
      </p>
      <Selector
        id="responsable"
        etiqueta="Responsable"
        value={responsable}
        error={errores.responsable}
        onChange={(e) => setResponsable(e.target.value)}
        opciones={[
          { valor: '', texto: empleados.isLoading ? 'Cargando…' : 'Elija' },
          ...(empleados.data?.datos ?? []).map((x) => ({ valor: x.id, texto: x.nombre_completo })),
        ]}
      />
      <div>
        <label htmlFor="descripcion" className="text-sm text-slate-600">
          Descripción
        </label>
        <textarea
          id="descripcion"
          rows={4}
          maxLength={1000}
          className={`mt-1 block w-full rounded-lg text-sm ${errores.descripcion ? 'border-rose-500' : 'border-campo'}`}
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
        />
        {errores.descripcion ? (
          <p className="mt-1 text-xs text-rose-700">{errores.descripcion}</p>
        ) : null}
      </div>
    </PanelLateral>
  );
}
