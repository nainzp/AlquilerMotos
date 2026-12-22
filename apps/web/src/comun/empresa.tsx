// O-20 · Datos de la empresa y logo (personalización) en toda la PWA: pantalla de ingreso, encabezados
// de playa, oficina y dueño, título de la pestaña y aviso de privacidad. Se leen de `GET /empresa`
// (público) y se guardan en el dispositivo para mostrarse al instante y sin señal: son datos públicos
// del negocio, no de la operación. El logo se pide con su versión en la URL, así que el navegador lo
// guarda en caché hasta que cambie.
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { EmpresaRespuesta } from '@malibu/contratos';
import { api, PREFIJO } from './api/cliente.js';
import { Icono } from './componentes/Icono.js';

export const CLAVE_EMPRESA = ['empresa'] as const;
const CLAVE_LOCAL = 'malibu.empresa';
/** Mientras no haya datos (primera visita sin señal), el nombre con el que se entregó el sistema. */
export const NOMBRE_PREDETERMINADO = 'Malibú Sky';

function leerGuardada(): EmpresaRespuesta | undefined {
  try {
    const texto = globalThis.localStorage?.getItem(CLAVE_LOCAL);
    if (!texto) return undefined;
    const r = EmpresaRespuesta.safeParse(JSON.parse(texto));
    return r.success ? r.data : undefined;
  } catch {
    return undefined;
  }
}

/** Guarda la copia local (también tras editar, para no esperar a la próxima consulta). */
export function guardarEmpresa(empresa: EmpresaRespuesta): void {
  try {
    globalThis.localStorage?.setItem(CLAVE_LOCAL, JSON.stringify(empresa));
  } catch {
    // Sin almacenamiento: se vuelve a pedir en cada carga.
  }
}

/**
 * Borra lo consultado con la sesión (al salir o al cambiar de operador) menos los datos de la empresa: son
 * públicos y, si se borraran, los componentes que ya los muestran (título, encabezados) se quedarían
 * mirando una consulta descartada y no verían los cambios siguientes.
 */
export function olvidarConsultasDeSesion(consultas: QueryClient): void {
  consultas.getMutationCache().clear();
  consultas.removeQueries({ predicate: (q) => q.queryKey[0] !== CLAVE_EMPRESA[0] });
}

export function useEmpresa(): EmpresaRespuesta | undefined {
  const { data } = useQuery({
    queryKey: CLAVE_EMPRESA,
    queryFn: async () => {
      const empresa = await api.get('/empresa', {
        esquema: EmpresaRespuesta,
        renovarSi401: false,
      });
      guardarEmpresa(empresa);
      return empresa;
    },
    // La copia local se muestra de inmediato, pero se da por vieja: al montar se pide la vigente.
    initialData: leerGuardada,
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return data;
}

export const nombreEmpresa = (empresa: EmpresaRespuesta | undefined): string =>
  empresa?.nombre_comercial || NOMBRE_PREDETERMINADO;

export function urlLogo(empresa: EmpresaRespuesta | undefined): string | null {
  return empresa?.tiene_logo ? `${PREFIJO}/empresa/logo?v=${empresa.logo_version}` : null;
}

/** Pone el nombre de la empresa en el título de la pestaña y de la aplicación instalada. */
export function TituloEmpresa() {
  const nombre = nombreEmpresa(useEmpresa());
  useEffect(() => {
    document.title = `${nombre} · Gestión de alquileres`;
  }, [nombre]);
  return null;
}

const TAMANOS = {
  sm: { caja: 'h-8 w-8 rounded-lg', icono: '!text-lg' },
  md: { caja: 'h-10 w-10 rounded-xl', icono: '' },
  lg: { caja: 'h-11 w-11 rounded-xl', icono: '' },
} as const;

/**
 * Logo de la empresa o, si no tiene (o la imagen no carga, p. ej. sin señal y sin caché), el distintivo
 * con el velero. Es decorativo: el nombre siempre va en texto al lado.
 */
export function LogoEmpresa({
  empresa,
  tamano = 'md',
}: {
  empresa: EmpresaRespuesta | undefined;
  tamano?: keyof typeof TAMANOS;
}) {
  const url = urlLogo(empresa);
  const [fallida, setFallida] = useState<string | null>(null);
  const t = TAMANOS[tamano];
  if (url && fallida !== url) {
    return (
      <img
        src={url}
        alt=""
        className={`${t.caja} shrink-0 bg-white object-contain`}
        onError={() => setFallida(url)}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`${t.caja} flex shrink-0 items-center justify-center bg-gradient-to-br from-primario to-cian text-white`}
    >
      <Icono nombre="sailing" className={t.icono} />
    </div>
  );
}
