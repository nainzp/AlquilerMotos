// T116 · O-07 Gastos y novedades (RF-026 a RF-029, SRS 7.4): pestañas con las columnas del SRS; las
// novedades filtran por estado («Reportadas» por defecto), muestran miniaturas con visor y se aprueban o
// rechazan con comentario. Quien reporta no resuelve, y un ajuste de valor solo lo aprueba el ADM.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  GastoRespuesta,
  type GastoRespuesta as Gasto,
  type JornadaRespuesta,
  NovedadRespuesta,
  type NovedadRespuesta as Novedad,
  Paginado,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { MiniaturaArchivo } from '../../comun/componentes/MiniaturaArchivo.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { type Columna, Tabla, type TamanoPagina } from '../../comun/componentes/Tabla.js';
import { TarjetaKpi } from '../../comun/componentes/TarjetaKpi.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearHora, formatearMonto } from '../../comun/formato.js';
import { useSesion, useYo } from '../../comun/sesion/ContextoSesion.js';
import { AccionFila, Encabezado } from '../comun/Encabezado.js';
import { consulta } from '../comun/formularios.js';
import { Pestanas, SelectorFecha, useJornadaDelDia } from '../comun/jornada.js';
import { accionesNovedad, MOTIVO_ANULACION, puedeAnular } from '../comun/registros.js';
import { PanelServicio } from '../servicios/PanelServicio.js';

type Pestana = 'gastos' | 'novedades';
type FiltroNovedad = 'reportada' | 'aprobada' | 'rechazada' | 'todas';

const ESTADO_NOVEDAD: Record<Novedad['estado'], { texto: string; clases: string }> = {
  reportada: { texto: 'Reportada', clases: 'bg-amber-50 text-amber-700' },
  aprobada: { texto: 'Aprobada', clases: 'bg-emerald-50 text-emerald-700' },
  rechazada: { texto: 'Rechazada', clases: 'bg-slate-100 text-slate-600' },
};

export default function GastosNovedades() {
  const { tienePermiso } = useSesion();
  const { fecha, setFecha, hoy, jornada, cargando } = useJornadaDelDia();
  const vistas = [
    ...(tienePermiso('M11', 'L') ? [{ valor: 'gastos' as const, texto: 'Gastos' }] : []),
    ...(tienePermiso('M12', 'L') ? [{ valor: 'novedades' as const, texto: 'Novedades' }] : []),
  ];
  const [pestana, setPestana] = useState<Pestana>(vistas[0]?.valor ?? 'novedades');
  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Gastos y novedades"
        descripcion="Gastos de playa de la jornada y novedades por resolver"
        acciones={<SelectorFecha fecha={fecha} hoy={hoy} alCambiar={setFecha} />}
      />
      {cargando ? (
        <EsqueletoFilas />
      ) : !jornada ? (
        <EstadoVacio icono="event_busy" titulo="No hay jornada ese día" />
      ) : (
        <>
          {vistas.length > 1 ? (
            <Pestanas valor={pestana} alCambiar={setPestana} opciones={vistas} />
          ) : null}
          {pestana === 'gastos' ? (
            <Gastos jornada={jornada} hoy={hoy} />
          ) : (
            <Novedades jornada={jornada} />
          )}
        </>
      )}
    </div>
  );
}

