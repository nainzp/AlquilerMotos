// T166 · O-15 Reportes (RF-049, RF-050, RNF-04, SRS 7.4): resumen diario de una jornada y reportes por
// rango con sus filtros, en PDF y Excel; los que tardan se preparan en segundo plano y se siguen aquí.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  EmpleadoRespuesta,
  type FormatoReporte,
  HistorialExportaciones,
  MotoRespuesta,
  Paginado,
  type TipoReporte,
  TrabajoReporte,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { descargarArchivo, guardarArchivo } from '../../comun/descargas.js';
import { formatearFecha, formatearHora } from '../../comun/formato.js';
import { useYo } from '../../comun/sesion/ContextoSesion.js';
import { Campo, Interruptor, Selector } from '../comun/Campo.js';
import { Encabezado } from '../comun/Encabezado.js';
import { SelectorFecha, useJornadaDelDia } from '../comun/jornada.js';
import {
  type Filtro,
  nombreReporte,
  problemaRango,
  rangosRapidos,
  type Rango,
  REPORTES,
} from './catalogo.js';

const CLAVE_HISTORIAL = ['reportes', 'exportaciones'] as const;

export default function Reportes() {
  const yo = useYo();
  // La matriz da los reportes por rango a la oficina; el jefe de playa exporta el resumen del día.
  const porRango = yo.rol === 'administrador' || yo.rol === 'secretaria';
  return (
    <div className="space-y-6">
      <Encabezado titulo="Reportes" descripcion="Resumen diario y reportes por rango de fechas" />
      <ResumenDiario />
      {porRango ? <PorRango /> : null}
      <Historial />
    </div>
  );
}

/** Botones PDF y Excel de una tarjeta; el que se pulsó muestra el avance. */
function BotonesFormato({
  nombre,
  enCurso,
  deshabilitados = false,
  alPedir,
}: {
  nombre: string;
  enCurso: FormatoReporte | null;
  deshabilitados?: boolean;
  alPedir: (f: FormatoReporte) => void;
}) {
  return (
    <div className="flex gap-2">
      {(
        [
          ['pdf', 'PDF', 'picture_as_pdf'],
          ['xlsx', 'Excel', 'table_view'],
        ] as const
      ).map(([formato, texto, icono]) => (
        <Boton
          key={formato}
          variante="secundario"
          icono={icono}
          aria-label={`${nombre} en ${texto}`}
          cargando={enCurso === formato}
          disabled={deshabilitados || enCurso !== null}
          onClick={() => alPedir(formato)}
        >
          {texto}
        </Boton>
      ))}
    </div>
  );
}

function ResumenDiario() {
  const toast = useToast();
  const consultas = useQueryClient();
  const { fecha, setFecha, hoy, jornada, cargando } = useJornadaDelDia();
  const bajar = useMutation({
    mutationFn: (f: FormatoReporte) =>
      descargarArchivo(`/jornadas/${jornada!.id}/reportes/resumen.${f}`),
    onError: (e) => toast('error', e.message),
    onSettled: () => void consultas.invalidateQueries({ queryKey: CLAVE_HISTORIAL }),
  });
  const definitiva = jornada?.estado === 'cerrada';
  return (
    <section className="superficie flex flex-wrap items-center gap-4 p-4">
      <div className="rounded-xl bg-sky-50 p-2.5 text-sky-700">
        <Icono nombre="summarize" />
      </div>
      <div className="min-w-56 flex-1">
        <h2 className="font-semibold">Resumen diario</h2>
        <p className="text-sm text-slate-500">
          Liquidación por moto, servicios, pagos, gastos, novedades, dron y beneficiarios.
        </p>
        <p className="mt-1 text-sm" role="status">
          {cargando ? (
            <span className="text-slate-500">Buscando la jornada…</span>
          ) : !jornada ? (
            <span className="text-slate-500">No hay jornada ese día.</span>
          ) : definitiva ? (
            <span className="text-emerald-700">
              Jornada cerrada: liquidación definitiva v{jornada.version_liquidacion}.
            </span>
          ) : (
            <span className="text-amber-700">
              Jornada sin cerrar: el archivo sale marcado «PRELIMINAR».
            </span>
          )}
        </p>
      </div>
      <SelectorFecha fecha={fecha} hoy={hoy} alCambiar={setFecha} />
      <BotonesFormato
        nombre="Resumen diario"
        enCurso={bajar.isPending ? bajar.variables : null}
        deshabilitados={!jornada}
        alPedir={(f) => bajar.mutate(f)}
      />
    </section>
  );
}

