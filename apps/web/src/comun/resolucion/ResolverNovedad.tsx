// RF-029 · Resolver una novedad en un solo lugar: quien puede, la aprueba o la rechaza; quien no, ve quién debe
// hacerlo, le envía un aviso o le presta el equipo para que ponga su usuario y contraseña. Una devolución con dinero
// pendiente se resuelve registrando lo que se entregó (RF-074).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AvisoNovedad, NovedadRespuesta } from '@malibu/contratos';
import { api } from '../api/cliente.js';
import { Boton } from '../componentes/Boton.js';
import {
  AUTORIZACION_VACIA,
  autorizacionCompleta,
  CamposAutorizacion,
  cuerpoAutorizacion,
} from '../componentes/CamposAutorizacion.js';
import { HojaInferior } from '../componentes/HojaInferior.js';
import { MiniaturaArchivo } from '../componentes/MiniaturaArchivo.js';
import { useToast } from '../componentes/Toast.js';
import { formatearFecha, formatearHora, formatearMonto } from '../formato.js';
import { useSesion, useYo } from '../sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../tiempo-real.js';
import { accionesNovedad, quienAprueba } from './reglas.js';
import { RegistrarDevolucion } from './RegistrarDevolucion.js';

const COMENTARIO_MINIMO = 3;
type Decision = 'aprobar' | 'rechazar';

