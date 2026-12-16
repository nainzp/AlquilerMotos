// T113 · M-08 Gasto (RF-026): tipo con botones, moto cuando el tipo entra en la liquidación, valor,
// descripción, medio de pago si sale de la caja y foto del soporte.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Boton } from '../comun/componentes/Boton.js';
import { EsqueletoTarjetas } from '../comun/componentes/Esqueleto.js';
import { EstadoVacio } from '../comun/componentes/EstadoVacio.js';
import { useToast } from '../comun/componentes/Toast.js';
import { formatearMonto } from '../comun/formato.js';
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
import { useJornada } from './hooks/useJornada.js';
import { cuerpoGasto, type FormularioGasto, problemaGasto } from './registros.js';

export default function Gasto() {
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  const { data: estado, isLoading } = useJornada();
  const [f, setF] = useState<Omit<FormularioGasto, 'subiendo'>>({
    tipo: null,
    motoId: null,
    valor: '',
    descripcion: '',
    saleDeCaja: true,
    medioId: null,
  });
  const [soporte, setSoporte] = useState<FotoSubida | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = useRef(nuevoId());
  const operar = useOperacion();
  const foto = useSubirFoto('soporte_gasto', estado?.jornada.id);
  const cambiar = (c: Partial<typeof f>) => setF((x) => ({ ...x, ...c }));
  // Efectivo queda elegido por defecto mientras no se toque otro medio.
  const efectivo = estado?.medios_pago.find((m) => m.es_efectivo);
  const medioId = f.medioId ?? efectivo?.id ?? null;

  const guardar = useMutation({
    mutationFn: () =>
      operar({
        tipo: 'gasto.crear',
        entidadId: id.current,
        carga: cuerpoGasto(id.current, { ...f, medioId, subiendo: false }, soporte?.id ?? null),
      }),
    onSuccess: (r) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      if (r.encolada)
        toast('info', `${f.tipo?.nombre ?? 'Gasto'} guardado: se envía al volver la señal`);
      else toast('exito', `${r.entidad.tipo.nombre}: ${formatearMonto(r.entidad.valor)}`);
      navegar('/playa/registrar', { replace: true });
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'No se pudo registrar el gasto'),
  });

  if (isLoading) return <EsqueletoTarjetas cantidad={2} />;
  if (!estado) return <EstadoVacio icono="wb_sunny" titulo="No hay jornada abierta" />;

  const formulario: FormularioGasto = { ...f, medioId, subiendo: foto.subiendo };
  const problema = problemaGasto(formulario);
  const entrada = 'mt-1 block min-h-tactil w-full rounded-lg border-slate-200';

  return (
    <div className="space-y-4 pb-40">
      <h1 className="px-1 text-lg font-semibold text-slate-900">Gasto</h1>
      <section className="superficie space-y-4 p-4">
        <BotonesOpcion
          etiqueta="Tipo"
          valor={f.tipo?.id ?? null}
          alCambiar={(v) =>
            cambiar({ tipo: estado.tipos_gasto.find((t) => t.id === v) ?? null, motoId: null })
          }
          opciones={estado.tipos_gasto.map((t) => ({
            valor: t.id,
            texto: t.nombre,
            detalle: t.columna_liquidacion ? 'Por moto' : 'General',
          }))}
        />
        {f.tipo?.columna_liquidacion ? (
          <BotonesOpcion
            etiqueta="Moto"
            valor={f.motoId}
            alCambiar={(v) => cambiar({ motoId: v })}
            opciones={estado.motos.map((m) => ({ valor: m.moto_id, texto: m.nombre }))}
          />
        ) : null}
        <label className="block text-sm">
          Valor
          <input
            inputMode="numeric"
            className={`cifra text-lg ${entrada}`}
            value={f.valor}
            onChange={(e) => cambiar({ valor: e.target.value.replace(/[^\d]/g, '') })}
          />
        </label>
        <label className="block text-sm">
          Descripción
          <input
            maxLength={200}
            className={entrada}
            value={f.descripcion}
            onChange={(e) => cambiar({ descripcion: e.target.value })}
          />
        </label>
        <label className="flex min-h-tactil items-center justify-between text-sm text-slate-700">
          Sale de la caja
          <input
            type="checkbox"
            role="switch"
            className="h-6 w-6 rounded border-slate-300 text-primario"
            checked={f.saleDeCaja}
            onChange={(e) => cambiar({ saleDeCaja: e.target.checked })}
          />
        </label>
        {f.saleDeCaja ? (
          <BotonesOpcion
            etiqueta="Medio de pago"
            columnas={3}
            valor={medioId}
            alCambiar={(v) => cambiar({ medioId: v })}
            opciones={estado.medios_pago.map((m) => ({ valor: m.id, texto: m.nombre }))}
          />
        ) : null}
        {soporte ? (
          <MiniaturaLocal foto={soporte} etiqueta="soporte" alQuitar={() => setSoporte(null)} />
        ) : (
          <BotonFoto
            texto={foto.subiendo ? 'Subiendo…' : 'Foto del soporte (opcional)'}
            deshabilitado={foto.subiendo}
            alElegir={async ([archivo]) => setSoporte(await foto.subir(archivo!))}
          />
        )}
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
          Guardar gasto
        </Boton>
      </footer>
    </div>
  );
}