const TIPOS_BENEFICIARIO = [
  { valor: '', texto: 'Todos los beneficiarios' },
  { valor: 'dueno', texto: 'Dueños' },
  { valor: 'motorista', texto: 'Motoristas' },
  { valor: 'planillero', texto: 'Planilleros' },
];

function PorRango() {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const rapidos = rangosRapidos(hoy);
  const [rango, setRango] = useState<Rango>(rapidos[2]!.rango);
  const [preliminar, setPreliminar] = useState(false);
  const problema = problemaRango(rango);
  const motos = useQuery({
    queryKey: ['reportes', 'motos'],
    queryFn: () => api.get('/motos?estado=todos&tamano=50', { esquema: Paginado(MotoRespuesta) }),
  });
  const motoristas = useQuery({
    queryKey: ['reportes', 'motoristas'],
    queryFn: () =>
      api.get('/empleados?estado=todos&tamano=50', { esquema: Paginado(EmpleadoRespuesta) }),
  });
  const opciones: Record<Filtro, { valor: string; texto: string }[]> = {
    moto: [
      { valor: '', texto: 'Todas las motos' },
      ...(motos.data?.datos ?? []).map((m) => ({ valor: m.id, texto: m.nombre })),
    ],
    motorista: [
      { valor: '', texto: 'Todos los motoristas' },
      ...(motoristas.data?.datos ?? [])
        .filter((x) => x.cargo === 'motorista')
        .map((x) => ({ valor: x.id, texto: x.nombre_completo })),
    ],
    tipo_beneficiario: TIPOS_BENEFICIARIO,
  };
  return (
    <section className="space-y-4" aria-label="Reportes por rango">
      <div className="superficie flex flex-wrap items-end gap-3 p-4">
        <Campo
          id="desde"
          etiqueta="Desde"
          type="date"
          max={hoy}
          value={rango.desde}
          onChange={(e) => setRango({ ...rango, desde: e.target.value })}
        />
        <Campo
          id="hasta"
          etiqueta="Hasta"
          type="date"
          max={hoy}
          value={rango.hasta}
          onChange={(e) => setRango({ ...rango, hasta: e.target.value })}
        />
        <div className="flex flex-wrap gap-2 pb-0.5">
          {rapidos.map((r) => {
            const activo = r.rango.desde === rango.desde && r.rango.hasta === rango.hasta;
            return (
              <button
                key={r.texto}
                type="button"
                aria-pressed={activo}
                onClick={() => setRango(r.rango)}
                className={`rounded-full border px-3 py-1.5 text-sm ${activo ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white text-slate-600'}`}
              >
                {r.texto}
              </button>
            );
          })}
        </div>
        <div className="pb-2">
          <Interruptor
            etiqueta="Incluir preliminar"
            marcado={preliminar}
            alCambiar={setPreliminar}
          />
        </div>
        <p className="w-full text-sm">
          {problema ? (
            <span role="alert" className="text-rose-700">
              {problema}
            </span>
          ) : (
            <span className="text-slate-500">
              {preliminar
                ? 'Incluye jornadas sin cerrar: esos archivos salen marcados «PRELIMINAR».'
                : 'Solo liquidaciones definitivas.'}
            </span>
          )}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(REPORTES) as TipoReporte[]).map((tipo) => (
          <TarjetaReporte
            key={tipo}
            tipo={tipo}
            rango={rango}
            preliminar={preliminar}
            bloqueado={problema !== null}
            opciones={opciones}
          />
        ))}
      </div>
    </section>
  );
}

const CAMPO_FILTRO: Record<Filtro, string> = {
  moto: 'moto_id',
  motorista: 'empleado_id',
  tipo_beneficiario: 'tipo_beneficiario',
};
const ETIQUETA_FILTRO: Record<Filtro, string> = {
  moto: 'Moto',
  motorista: 'Motorista',
  tipo_beneficiario: 'Beneficiario',
};

