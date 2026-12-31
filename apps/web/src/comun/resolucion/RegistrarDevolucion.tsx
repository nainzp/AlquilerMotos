// RF-074 · Devolver al cliente lo que pagó de más: el valor ya viene calculado, se elige por dónde salió el dinero y
// se anota por qué. El administrador lo registra solo; quien cobra, con el usuario y la contraseña de un administrador.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ServicioDetalle, ServicioRespuesta } from '@malibu/contratos';
import { nombreServicio } from '../../playa/fila.js';
import { useJornada } from '../../playa/hooks/useJornada.js';
import { api, ErrorApi } from '../api/cliente.js';
import { Boton } from '../componentes/Boton.js';
import {
  AUTORIZACION_VACIA,
  autorizacionCompleta,
  CamposAutorizacion,
  cuerpoAutorizacion,
} from '../componentes/CamposAutorizacion.js';
import { EsqueletoFilas } from '../componentes/Esqueleto.js';
import { HojaInferior } from '../componentes/HojaInferior.js';
import { useToast } from '../componentes/Toast.js';
import { formatearMonto } from '../formato.js';
import { useSesion } from '../sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../tiempo-real.js';
import { porDevolver } from './reglas.js';

const NOTA_MINIMA = 5;

export function RegistrarDevolucion({
  servicioId,
  alCerrar,
  alGuardar,
}: {
  servicioId: string;
  alCerrar: () => void;
  alGuardar?: () => void;
}) {
  const { tienePermiso } = useSesion();
  const toast = useToast();
  const consultas = useQueryClient();
  const medios = useJornada().data?.medios_pago ?? [];
  const consulta = useQuery({
    queryKey: ['servicios', 'detalle', servicioId],
    queryFn: () => api.get(`/servicios/${servicioId}`, { esquema: ServicioDetalle }),
  });
  // El identificador se conserva entre reintentos: el servidor no la registra dos veces.
  const [id] = useState(() => crypto.randomUUID());
  const [elegido, setElegido] = useState<number | null>(null);
  const [referencia, setReferencia] = useState('');
  const [nota, setNota] = useState('');
  const [autorizacion, setAutorizacion] = useState(AUTORIZACION_VACIA);
  const [error, setError] = useState<string | null>(null);
  const s = consulta.data;
  const valor = s ? porDevolver(s) : null;
  const pideAutorizacion = !tienePermiso('M08', 'N');
  // Se propone el medio por el que pagó.
  const ultimo = s?.pagos.filter((p) => !p.anulado && Number(p.valor) > 0).at(-1)?.medio_pago.id;
  const medioId = elegido ?? (medios.some((m) => m.id === ultimo) ? ultimo! : (medios[0]?.id ?? 0));
  const guardar = useMutation({
    mutationFn: () =>
      api.post(
        `/servicios/${servicioId}/devolucion`,
        {
          id,
          valor,
          medio_pago_id: medioId,
          referencia: referencia.trim() || null,
          nota: nota.trim(),
          ...(pideAutorizacion ? { autorizacion: cuerpoAutorizacion(autorizacion) } : {}),
        },
        { esquema: ServicioRespuesta },
      ),
    onSuccess: () => {
      toast('exito', `Devolución de ${formatearMonto(valor!)} registrada`);
      for (const queryKey of [['servicios'], ['novedades'], ['cierre'], ['caja'], CLAVE_JORNADA]) {
        void consultas.invalidateQueries({ queryKey });
      }
      alCerrar();
      alGuardar?.();
    },
    onError: (e) => {
      setError(e.message);
      if (e instanceof ErrorApi && e.estado === 409) void consulta.refetch();
    },
  });
  const listo =
    valor !== null &&
    medioId > 0 &&
    nota.trim().length >= NOTA_MINIMA &&
    (referencia.trim() === '' || referencia.trim().length >= 4) &&
    (!pideAutorizacion || autorizacionCompleta(autorizacion));
  const campo = 'mt-1 block min-h-tactil w-full rounded-lg border-campo';
  return (
    <HojaInferior
      abierta
      titulo="Registrar devolución"
      alCerrar={alCerrar}
      pie={
        <Boton
          className="w-full"
          icono="undo"
          disabled={!listo}
          cargando={guardar.isPending}
          onClick={() => {
            setError(null);
            guardar.mutate();
          }}
        >
          {valor ? `Registrar devolución de ${formatearMonto(valor)}` : 'Registrar devolución'}
        </Boton>
      }
    >
      {consulta.isError ? (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
          {consulta.error.message}
        </p>
      ) : !s ? (
        <EsqueletoFilas />
      ) : valor === null ? (
        <p className="text-sm text-slate-600">
          {nombreServicio(s)} no tiene dinero por devolver: el saldo es {formatearMonto(s.saldo)}.
        </p>
      ) : (
        <div className="space-y-4">
          {error ? (
            <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
              {error}
            </p>
          ) : null}
          <div className="rounded-lg bg-slate-50 p-4 text-center">
            <p className="text-sm text-slate-600">
              {nombreServicio(s)}
              {s.cliente_nombre && s.moto ? ` · ${s.cliente_nombre}` : ''} pagó de más
            </p>
            <p className="cifra text-3xl font-bold">{formatearMonto(valor)}</p>
          </div>
          <label className="block text-sm">
            ¿Por dónde salió el dinero?
            <select
              className={campo}
              value={medioId}
              onChange={(e) => setElegido(Number(e.target.value))}
            >
              {medios.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Referencia (opcional)
            <input
              autoComplete="off"
              maxLength={60}
              className={campo}
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            Por qué se devuelve
            <textarea
              rows={2}
              maxLength={500}
              className="mt-1 block w-full rounded-lg border-campo"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </label>
          {pideAutorizacion ? (
            <CamposAutorizacion
              titulo="Autorización del administrador"
              de="del administrador"
              valor={autorizacion}
              alCambiar={setAutorizacion}
            />
          ) : null}
          <p className="text-xs text-slate-500">
            Se descuenta de la caja en ese medio, el saldo queda en $0 y las novedades de devolución
            de este alquiler quedan resueltas.
          </p>
        </div>
      )}
    </HojaInferior>
  );
}
