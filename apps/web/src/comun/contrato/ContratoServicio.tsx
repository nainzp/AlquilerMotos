// Contrato de un servicio (M-06 y O-05): lo principal en pantalla y el PDF, que es el contrato en curso o, con la
// llegada registrada, el contrato cerrado. Necesita señal: los datos personales no se guardan en el celular.
import { useMutation, useQuery } from '@tanstack/react-query';
import { ContratoRespuesta, type EstadoContrato } from '@malibu/contratos';
import { api } from '../api/cliente.js';
import { Boton } from '../componentes/Boton.js';
import { useToast } from '../componentes/Toast.js';
import { abrirPdf } from '../descargas.js';
import { formatearHora, formatearMonto } from '../formato.js';

const ESTADO: Record<EstadoContrato, { texto: string; clase: string }> = {
  en_curso: { texto: 'En curso', clase: 'bg-amber-50 text-amber-700' },
  cerrado: { texto: 'Cerrado', clase: 'bg-emerald-50 text-emerald-700' },
  anulado: { texto: 'Anulado', clase: 'bg-slate-100 text-slate-700' },
};

export function ContratoServicio({
  servicioId,
  version,
  tactil = false,
}: {
  servicioId: string;
  /** Versión del servicio: al cambiar (ampliación, llegada, cobro) se vuelve a leer. */
  version: number;
  tactil?: boolean;
}) {
  const toast = useToast();
  const consulta = useQuery({
    queryKey: ['servicios', 'contrato', servicioId, version],
    queryFn: () => api.get(`/servicios/${servicioId}/contrato`, { esquema: ContratoRespuesta }),
    // Datos personales: no se conservan en memoria al salir de la pantalla.
    gcTime: 0,
  });
  const pdf = useMutation({
    mutationFn: () => abrirPdf(`/servicios/${servicioId}/contrato.pdf`),
    onError: (e) => toast('error', e instanceof Error ? e.message : 'No se pudo abrir el contrato'),
  });
  const c = consulta.data;
  if (consulta.isError) {
    return (
      <p className="text-sm text-slate-600">
        {consulta.error instanceof Error ? consulta.error.message : 'No se pudo cargar el contrato'}
      </p>
    );
  }
  if (!c) return <p className="text-sm text-slate-500">Cargando el contrato…</p>;
  const filas: [string, string][] = [
    ['Cliente', c.personas[0]?.nombre ?? 'Datos eliminados'],
    ['Firmado', formatearHora(c.firmado_en)],
    [
      'Acompañantes',
      c.personas
        .filter((p) => p.orden > 0)
        .map((p) => p.nombre ?? '—')
        .join(', ') || 'Ninguno',
    ],
    ...(c.con_menor
      ? ([['Acompaña al menor', c.motorista_menor ?? 'Por definir']] as [string, string][])
      : []),
    ['Tiempo inicial', `${c.minutos_iniciales} min`],
    [
      'Tiempo total',
      c.minutos_totales === null ? 'Al devolver la moto' : `${c.minutos_totales} min`,
    ],
    ['Dron', c.usa_dron ? `Sí · ${formatearMonto(c.valor_dron)}` : 'No'],
  ];
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-sm font-semibold">
        Contrato N.º <span className="cifra">{c.numero}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO[c.estado].clase}`}>
          {ESTADO[c.estado].texto}
        </span>
      </p>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        {filas.map(([r, v]) => (
          <div key={r}>
            <dt className="text-xs text-slate-500">{r}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {!c.instrucciones_recibidas ? (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-700">
          El cliente marcó que no recibió las instrucciones.
        </p>
      ) : null}
      <Boton
        tactil={tactil}
        variante="secundario"
        icono="picture_as_pdf"
        className={tactil ? 'w-full' : ''}
        cargando={pdf.isPending}
        onClick={() => pdf.mutate()}
      >
        {c.estado === 'cerrado' ? 'Contrato cerrado (PDF)' : 'Contrato (PDF)'}
      </Boton>
    </div>
  );
}