export function ResolverNovedad({
  novedad: n,
  alCerrar,
  alResolver,
}: {
  novedad: NovedadRespuesta;
  alCerrar: () => void;
  alResolver?: () => void;
}) {
  const { tienePermiso } = useSesion();
  const yo = useYo();
  const toast = useToast();
  const consultas = useQueryClient();
  const [comentario, setComentario] = useState('');
  const [aqui, setAqui] = useState(false);
  const [autorizacion, setAutorizacion] = useState(AUTORIZACION_VACIA);
  const [avisados, setAvisados] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devolviendo, setDevolviendo] = useState(false);

  const puede = accionesNovedad(yo, tienePermiso('M12', 'P'), {
    estado: n.estado,
    reportadoPor: n.reportado_por.id,
    valorAjuste: n.valor_ajuste,
    tipo: n.tipo.codigo,
  });
  const ajuste = Number(n.valor_ajuste) !== 0;
  const resolver = useMutation({
    mutationFn: (decision: Decision) =>
      aqui
        ? api.post(
            `/novedades/${n.id}/autorizar`,
            {
              decision,
              comentario: comentario.trim(),
              autorizacion: cuerpoAutorizacion(autorizacion),
            },
            { esquema: NovedadRespuesta },
          )
        : api.post(
            `/novedades/${n.id}/resolver`,
            { decision, comentario: comentario.trim() },
            { esquema: NovedadRespuesta },
          ),
    onSuccess: (r) => {
      toast('exito', `Novedad ${r.estado === 'aprobada' ? 'aprobada' : 'rechazada'}`);
      for (const queryKey of [['novedades'], ['servicios'], ['cierre'], CLAVE_JORNADA]) {
        void consultas.invalidateQueries({ queryKey });
      }
      alCerrar();
      alResolver?.();
    },
    onError: (e) => {
      setError(e.message);
      void consultas.invalidateQueries({ queryKey: ['novedades'] });
    },
  });
  const avisar = useMutation({
    mutationFn: () => api.post(`/novedades/${n.id}/avisar`, undefined, { esquema: AvisoNovedad }),
    onSuccess: (r) => setAvisados(r.avisados),
    onError: (e) => setError(e.message),
  });

  if (devolviendo && n.servicio_id) {
    return (
      <RegistrarDevolucion servicioId={n.servicio_id} alCerrar={alCerrar} alGuardar={alResolver} />
    );
  }

  const reportada = n.estado === 'reportada';
  const cobra = tienePermiso('M08', 'N') || tienePermiso('M08', 'C');
  const decide = aqui || puede.aprobar || puede.rechazar;
  const listo =
    comentario.trim().length >= COMENTARIO_MINIMO && (!aqui || autorizacionCompleta(autorizacion));
  const boton = (decision: Decision) => (
    <Boton
      className="flex-1"
      variante={decision === 'aprobar' ? 'primario' : 'peligro'}
      icono={decision === 'aprobar' ? 'task_alt' : 'cancel'}
      disabled={!listo || resolver.isPending}
      cargando={resolver.isPending && resolver.variables === decision}
      onClick={() => {
        setError(null);
        resolver.mutate(decision);
      }}
    >
      {decision === 'aprobar' ? 'Aprobar' : 'Rechazar'}
    </Boton>
  );
  const pie = !reportada ? null : n.devolucion_pendiente ? (
    cobra ? (
      <Boton className="w-full" icono="undo" onClick={() => setDevolviendo(true)}>
        Registrar devolución
      </Boton>
    ) : null
  ) : decide ? (
    <div className="flex gap-2">
      {aqui || puede.rechazar ? boton('rechazar') : null}
      {aqui || puede.aprobar ? boton('aprobar') : null}
    </div>
  ) : null;

  return (
    <HojaInferior
      abierta
      titulo={`Novedad: ${n.tipo.nombre}${n.moto ? ` · ${n.moto.nombre}` : ''}`}
      alCerrar={alCerrar}
      pie={pie}
    >
      <div className="space-y-4 text-sm">
        {error ? (
          <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-700">
            {error}
          </p>
        ) : null}
        <div className="space-y-1">
          <p className="text-xs text-slate-500">
            {formatearFecha(n.reportado_en)} {formatearHora(n.reportado_en)} · Reportó{' '}
            {n.reportado_por.nombre ?? '—'}
          </p>
          <p className="text-slate-900">{n.descripcion}</p>
          {ajuste ? (
            <p>
              Ajuste al valor del servicio:{' '}
              <span className="cifra font-semibold">{formatearMonto(n.valor_ajuste)}</span>
            </p>
          ) : null}
        </div>
        {n.archivos.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {n.archivos.map((a, i) => (
              <MiniaturaArchivo key={a} id={a} etiqueta={`foto ${i + 1}`} />
            ))}
          </div>
        ) : null}
        {!reportada ? (
          <p className="rounded-lg bg-slate-100 p-3 text-slate-700">
            {n.estado === 'aprobada' ? 'Aprobada' : 'Rechazada'} por {n.resuelto_por?.nombre ?? '—'}
            : {n.comentario_resolucion ?? ''}
          </p>
        ) : n.devolucion_pendiente ? (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
            Hay que devolver{' '}
            <span className="cifra font-semibold">{formatearMonto(n.devolucion_pendiente)}</span> al
            cliente. Al registrar la devolución, esta novedad queda resuelta.
          </p>
        ) : (
          <>
            {!puede.aprobar && !aqui ? (
              <div className="space-y-3 rounded-lg bg-amber-50 p-3 text-amber-800">
                <p>{quienAprueba(yo, n)}</p>
                {avisados ? (
                  <p role="status" className="font-semibold">
                    Aviso enviado a {avisados.join(', ')}.
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {avisados ? null : (
                    <Boton
                      tactil
                      variante="secundario"
                      icono="notifications_active"
                      cargando={avisar.isPending}
                      onClick={() => {
                        setError(null);
                        avisar.mutate();
                      }}
                    >
                      Enviarle un aviso
                    </Boton>
                  )}
                  <Boton
                    tactil
                    variante="secundario"
                    icono="person_check"
                    onClick={() => {
                      setError(null);
                      setAqui(true);
                    }}
                  >
                    Aprobar aquí con su contraseña
                  </Boton>
                </div>
              </div>
            ) : null}
            {decide ? (
              <label className="block">
                Comentario
                <textarea
                  rows={2}
                  maxLength={500}
                  className="mt-1 block w-full rounded-lg border-campo"
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                />
                <span className="text-xs text-slate-500">
                  Mínimo {COMENTARIO_MINIMO} caracteres.
                </span>
              </label>
            ) : null}
            {aqui ? (
              <>
                <p className="text-slate-600">{quienAprueba(yo, n)}</p>
                <CamposAutorizacion
                  titulo="Quien aprueba escribe aquí sus datos"
                  de="de quien aprueba"
                  valor={autorizacion}
                  alCambiar={setAutorizacion}
                />
                <p className="text-xs text-slate-500">
                  La sesión de {yo.nombre} sigue abierta; la aprobación queda a nombre de quien
                  escribe sus datos.
                </p>
              </>
            ) : null}
          </>
        )}
      </div>
    </HojaInferior>
  );
}
