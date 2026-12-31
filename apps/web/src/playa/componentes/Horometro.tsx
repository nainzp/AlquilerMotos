// Horómetro de las motos (al abrir y al cerrar la jornada): la lectura en horas con su foto. La diferencia por 60
// son los minutos que trabajó el motor. Exige señal, porque la foto se sube de una vez.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { type EstadoJornadaActual, LecturaHorometro, MotoJornada } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { MiniaturaArchivo } from '../../comun/componentes/MiniaturaArchivo.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { useEnLinea } from '../../comun/conexion.js';
import { formatearHorometro } from '../../comun/formato.js';
import { subirArchivo } from '../../comun/imagenes/subirArchivo.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { duracion } from '../fila.js';
import { BotonFoto, type FotoSubida, MiniaturaLocal, useVistaPrevia } from './Formularios.js';
import { SoloConSenal } from './SinConexion.js';

export interface LecturaForm {
  lectura: string;
  foto: FotoSubida | null;
}
export const LECTURA_VACIA: LecturaForm = { lectura: '', foto: null };

/** Lo que falta en una lectura, o `null`. */
export function problemaLectura(l: LecturaForm): string | null {
  if (l.lectura.trim() === '') return 'Escriba el horómetro';
  if (!LecturaHorometro.safeParse(l.lectura).success)
    return 'El horómetro va en horas con hasta dos decimales, por ejemplo 811,9';
  if (!l.foto) return 'Falta la foto del horómetro';
  return null;
}

/** Número y foto. La foto se sube al elegirla. */
export function CampoHorometro({
  moto,
  valor,
  jornadaId,
  ayuda,
  alCambiar,
}: {
  moto: string;
  valor: LecturaForm;
  jornadaId?: string;
  ayuda?: ReactNode;
  alCambiar: (cambio: Partial<LecturaForm>) => void;
}) {
  const toast = useToast();
  const vistas = useVistaPrevia();
  const [subiendo, setSubiendo] = useState(false);
  const subir = async (archivo: File | undefined) => {
    if (!archivo) return;
    setSubiendo(true);
    try {
      const id = await subirArchivo(archivo, 'foto_horometro', jornadaId);
      alCambiar({ foto: { id, vista: vistas.crear(archivo) } });
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'No se pudo subir la foto');
    } finally {
      setSubiendo(false);
    }
  };
  return (
    <div className="space-y-2">
      <label className="block text-sm text-slate-700">
        Horómetro (horas)
        <input
          aria-label={`Horómetro de ${moto}`}
          inputMode="decimal"
          autoComplete="off"
          maxLength={9}
          placeholder="811,9"
          className="cifra mt-1 block min-h-tactil w-full rounded-lg border-campo text-lg"
          value={valor.lectura}
          onChange={(e) => alCambiar({ lectura: e.target.value.replace(/[^\d.,]/g, '') })}
        />
      </label>
      {ayuda ? <p className="text-xs text-slate-500">{ayuda}</p> : null}
      {valor.foto ? (
        <MiniaturaLocal
          foto={valor.foto}
          etiqueta={`foto del horómetro de ${moto}`}
          alQuitar={() => alCambiar({ foto: null })}
        />
      ) : (
        <BotonFoto
          texto={subiendo ? 'Subiendo…' : 'Foto del horómetro'}
          deshabilitado={subiendo}
          alElegir={([archivo]) => void subir(archivo)}
        />
      )}
    </div>
  );
}

/** Lo que se necesita de una moto para anotar su horómetro. */
type MotoConHorometro = Pick<MotoJornada, 'moto_id' | 'nombre' | 'horometro'> & {
  estado?: MotoJornada['estado'];
};