function Gastos({ jornada, hoy }: { jornada: JornadaRespuesta; hoy: string }) {
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const toast = useToast();
  const consultas = useQueryClient();
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [anular, setAnular] = useState<Gasto | null>(null);
  const qs = consulta({ jornada_id: jornada.id, pagina, tamano });
  const listado = useQuery({
    queryKey: ['gastos', jornada.id, qs],
    queryFn: () => api.get(`/gastos${qs}`, { esquema: Paginado(GastoRespuesta) }),
  });
  const anulacion = useMutation({
    mutationFn: ({ g, motivo }: { g: Gasto; motivo: string }) =>
      api.post(`/gastos/${g.id}/anular`, { motivo }, { esquema: GastoRespuesta }),
    onSuccess: () => {
      toast('exito', 'Gasto anulado');
      setAnular(null);
      void consultas.invalidateQueries({ queryKey: ['gastos', jornada.id] });
    },
    onError: (e) => toast('error', e.message),
  });
  const vigentes = (listado.data?.datos ?? []).filter((g) => !g.anulado);
  const suma = (filtro: (g: Gasto) => boolean) =>
    vigentes
      .filter(filtro)
      .reduce((s, g) => s + Number(g.valor), 0)
      .toFixed(2);

  const columnas: Columna<Gasto>[] = [
    {
      clave: 'hora',
      titulo: 'Hora',
      celda: (g) => <span className="cifra">{formatearHora(g.registrado_en)}</span>,
    },
    { clave: 'tipo', titulo: 'Tipo', celda: (g) => g.tipo.nombre },
    { clave: 'moto', titulo: 'Moto', celda: (g) => g.moto?.nombre ?? '—' },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (g) => (
        <span
          className={g.anulado ? 'text-slate-400 line-through' : ''}
          title={g.anulado_motivo ?? undefined}
        >
          {g.descripcion}
        </span>
      ),
    },
    { clave: 'valor', titulo: 'Valor', numerica: true, celda: (g) => formatearMonto(g.valor) },
    { clave: 'medio', titulo: 'Medio', celda: (g) => g.medio_pago?.nombre ?? 'No sale de caja' },
    {
      clave: 'soporte',
      titulo: 'Soporte',
      celda: (g) =>
        g.soporte_id ? <MiniaturaArchivo id={g.soporte_id} etiqueta="soporte" /> : '—',
    },
    { clave: 'registro', titulo: 'Registró', celda: (g) => g.registrado_por.nombre ?? '—' },
    {
      clave: 'acciones',
      titulo: '',
      celda: (g) =>
        g.anulado ? (
          <span className="text-xs text-slate-500">Anulado</span>
        ) : puedeAnular(
            yo,
            tienePermiso('M11', 'N'),
            { registradoPor: g.registrado_por.id, fechaJornada: jornada.fecha },
            hoy,
          ) ? (
          <div className="flex justify-end">
            <AccionFila icono="block" etiqueta="Anular" peligro alPulsar={() => setAnular(g)} />
          </div>
        ) : null,
    },
  ];

  if (listado.isLoading) return <EsqueletoFilas />;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <TarjetaKpi
          rotulo="Gastos de la página"
          icono="receipt"
          valor={formatearMonto(suma(() => true))}
        />
        <TarjetaKpi
          rotulo="Cargados a las motos"
          icono="two_wheeler"
          valor={formatearMonto(suma((g) => !!g.tipo.columna_liquidacion))}
        />
        <TarjetaKpi
          rotulo="Salieron de la caja"
          icono="point_of_sale"
          tono="alerta"
          valor={formatearMonto(suma((g) => !!g.medio_pago))}
        />
      </div>
      <Tabla
        columnas={columnas}
        filas={listado.data?.datos ?? []}
        claveFila={(g) => g.id}
        total={listado.data?.total ?? 0}
        pagina={pagina}
        tamano={tamano}
        alCambiarPagina={setPagina}
        alCambiarTamano={(t) => {
          setTamano(t);
          setPagina(1);
        }}
        vacio="No hay gastos en esta jornada"
      />
      <ModalConfirmacion
        abierto={anular !== null}
        titulo="Anular gasto"
        resumen={`${anular?.tipo.nombre ?? ''} por ${anular ? formatearMonto(anular.valor) : ''}${anular?.moto ? ` (${anular.moto.nombre})` : ''}. Deja de contar en la liquidación y en la caja.`}
        textoConfirmar="Anular"
        variante="peligro"
        pedirMotivo
        motivoMinimo={MOTIVO_ANULACION}
        cargando={anulacion.isPending}
        alConfirmar={(motivo) => anular && anulacion.mutate({ g: anular, motivo: motivo! })}
        alCancelar={() => setAnular(null)}
      />
    </div>
  );
}

