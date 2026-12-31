// T117 · O-08 Dron (RF-030, RN-10, SRS 7.4): registros del día con Operador, Descripción, Valor producido,
// % empresa, Empresa, Operador y Pagos; KPIs Producido y Empresa; formulario con pagos por medio.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  type JornadaRespuesta,
  ListadoDron,
  RegistroDronRespuesta,
  type RegistroDronRespuesta as Registro,
} from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../../comun/componentes/EstadoVacio.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { type Columna, Tabla, type TamanoPagina } from '../../comun/componentes/Tabla.js';
import { TarjetaKpi } from '../../comun/componentes/TarjetaKpi.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearHora, formatearMonto } from '../../comun/formato.js';
import { useSesion, useYo } from '../../comun/sesion/ContextoSesion.js';
import { AvisoRecargo } from '../../playa/componentes/AvisoRecargo.js';
import { recargoDePago } from '../../playa/logica.js';
import { useJornada } from '../../playa/hooks/useJornada.js';
import { Campo, Selector } from '../comun/Campo.js';
import { AccionFila, Encabezado } from '../comun/Encabezado.js';
import { consulta, erroresDe } from '../comun/formularios.js';
import { SelectorFecha, useJornadaDelDia } from '../comun/jornada.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import { MOTIVO_ANULACION, puedeAnular } from '../comun/registros.js';
import {
  cuerpoDron,
  type FormularioDron,
  type LineaDron,
  problemaDron,
  repartoDron,
  sumaLineas,
  totalAPagar,
} from './registroDron.js';

export default function Dron() {
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const toast = useToast();
  const consultas = useQueryClient();
  const { fecha, setFecha, hoy, jornada, cargando } = useJornadaDelDia();
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<TamanoPagina>(25);
  const [nuevo, setNuevo] = useState(false);
  const [anular, setAnular] = useState<Registro | null>(null);
  const qs = consulta({ jornada_id: jornada?.id, pagina, tamano });
  const listado = useQuery({
    queryKey: ['dron', jornada?.id, qs],
    enabled: !!jornada,
    queryFn: () => api.get(`/registros-dron${qs}`, { esquema: ListadoDron }),
  });
  const refrescar = () => void consultas.invalidateQueries({ queryKey: ['dron'] });
  const anulacion = useMutation({
    mutationFn: ({ r, motivo }: { r: Registro; motivo: string }) =>
      api.post(`/registros-dron/${r.id}/anular`, { motivo }, { esquema: RegistroDronRespuesta }),
    onSuccess: () => {
      toast('exito', 'Registro del dron anulado');
      setAnular(null);
      refrescar();
    },
    onError: (e) => toast('error', e.message),
  });
  const registra =
    tienePermiso('M13', 'C') && jornada?.estado === 'abierta' && jornada.fecha === hoy;

  const columnas = (j: JornadaRespuesta): Columna<Registro>[] => [
    {
      clave: 'hora',
      titulo: 'Hora',
      celda: (r) => <span className="cifra">{formatearHora(r.creado_en)}</span>,
    },
    {
      clave: 'operador_nombre',
      titulo: 'Operador',
      celda: (r) => (
        <span
          className={r.anulado ? 'text-slate-500 line-through' : ''}
          title={r.anulado_motivo ?? undefined}
        >
          {r.operador_nombre}
        </span>
      ),
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (r) =>
        r.servicio
          ? `Con el alquiler de ${r.servicio.cliente ?? r.servicio.moto ?? 'un cliente'}${r.servicio.cliente && r.servicio.moto ? ` (${r.servicio.moto})` : ''}`
          : (r.descripcion ?? '—'),
    },
    {
      clave: 'producido',
      titulo: 'Valor producido',
      numerica: true,
      celda: (r) => formatearMonto(r.valor_producido),
    },
    {
      clave: 'pct',
      titulo: '% empresa',
      numerica: true,
      celda: (r) => `${Number(r.pct_empresa)} %`,
    },
    {
      clave: 'empresa',
      titulo: 'Empresa',
      numerica: true,
      celda: (r) => formatearMonto(r.valor_empresa),
    },
    {
      clave: 'operador',
      titulo: 'Operador',
      numerica: true,
      celda: (r) => formatearMonto(r.valor_operador),
    },
    {
      clave: 'pagos',
      titulo: 'Pagos',
      celda: (r) =>
        r.pagos.length === 0
          ? '—'
          : r.pagos
              .map(
                (p) =>
                  `${p.medio_pago.nombre} ${formatearMonto(p.valor)}${Number(p.recargo) > 0 ? ` + recargo ${formatearMonto(p.recargo)}` : ''}`,
              )
              .join(' · '),
    },
    {
      clave: 'acciones',
      titulo: '',
      celda: (r) =>
        !r.anulado &&
        puedeAnular(
          yo,
          tienePermiso('M13', 'N'),
          { registradoPor: r.creado_por.id, fechaJornada: j.fecha },
          hoy,
        ) ? (
          <div className="flex justify-end">
            <AccionFila icono="block" etiqueta="Anular" peligro alPulsar={() => setAnular(r)} />
          </div>
        ) : null,
    },
  ];

  const kpis = listado.data?.kpis;
  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Dron"
        descripcion="Lo producido por el servicio de dron y el porcentaje de la empresa"
        acciones={
          <>
            <SelectorFecha fecha={fecha} hoy={hoy} alCambiar={setFecha} />
            {registra ? (
              <Boton icono="add" onClick={() => setNuevo(true)}>
                Registrar
              </Boton>
            ) : null}
          </>
        }
      />
      {cargando ? (
        <EsqueletoFilas />
      ) : !jornada ? (
        <EstadoVacio icono="event_busy" titulo="No hay jornada ese día" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <TarjetaKpi
              rotulo="Producido"
              icono="flight"
              valor={kpis ? formatearMonto(kpis.producido) : '—'}
            />
            <TarjetaKpi
              rotulo="Empresa"
              icono="storefront"
              tono="exito"
              valor={kpis ? formatearMonto(kpis.empresa) : '—'}
            />
            <TarjetaKpi
              rotulo="Operador"
              icono="person"
              valor={kpis ? formatearMonto(kpis.operador) : '—'}
            />
          </div>
          {listado.isLoading ? (
            <EsqueletoFilas />
          ) : (
            <Tabla
              columnas={columnas(jornada)}
              filas={listado.data?.datos ?? []}
              claveFila={(r) => r.id}
              total={listado.data?.total ?? 0}
              pagina={pagina}
              tamano={tamano}
              alCambiarPagina={setPagina}
              alCambiarTamano={(t) => {
                setTamano(t);
                setPagina(1);
              }}
              vacio="No hay registros del dron en esta jornada"
            />
          )}
        </>
      )}
      {nuevo ? (
        <FormularioDronPanel
          alCerrar={() => setNuevo(false)}
          alGuardar={() => {
            setNuevo(false);
            refrescar();
          }}
        />
      ) : null}
      <ModalConfirmacion
        abierto={anular !== null}
        titulo="Anular registro del dron"
        resumen={`${anular?.operador_nombre ?? ''}: ${anular ? formatearMonto(anular.valor_producido) : ''}. Se anulan también sus pagos.`}
        textoConfirmar="Anular"
        variante="peligro"
        pedirMotivo
        motivoMinimo={MOTIVO_ANULACION}
        cargando={anulacion.isPending}
        alConfirmar={(motivo) => anular && anulacion.mutate({ r: anular, motivo: motivo! })}
        alCancelar={() => setAnular(null)}
      />
    </div>
  );
}