function TarjetaReporte({
  tipo,
  rango,
  preliminar,
  bloqueado,
  opciones,
}: {
  tipo: TipoReporte;
  rango: Rango;
  preliminar: boolean;
  bloqueado: boolean;
  opciones: Record<Filtro, { valor: string; texto: string }[]>;
}) {
  const r = REPORTES[tipo];
  const toast = useToast();
  const consultas = useQueryClient();
  const [filtros, setFiltros] = useState<Partial<Record<Filtro, string>>>({});
  const pedir = useMutation({
    mutationFn: (formato: FormatoReporte) =>
      api.generar(
        `/reportes/${tipo}`,
        {
          ...rango,
          formato,
          incluir_preliminar: preliminar,
          ...Object.fromEntries(r.filtros.map((f) => [CAMPO_FILTRO[f], filtros[f] || null])),
        },
        TrabajoReporte,
      ),
    onSuccess: (res) => {
      if ('trabajo' in res)
        toast('info', `${r.titulo}: se está preparando. Le avisamos cuando esté listo.`);
      else guardarArchivo(res.archivo);
    },
    onError: (e) => toast('error', e.message),
    onSettled: () => void consultas.invalidateQueries({ queryKey: CLAVE_HISTORIAL }),
  });
  return (
    <article className="superficie flex flex-col gap-3 p-4" data-reporte={tipo}>
      <div className="flex items-start gap-3">
        <Icono nombre={r.icono} className="text-primario" />
        <div>
          <h3 className="font-semibold">{r.titulo}</h3>
          <p className="text-sm text-slate-500">{r.descripcion}</p>
        </div>
      </div>
      {r.filtros.map((f) => (
        <Selector
          key={f}
          id={`${tipo}-${f}`}
          etiqueta={ETIQUETA_FILTRO[f]}
          value={filtros[f] ?? ''}
          onChange={(e) => setFiltros({ ...filtros, [f]: e.target.value })}
          opciones={opciones[f]}
        />
      ))}
      <div className="mt-auto">
        <BotonesFormato
          nombre={r.titulo}
          enCurso={pedir.isPending ? pedir.variables : null}
          deshabilitados={bloqueado}
          alPedir={(f) => pedir.mutate(f)}
        />
      </div>
    </article>
  );
}

function Historial() {
  const historial = useQuery({
    queryKey: CLAVE_HISTORIAL,
    queryFn: () => api.get('/reportes/exportaciones', { esquema: HistorialExportaciones }),
    // Mientras haya un reporte en preparación, se sigue su avance.
    refetchInterval: (q) =>
      q.state.data?.trabajos.some((t) => t.estado === 'en_cola' || t.estado === 'en_proceso')
        ? 3_000
        : false,
  });
  const h = historial.data;
  return (
    <section className="space-y-3" aria-label="Historial">
      <h2 className="text-sm font-semibold text-slate-700">Mis exportaciones</h2>
      {historial.isLoading ? (
        <EsqueletoFilas filas={3} />
      ) : !h ? (
        <p className="text-sm text-slate-500">No se pudo cargar el historial.</p>
      ) : (
        <>
          {h.trabajos.length > 0 ? (
            <ul className="superficie divide-y divide-slate-100 text-sm">
              {h.trabajos.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <Icono
                    nombre={
                      t.estado === 'listo'
                        ? 'task_alt'
                        : t.estado === 'fallido'
                          ? 'error'
                          : 'progress_activity'
                    }
                    className={
                      t.estado === 'listo'
                        ? 'text-emerald-700'
                        : t.estado === 'fallido'
                          ? 'text-rose-700'
                          : 'animate-spin text-primario'
                    }
                  />
                  <span className="min-w-48 flex-1">
                    <span className="font-medium">{nombreReporte(t.tipo)}</span>{' '}
                    <span className="text-slate-500">
                      pedido el {formatearFecha(t.creado_en)} a las {formatearHora(t.creado_en)}
                    </span>
                  </span>
                  {t.estado === 'listo' && t.url ? (
                    <a
                      href={t.url}
                      download={t.nombre ?? undefined}
                      className="font-medium text-primario underline"
                    >
                      Descargar
                    </a>
                  ) : (
                    <span className={t.estado === 'fallido' ? 'text-rose-700' : 'text-slate-500'}>
                      {t.estado === 'fallido'
                        ? (t.error ?? 'No se pudo generar')
                        : t.estado === 'en_proceso'
                          ? 'Preparando…'
                          : 'En cola'}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <div
            tabIndex={0}
            className="superficie overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-primario"
          >
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50/80 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Fecha</th>
                  <th className="px-4 py-2.5">Reporte</th>
                  <th className="px-4 py-2.5">Período</th>
                  <th className="px-4 py-2.5">Formato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {h.exportaciones.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      Todavía no ha exportado reportes.
                    </td>
                  </tr>
                ) : (
                  h.exportaciones.map((x) => (
                    <tr key={x.id}>
                      <td className="cifra whitespace-nowrap px-4 py-2">
                        {formatearFecha(x.en)} {formatearHora(x.en)}
                      </td>
                      <td className="px-4 py-2">{nombreReporte(x.reporte)}</td>
                      <td className="cifra whitespace-nowrap px-4 py-2">
                        {!x.desde
                          ? '—'
                          : x.hasta && x.hasta !== x.desde
                            ? `${formatearFecha(x.desde)} a ${formatearFecha(x.hasta)}`
                            : formatearFecha(x.desde)}
                      </td>
                      <td className="px-4 py-2">{x.formato === 'pdf' ? 'PDF' : 'Excel'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
