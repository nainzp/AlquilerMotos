// T114 · M-09 Novedad (RF-027 a RF-029): tipo, moto o servicio (llega prellenado desde el detalle con
// ?servicio=), descripción, ajuste de valor propuesto cuando el tipo lo admite y hasta 5 fotos con vista
// previa y opción de quitar. El ajuste solo se aplica cuando el administrador aprueba la novedad.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { useToast } from '../comun/componentes/Toast.js';
import { formatearHora } from '../comun/formato.js';
import { CLAVE_JORNADA } from '../comun/tiempo-real.js';
import {
  BotonesOpcion,
  BotonFoto,
  type FotoSubida,
  MiniaturaLocal,
  useSubirFoto,
} from './componentes/Formularios.js';
import { nuevoId } from '../offline/cola.js';
import { useOperacion } from '../offline/useOperacion.js';
import { nombreServicio } from './fila.js';
import { useJornada } from './hooks/useJornada.js';
import {
  admiteAjuste,
  cuerpoNovedad,
  type FormularioNovedad,
  MAXIMO_FOTOS,
  problemaNovedad,
} from './registros.js';

type Campos = Omit<FormularioNovedad, 'fotos' | 'subiendo'>;

export default function Novedad() {
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  const [params] = useSearchParams();
  const { data: estado, isLoading } = useJornada();
  const [f, setF] = useState<Campos>({
    tipo: null,
    motoId: null,
    servicioId: params.get('servicio'),
    descripcion: '',
    ajuste: '',
    ajusteNegativo: true,
  });
  const [fotos, setFotos] = useState<FotoSubida[]>([]);
  const [error, setError] = useState<string | null>(null);
  const id = useRef(nuevoId());
  const operar = useOperacion();
  const foto = useSubirFoto('foto_novedad', estado?.jornada.id);
  const cambiar = (c: Partial<Campos>) => setF((x) => ({ ...x, ...c }));

  const servicio = estado?.servicios.find((s) => s.id === f.servicioId) ?? null;
  // Con servicio, la moto es la del servicio (la API rechaza MOTO_NO_COINCIDE).
  const motoId = servicio?.moto?.id ?? f.motoId;
  const formulario: FormularioNovedad = {
    ...f,
    motoId,
    fotos: fotos.length,
    subiendo: foto.subiendo,
  };

  const guardar = useMutation({
    mutationFn: () =>
      operar({
        tipo: 'novedad.crear',
        entidadId: id.current,
        carga: cuerpoNovedad(
          id.current,
          formulario,
          fotos.map((x) => x.id),
        ),
      }),
    onSuccess: (r) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      if (r.encolada) toast('info', 'Novedad guardada: se envía con sus fotos al volver la señal.');
      else
        toast(
          'exito',
          `Novedad reportada: ${r.entidad.tipo.nombre}. El jefe de playa ya fue avisado.`,
        );
      navegar(servicio ? `/playa/servicios/${servicio.id}` : '/playa/registrar', { replace: true });
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'No se pudo reportar la novedad'),
  });

  if (isLoading) return <EsqueletoTarjetas cantidad={2} />;
  if (!estado) return <EstadoVacio icono="wb_sunny" titulo="No hay jornada abierta" />;

  const problema = problemaNovedad(formulario);
  const conAjuste = admiteAjuste(formulario);
  const cupo = MAXIMO_FOTOS - fotos.length;
  const servicios = estado.servicios.filter(
    (s) => s.estado !== 'anulado' && (!f.motoId || s.moto?.id === f.motoId),
  );

  const agregarFotos = async (archivos: File[]) => {
    // Compresión y carga secuenciales para no agotar memoria en celulares (iOS Safari, PERF-10).
    for (const archivo of archivos.slice(0, cupo)) {
      const subida = await foto.subir(archivo);
      if (subida) {
        setFotos((x) => (x.length < MAXIMO_FOTOS ? [...x, subida] : x));
      }
    }
    if (archivos.length > cupo) toast('error', `Solo se admiten ${MAXIMO_FOTOS} fotos`);
  };

  return (
    <div className="space-y-4 pb-40">
      <h1 className="px-1 text-lg font-semibold text-slate-900">Novedad</h1>
      <section className="superficie space-y-4 p-4">
        <BotonesOpcion
          etiqueta="Tipo"
          valor={f.tipo?.id ?? null}
          alCambiar={(v) => cambiar({ tipo: estado.tipos_novedad.find((t) => t.id === v) ?? null })}
          opciones={estado.tipos_novedad.map((t) => ({
            valor: t.id,
            texto: t.nombre,
            detalle: t.requiere_foto ? 'Exige foto' : undefined,
          }))}
        />
        {servicio ? (
          <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 text-sm">
            <span>
              <span className="block font-medium text-slate-900">{nombreServicio(servicio)}</span>
              <span className="text-slate-500">
                {servicio.plan.nombre} · {formatearHora(servicio.creado_en)}
                {servicio.motorista ? ` · ${servicio.motorista.nombre}` : ''}
              </span>
            </span>
            <Boton variante="secundario" onClick={() => cambiar({ servicioId: null })}>
              Quitar
            </Boton>
          </div>
        ) : (
          <>
            <BotonesOpcion
              etiqueta="Moto (opcional)"
              valor={f.motoId}
              alCambiar={(v) => cambiar({ motoId: v })}
              opciones={estado.motos.map((m) => ({ valor: m.moto_id, texto: m.nombre }))}
            />
            {servicios.length > 0 ? (
              <label className="block text-sm">
                Servicio (opcional)
                <select
                  className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
                  value=""
                  onChange={(e) => cambiar({ servicioId: e.target.value || null })}
                >
                  <option value="">Sin servicio</option>
                  {servicios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {nombreServicio(s)} · {s.plan.nombre} · {formatearHora(s.creado_en)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </>
        )}
        <label className="block text-sm">
          Descripción
          <textarea
            rows={4}
            maxLength={1000}
            className="mt-1 block w-full rounded-lg border-campo"
            value={f.descripcion}
            onChange={(e) => cambiar({ descripcion: e.target.value })}
          />
          <span className="text-xs text-slate-500">
            {f.descripcion.trim().length} / 1.000 (mínimo 10)
          </span>
        </label>
        {conAjuste ? (
          <fieldset className="space-y-2">
            <legend className="text-sm text-slate-700">Ajuste de valor propuesto (opcional)</legend>
            <BotonesOpcion
              etiqueta="Sentido"
              valor={f.ajusteNegativo ? 'menos' : 'mas'}
              alCambiar={(v) => v && cambiar({ ajusteNegativo: v === 'menos' })}
              opciones={[
                { valor: 'menos', texto: 'Descuento' },
                { valor: 'mas', texto: 'Cargo' },
              ]}
            />
            <input
              inputMode="numeric"
              aria-label="Valor del ajuste"
              className="cifra block min-h-tactil w-full rounded-lg border-campo text-lg"
              value={f.ajuste}
              onChange={(e) => cambiar({ ajuste: e.target.value.replace(/[^\d]/g, '') })}
            />
            <p className="text-xs text-slate-500">
              Se aplica al servicio solo si el administrador lo aprueba.
            </p>
          </fieldset>
        ) : null}
        <div className="space-y-2">
          <p className="text-sm text-slate-700">
            Fotos ({fotos.length} de {MAXIMO_FOTOS})
          </p>
          {fotos.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {fotos.map((x, i) => (
                <MiniaturaLocal
                  key={x.id}
                  foto={x}
                  etiqueta={`foto ${i + 1}`}
                  alQuitar={() => {
                    foto.liberarVista(x.vista);
                    setFotos((l) => l.filter((y) => y.id !== x.id));
                  }}
                />
              ))}
            </div>
          ) : null}
          {cupo > 0 ? (
            <BotonFoto
              multiple
              texto={foto.subiendo ? 'Subiendo…' : 'Agregar fotos'}
              deshabilitado={foto.subiendo}
              alElegir={(a) => void agregarFotos(a)}
            />
          ) : null}
        </div>
      </section>
      <footer className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white p-3">
        {(error ?? problema) ? (
          <p role="alert" className={`mb-2 text-sm ${error ? 'text-rose-700' : 'text-slate-600'}`}>
            {error ?? problema}
          </p>
        ) : null}
        <Boton
          tactil
          className="w-full"
          disabled={problema !== null}
          cargando={guardar.isPending}
          onClick={() => {
            setError(null);
            guardar.mutate();
          }}
        >
          Reportar novedad
        </Boton>
      </footer>
    </div>
  );
}