function Novedades({ jornada }: { jornada: JornadaRespuesta }) {
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const toast = useToast();
  const consultas = useQueryClient();
  const [estado, setEstado] = useState<FiltroNovedad>('reportada');
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [resolver, setResolver] = useState<{ n: Novedad; decision: 'aprobar' | 'rechazar' } | null>(
    null,
  );
  const [servicio, setServicio] = useState<string | null>(null);
  const qs = consulta({ jornada_id: jornada.id, estado, pagina, tamano });
  const listado = useQuery({
    queryKey: ['novedades', jornada.id, qs],
    queryFn: () => api.get(`/novedades${qs}`, { esquema: Paginado(NovedadRespuesta) }),
  });
  const resolucion = useMutation({
    mutationFn: ({
      n,
      decision,
      comentario,
    }: {
      n: Novedad;
      decision: string;
      comentario: string;
    }) =>
      api.post(
        `/novedades/${n.id}/resolver`,
        { decision, comentario },
        { esquema: NovedadRespuesta },
      ),
    onSuccess: (n) => {
      toast('exito', `Novedad ${n.estado === 'aprobada' ? 'aprobada' : 'rechazada'}`);
      setResolver(null);
      void consultas.invalidateQueries({ queryKey: ['novedades', jornada.id] });
      void consultas.invalidateQueries({ queryKey: ['jornada'] });
    },
    onError: (e) => toast('error', e.message),
  });

  const columnas: Columna<Novedad>[] = [
    {
      clave: 'hora',
      titulo: 'Hora',
      celda: (n) => <span className="cifra">{formatearHora(n.reportado_en)}</span>,
    },
    { clave: 'tipo', titulo: 'Tipo', celda: (n) => n.tipo.nombre },
    { clave: 'moto', titulo: 'Moto', celda: (n) => n.moto?.nombre ?? '—' },
    {
      clave: 'servicio',
      titulo: 'Servicio',
      celda: (n) =>
        !n.servicio_id ? (
          '—'
        ) : tienePermiso('M07', 'L') ? (
          <button
            type="button"
            className="text-primario underline"
            onClick={() => setServicio(n.servicio_id)}
          >
            Ver
          </button>
        ) : (
          'Sí'
        ),
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (n) => (
        <span className="line-clamp-2 max-w-xs" title={n.descripcion}>
          {n.descripcion}
        </span>
      ),
    },
    {
      clave: 'ajuste',
      titulo: 'Ajuste',
      numerica: true,
      celda: (n) => (Number(n.valor_ajuste) === 0 ? '—' : formatearMonto(n.valor_ajuste)),
    },
    {
      clave: 'fotos',
      titulo: 'Fotos',
      celda: (n) =>
        n.archivos.length === 0 ? (
          '—'
        ) : (
          <div className="flex gap-1">
            {n.archivos.map((a, i) => (
              <MiniaturaArchivo key={a} id={a} etiqueta={`foto ${i + 1}`} />
            ))}
          </div>
        ),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (n) => (
        <span
          title={
            n.comentario_resolucion
              ? `${n.resuelto_por?.nombre ?? ''}: ${n.comentario_resolucion}`
              : undefined
          }
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTADO_NOVEDAD[n.estado].clases}`}
        >
          {ESTADO_NOVEDAD[n.estado].texto}
        </span>
      ),
    },
    { clave: 'reporto', titulo: 'Reportó', celda: (n) => n.reportado_por.nombre ?? '—' },
    {
      clave: 'acciones',
      titulo: '',
      celda: (n) => {
        const a = accionesNovedad(yo, tienePermiso('M12', 'P'), {
          estado: n.estado,
          reportadoPor: n.reportado_por.id,
          valorAjuste: n.valor_ajuste,
        });
        return (
          <div className="flex justify-end">
            {a.aprobar ? (
              <AccionFila
                icono="task_alt"
                etiqueta="Aprobar"
                alPulsar={() => setResolver({ n, decision: 'aprobar' })}
              />
            ) : null}
            {a.rechazar ? (
              <AccionFila
                icono="cancel"
                etiqueta="Rechazar"
                peligro
                alPulsar={() => setResolver({ n, decision: 'rechazar' })}
              />
            ) : null}
          </div>
        );
      },
    },
  ];

  const n = resolver?.n;
  const conAjuste = n && Number(n.valor_ajuste) !== 0;
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-slate-600">
        Estado
        <select
          className="rounded-lg border-slate-200 text-sm"
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value as FiltroNovedad);
            setPagina(1);
          }}
        >
          <option value="reportada">Reportadas</option>
          <option value="aprobada">Aprobadas</option>
          <option value="rechazada">Rechazadas</option>
          <option value="todas">Todas</option>
        </select>
      </label>
      {listado.isLoading ? (
        <EsqueletoFilas />
      ) : (
        <Tabla
          columnas={columnas}
          filas={listado.data?.datos ?? []}
          claveFila={(x) => x.id}
          total={listado.data?.total ?? 0}
          pagina={pagina}
          tamano={tamano}
          alCambiarPagina={setPagina}
          alCambiarTamano={(t) => {
            setTamano(t);
            setPagina(1);
          }}
          vacio={estado === 'reportada' ? 'No hay novedades por resolver' : 'No hay novedades'}
        />
      )}
      <ModalConfirmacion
        abierto={resolver !== null}
        titulo={resolver?.decision === 'aprobar' ? 'Aprobar novedad' : 'Rechazar novedad'}
        resumen={`${n?.tipo.nombre ?? ''}${n?.moto ? ` · ${n.moto.nombre}` : ''}: ${n?.descripcion ?? ''}${
          conAjuste
            ? resolver?.decision === 'aprobar'
              ? ` El ajuste de ${formatearMonto(n.valor_ajuste)} se aplica al valor del servicio.`
              : ` El ajuste de ${formatearMonto(n.valor_ajuste)} no se aplica.`
            : ''
        }`}
        textoConfirmar={resolver?.decision === 'aprobar' ? 'Aprobar' : 'Rechazar'}
        variante={resolver?.decision === 'aprobar' ? 'primario' : 'peligro'}
        pedirMotivo
        motivoMinimo={3}
        etiquetaMotivo="Comentario"
        cargando={resolucion.isPending}
        alConfirmar={(comentario) =>
          resolver &&
          resolucion.mutate({ n: resolver.n, decision: resolver.decision, comentario: comentario! })
        }
        alCancelar={() => setResolver(null)}
      />
      {servicio ? <PanelServicio id={servicio} alCerrar={() => setServicio(null)} /> : null}
    </div>
  );
}