function LecturaDeMoto({ moto, jornadaId }: { moto: MotoConHorometro; jornadaId: string }) {
  const toast = useToast();
  const consultas = useQueryClient();
  const h = moto.horometro;
  // Una moto de una jornada abierta sin horómetro anota primero el inicial.
  const momento = h?.inicial ? 'final' : 'inicial';
  const [editando, setEditando] = useState(!h?.final);
  const [f, setF] = useState<LecturaForm>(LECTURA_VACIA);
  const [error, setError] = useState<string | null>(null);
  const enAgua = moto.estado === 'en_agua';
  const guardar = useMutation({
    mutationFn: () =>
      api.put(
        `/jornadas/${jornadaId}/motos/${moto.moto_id}/horometro`,
        { momento, lectura: f.lectura, foto_id: f.foto!.id },
        { esquema: MotoJornada },
      ),
    onSuccess: (m) => {
      toast(
        'exito',
        m.horometro?.minutos != null
          ? `${m.nombre}: ${duracion(m.horometro.minutos)} de recorrido`
          : `${m.nombre}: horómetro guardado`,
      );
      setF(LECTURA_VACIA);
      setEditando(!m.horometro?.final);
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      void consultas.invalidateQueries({ queryKey: ['cierre'] });
    },
    onError: (e) => setError(e.message),
  });
  return (
    <section className="superficie space-y-3 p-4" aria-label={moto.nombre}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">{moto.nombre}</h3>
          <p className="text-xs text-slate-600">
            Al abrir{' '}
            <span className="cifra">{h?.inicial ? formatearHorometro(h.inicial) : '—'}</span> · al
            cerrar <span className="cifra">{h?.final ? formatearHorometro(h.final) : '—'}</span>
            {h?.minutos != null ? (
              <>
                {' '}
                · <span className="cifra font-semibold">{duracion(h.minutos)}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex gap-1">
          {h?.inicial_foto_id ? (
            <MiniaturaArchivo
              id={h.inicial_foto_id}
              etiqueta={`horómetro de ${moto.nombre} al abrir`}
            />
          ) : null}
          {h?.final_foto_id ? (
            <MiniaturaArchivo
              id={h.final_foto_id}
              etiqueta={`horómetro de ${moto.nombre} al cerrar`}
            />
          ) : null}
        </div>
      </div>
      {!editando ? (
        <Boton tactil variante="secundario" onClick={() => setEditando(true)}>
          Corregir lectura final
        </Boton>
      ) : enAgua ? (
        <p className="text-sm text-amber-700">Está en el agua: registre primero la llegada.</p>
      ) : (
        <>
          <CampoHorometro
            moto={moto.nombre}
            valor={f}
            jornadaId={jornadaId}
            ayuda={momento === 'inicial' ? 'Lectura con la que empezó el día.' : undefined}
            alCambiar={(c) => {
              setError(null);
              setF((x) => ({ ...x, ...c }));
            }}
          />
          {error ? (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          ) : null}
          <Boton
            tactil
            className="w-full"
            disabled={problemaLectura(f) !== null}
            cargando={guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            Guardar horómetro {momento === 'final' ? 'final' : 'inicial'}
          </Boton>
        </>
      )}
    </section>
  );
}

/** Botón y hoja con el horómetro de cada moto del día (M-02 y O-03). */
export function HorometrosDelDia({ estado }: { estado: EstadoJornadaActual }) {
  const { tienePermiso } = useSesion();
  const enLinea = useEnLinea();
  const [abierto, setAbierto] = useState(false);
  if (!tienePermiso('M06', 'A') || estado.jornada.estado === 'cerrada') return null;
  const faltan = estado.motos.filter((m) => !m.horometro?.final).length;
  return (
    <>
      <Boton
        variante="secundario"
        icono="speed"
        tactil
        disabled={!enLinea}
        onClick={() => setAbierto(true)}
      >
        Horómetros{faltan === 0 ? ' (listos)' : ''}
      </Boton>
      <SoloConSenal accion="Anotar el horómetro" />
      {abierto ? (
        <HojaHorometros
          titulo="Horómetros de hoy"
          jornadaId={estado.jornada.id}
          motos={estado.motos}
          alCerrar={() => setAbierto(false)}
        />
      ) : null}
    </>
  );
}

/** Hoja con la lectura de cada moto; también la abre el cierre de cualquier día (O-10). */
export function HojaHorometros({
  titulo,
  jornadaId,
  motos,
  alCerrar,
}: {
  titulo: string;
  jornadaId: string;
  motos: readonly MotoConHorometro[];
  alCerrar: () => void;
}) {
  return (
    <HojaInferior
      abierta
      titulo={titulo}
      alCerrar={alCerrar}
      formulario={motos
        .map((m) => `${m.horometro?.inicial ?? ''}/${m.horometro?.final ?? ''}`)
        .join()}
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Al terminar el día se anota el horómetro de cada moto con su foto.
        </p>
        {motos.map((m) => (
          <LecturaDeMoto key={m.moto_id} moto={m} jornadaId={jornadaId} />
        ))}
      </div>
    </HojaInferior>
  );
}
