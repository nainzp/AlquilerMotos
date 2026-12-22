// Piezas de los formularios de playa (M-07 a M-09): opciones en botones grandes y foto adjunta con vista
// previa. Pensadas para el pulgar: objetivos de 48 px (RNF-12).
import { type ReactNode, useEffect, useState } from 'react';
import { Icono } from '../../comun/componentes/Icono.js';
import { useToast } from '../../comun/componentes/Toast.js';
import {
  prepararArchivo,
  subirPreparado,
  type TipoArchivo,
} from '../../comun/imagenes/subirArchivo.js';
import { esSinConexion } from '../../comun/api/cliente.js';
import { enLinea } from '../../comun/conexion.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { fotos, operaSinConexion } from '../../offline/offline.js';

export interface Opcion<T> {
  valor: T;
  texto: string;
  detalle?: string;
  deshabilitada?: boolean;
}

export function BotonesOpcion<T extends string | number>({
  etiqueta,
  opciones,
  valor,
  alCambiar,
  columnas = 2,
}: {
  etiqueta: string;
  opciones: Opcion<T>[];
  valor: T | null;
  alCambiar: (v: T | null) => void;
  columnas?: 2 | 3;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-slate-700">{etiqueta}</legend>
      <div
        className={`grid gap-2 ${columnas === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
        role="group"
        aria-label={etiqueta}
      >
        {opciones.map((o) => (
          <button
            key={String(o.valor)}
            type="button"
            aria-pressed={valor === o.valor}
            disabled={o.deshabilitada}
            onClick={() => alCambiar(valor === o.valor ? null : o.valor)}
            className={`min-h-tactil rounded-lg border px-2 py-1 text-sm disabled:opacity-40 ${
              valor === o.valor
                ? 'border-primario bg-sky-50 font-semibold text-primario'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {o.texto}
            {o.detalle ? (
              <span className="block text-xs font-normal text-slate-500">{o.detalle}</span>
            ) : null}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export interface FotoSubida {
  id: string;
  vista: string;
}

/** Vista previa local de un archivo; se libera al desmontar o al quitar una foto. */
export function useVistaPrevia() {
  const [vistas] = useState(() => new Set<string>());
  useEffect(() => () => vistas.forEach((v) => URL.revokeObjectURL(v)), [vistas]);
  const crear = (archivo: Blob) => {
    const vista = URL.createObjectURL(archivo);
    vistas.add(vista);
    return vista;
  };
  const liberar = (vista: string) => {
    if (vistas.delete(vista)) URL.revokeObjectURL(vista);
  };
  return { crear, liberar };
}

/**
 * Comprime y sube una foto; devuelve `null` si falló (ya avisó con un toast). Sin señal la guarda cifrada
 * en el dispositivo con un identificador local: se sube antes que la operación que la cite (T151).
 */
export function useSubirFoto(tipo: TipoArchivo, jornadaId: string | undefined) {
  const toast = useToast();
  const { sesion } = useSesion();
  const conCola = sesion.estado === 'activo' && operaSinConexion(sesion.yo.rol);
  const [subiendo, setSubiendo] = useState(0);
  const vistaPrevia = useVistaPrevia();
  const subir = async (archivo: File): Promise<FotoSubida | null> => {
    setSubiendo((n) => n + 1);
    try {
      const lista = await prepararArchivo(archivo);
      let id: string | null = null;
      if (!conCola || enLinea()) {
        try {
          id = await subirPreparado(lista, tipo, jornadaId);
        } catch (e) {
          if (!conCola || !esSinConexion(e)) throw e;
        }
      }
      id ??= await fotos.guardar(lista, tipo, jornadaId);
      // Usa la versión ya comprimida para la miniatura (reduce memoria en celulares).
      return { id, vista: vistaPrevia.crear(lista) };
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'No se pudo subir la foto');
      return null;
    } finally {
      setSubiendo((n) => n - 1);
    }
  };
  return { subir, subiendo: subiendo > 0, liberarVista: vistaPrevia.liberar };
}

export function MiniaturaLocal({
  foto,
  etiqueta,
  alQuitar,
}: {
  foto: FotoSubida;
  etiqueta: string;
  alQuitar: () => void;
}) {
  return (
    <div className="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200">
      <img src={foto.vista} alt={etiqueta} className="h-full w-full object-cover" />
      <button
        type="button"
        aria-label={`Quitar ${etiqueta}`}
        onClick={alQuitar}
        className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-slate-700 shadow"
      >
        <Icono nombre="close" className="!text-base" />
      </button>
    </div>
  );
}

/** Botón de cámara o galería para una o varias fotos. */
export function BotonFoto({
  texto,
  multiple,
  deshabilitado,
  alElegir,
  children,
}: {
  texto: string;
  multiple?: boolean;
  deshabilitado?: boolean;
  alElegir: (archivos: File[]) => void;
  children?: ReactNode;
}) {
  return (
    <label
      className={`flex min-h-tactil items-center gap-2 rounded-lg border border-dashed border-campo px-3 text-sm text-slate-600 ${deshabilitado ? 'opacity-50' : 'cursor-pointer'}`}
    >
      <Icono nombre="photo_camera" />
      {texto}
      {children}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        multiple={multiple}
        disabled={deshabilitado}
        className="sr-only"
        onChange={(e) => {
          const archivos = [...(e.target.files ?? [])];
          e.target.value = '';
          if (archivos.length > 0) alElegir(archivos);
        }}
      />
    </label>
  );
}
