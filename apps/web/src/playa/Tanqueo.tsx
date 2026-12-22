// T112 · M-07 Tanqueo (RF-023): moto, galones con teclado decimal, precio fijo del snapshot de solo
// lectura (principio II), valor calculado y foto del recibo. Mientras el formulario está abierto la moto
// queda «tanqueando» (PATCH /tanqueos/motos/{id}); al salir sin guardar vuelve a «disponible».
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '../comun/api/cliente.js';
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
import { galonesDigitados, problemaTanqueo, valorTanqueo } from './registros.js';

const marcar = (motoId: string, tanqueando: boolean) =>
  api.patch(`/tanqueos/motos/${motoId}`, { tanqueando }).catch(() => undefined);

export default function Tanqueo() {
  const navegar = useNavigate();
  const toast = useToast();
  const consultas = useQueryClient();
  const [params] = useSearchParams();
  const { data: estado, isLoading } = useJornada();
  const [motoId, setMotoId] = useState<string | null>(params.get('moto'));
  const [galones, setGalones] = useState('');
  const [recibo, setRecibo] = useState<FotoSubida | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Mismo id en cada reintento: la API no duplica el tanqueo (idempotencia).
  const id = useRef(nuevoId());
  const guardado = useRef(false);
  const operar = useOperacion();
  const foto = useSubirFoto('recibo_tanqueo', estado?.jornada.id);

  // La moto elegida queda «tanqueando» mientras el formulario está abierto; al guardar la API ya la libera.
  useEffect(() => {
    if (!motoId) return;
    void marcar(motoId, true);
    return () => {
      if (!guardado.current) void marcar(motoId, false);
    };
  }, [motoId]);

  const guardar = useMutation({
    mutationFn: () =>
      operar({
        tipo: 'tanqueo.crear',
        entidadId: id.current,
        carga: {
          id: id.current,
          moto_id: motoId,
          galones: galonesDigitados(galones),
          recibo_id: recibo?.id ?? null,
        },
      }),
    onSuccess: (r) => {
      guardado.current = true;
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      const moto = estado?.motos.find((m) => m.moto_id === motoId)?.nombre ?? '';
      if (r.encolada) toast('info', `Tanqueo de ${moto} guardado: se envía al volver la señal`);
      else toast('exito', `Tanqueo de ${moto}: ${formatearMonto(r.entidad.valor)}`);
      navegar('/playa', { replace: true });
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'No se pudo registrar el tanqueo'),
  });

  if (isLoading) return <EsqueletoTarjetas cantidad={2} />;
  if (!estado) return <EstadoVacio icono="wb_sunny" titulo="No hay jornada abierta" />;

  const precio = estado.snapshot.parametros['gasolina.precio_fijo_galon'] ?? '0';
  const valor = valorTanqueo(galonesDigitados(galones), precio);
  const problema = problemaTanqueo({ motoId, galones, subiendo: foto.subiendo });

  return (
    <div className="space-y-4 pb-40">
      <h1 className="px-1 text-lg font-semibold text-slate-900">Tanqueo</h1>
      <section className="superficie space-y-4 p-4">
        <BotonesOpcion
          etiqueta="Moto"
          valor={motoId}
          alCambiar={setMotoId}
          opciones={estado.motos.map((m) => ({
            valor: m.moto_id,
            texto: m.nombre,
            detalle: m.estado === 'en_agua' ? 'En el agua' : undefined,
            deshabilitada: m.estado === 'en_agua' || m.estado === 'fuera_servicio',
          }))}
        />
        <label className="block text-sm">
          Galones
          <input
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            className="cifra mt-1 block min-h-tactil w-full rounded-lg border-campo text-2xl"
            value={galones}
            onChange={(e) => setGalones(e.target.value.replace(/[^\d.,]/g, ''))}
          />
        </label>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-slate-500">Precio fijo por galón</p>
            <p className="cifra text-lg font-semibold text-slate-900">{formatearMonto(precio)}</p>
            <p className="text-xs text-slate-500">
              Lo fija la configuración; no se cambia en playa.
            </p>
          </div>
          <div className="text-right">
            <p className="text-slate-500">Valor</p>
            <p className="cifra text-2xl font-bold text-primario">
              {valor ? formatearMonto(valor) : '—'}
            </p>
          </div>
        </div>
        {recibo ? (
          <MiniaturaLocal
            foto={recibo}
            etiqueta="recibo"
            alQuitar={() => {
              foto.liberarVista(recibo.vista);
              setRecibo(null);
            }}
          />
        ) : (
          <BotonFoto
            texto={foto.subiendo ? 'Subiendo…' : 'Foto del recibo (opcional)'}
            deshabilitado={foto.subiendo}
            alElegir={async ([archivo]) => setRecibo(await foto.subir(archivo!))}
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
          Guardar tanqueo
        </Boton>
      </footer>
    </div>
  );
}