const lineaNueva = (medioId: number | null, valor = ''): LineaDron => ({
  clave: crypto.randomUUID(),
  medioId,
  valor,
  referencia: '',
});

function FormularioDronPanel({
  alCerrar,
  alGuardar,
}: {
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const toast = useToast();
  const { data: estado } = useJornada();
  const id = useRef(crypto.randomUUID());
  const medios = estado?.medios_pago ?? [];
  const efectivo = medios.find((m) => m.es_efectivo) ?? medios[0];
  const [f, setF] = useState<FormularioDron>(() => ({
    operador: '',
    descripcion: '',
    producido: '',
    lineas: [lineaNueva(efectivo?.id ?? null)],
  }));
  // Los medios llegan después de montar: el primer pago toma efectivo si aún no tiene medio.
  useEffect(() => {
    if (!efectivo) return;
    setF((x) =>
      x.lineas[0]?.medioId === null
        ? { ...x, lineas: [{ ...x.lineas[0], medioId: efectivo.id }, ...x.lineas.slice(1)] }
        : x,
    );
  }, [efectivo]);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(false);
  const pct = estado?.snapshot.parametros['dron.porcentaje_empresa'] ?? '20';
  const recaudo = estado?.snapshot.parametros['dron.recaudo_en_caja'] ?? true;
  const reparto = repartoDron(f.producido, pct);
  const total = totalAPagar(f.producido, pct, recaudo);
  const problema = problemaDron(f, pct, recaudo, medios);
  const guardar = useMutation({
    mutationFn: () =>
      api.post('/registros-dron', cuerpoDron(id.current, f), { esquema: RegistroDronRespuesta }),
    onSuccess: (r) => {
      toast(
        'exito',
        `Dron: ${formatearMonto(r.valor_producido)}; empresa ${formatearMonto(r.valor_empresa)}`,
      );
      alGuardar();
    },
    onError: (e) => setError(erroresDe(e).general ?? e.message),
  });
  const cambiarLinea = (clave: string, c: Partial<LineaDron>) =>
    setF((x) => ({ ...x, lineas: x.lineas.map((l) => (l.clave === clave ? { ...l, ...c } : l)) }));

  return (
    <PanelLateral
      abierto
      titulo="Registrar dron"
      alCerrar={alCerrar}
      alGuardar={() => {
        setIntento(true);
        setError(null);
        if (!problema) guardar.mutate();
      }}
      guardando={guardar.isPending}
      error={error ?? (intento ? problema : null)}
    >
      <Campo
        id="dron-operador"
        etiqueta="Operador"
        maxLength={120}
        value={f.operador}
        onChange={(e) => setF({ ...f, operador: e.target.value })}
      />
      <Campo
        id="dron-descripcion"
        etiqueta="Descripción (opcional)"
        maxLength={200}
        value={f.descripcion}
        onChange={(e) => setF({ ...f, descripcion: e.target.value })}
      />
      <Campo
        id="dron-producido"
        etiqueta="Valor producido"
        inputMode="numeric"
        value={f.producido}
        onChange={(e) => {
          const producido = e.target.value.replace(/[^\d]/g, '');
          // Con un solo pago, su valor sigue al total mientras no se haya tocado.
          setF((x) => {
            const sugerido = totalAPagar(producido, pct, recaudo);
            const lineas =
              x.lineas.length === 1 && sugerido
                ? [{ ...x.lineas[0]!, valor: String(Math.round(Number(sugerido))) }]
                : x.lineas;
            return { ...x, producido, lineas };
          });
        }}
      />
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-sm">
        <dt className="text-slate-500">Empresa ({Number(pct)} %)</dt>
        <dd className="cifra text-right font-semibold">
          {reparto ? formatearMonto(reparto.empresa) : '—'}
        </dd>
        <dt className="text-slate-500">Operador</dt>
        <dd className="cifra text-right">{reparto ? formatearMonto(reparto.operador) : '—'}</dd>
      </dl>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">
          Pagos ({recaudo ? 'suman lo producido' : 'suman lo de la empresa'})
        </legend>
        {f.lineas.map((l, i) => {
          const medio = medios.find((m) => m.id === l.medioId);
          const conRecargo = recargoDePago(l.valor, medio);
          return (
            <div key={l.clave} className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Selector
                    id={`dron-medio-${i}`}
                    etiqueta="Medio"
                    value={l.medioId ?? ''}
                    onChange={(e) =>
                      cambiarLinea(l.clave, {
                        medioId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    opciones={[
                      { valor: '', texto: 'Seleccione' },
                      ...medios.map((m) => ({ valor: String(m.id), texto: m.nombre })),
                    ]}
                  />
                </div>
                <div className="w-36">
                  <Campo
                    id={`dron-valor-${i}`}
                    etiqueta="Valor"
                    inputMode="numeric"
                    value={l.valor}
                    onChange={(e) =>
                      cambiarLinea(l.clave, { valor: e.target.value.replace(/[^\d]/g, '') })
                    }
                  />
                </div>
                {f.lineas.length > 1 ? (
                  <AccionFila
                    icono="delete"
                    etiqueta="Quitar pago"
                    peligro
                    alPulsar={() =>
                      setF((x) => ({ ...x, lineas: x.lineas.filter((y) => y.clave !== l.clave) }))
                    }
                  />
                ) : null}
              </div>
              {conRecargo ? <AvisoRecargo medio={medio!} {...conRecargo} /> : null}
              {medio?.requiere_referencia ? (
                <Campo
                  id={`dron-referencia-${i}`}
                  etiqueta="Referencia"
                  maxLength={60}
                  value={l.referencia}
                  onChange={(e) => cambiarLinea(l.clave, { referencia: e.target.value })}
                />
              ) : null}
            </div>
          );
        })}
        <div className="flex items-center justify-between text-sm">
          {f.lineas.length < 10 ? (
            <Boton
              type="button"
              variante="secundario"
              icono="add"
              onClick={() => setF((x) => ({ ...x, lineas: [...x.lineas, lineaNueva(null)] }))}
            >
              Agregar otro medio
            </Boton>
          ) : (
            <span />
          )}
          <span className="cifra text-slate-600">
            {formatearMonto(sumaLineas(f.lineas))} de {total ? formatearMonto(total) : '—'}
          </span>
        </div>
      </fieldset>
    </PanelLateral>
  );
}
