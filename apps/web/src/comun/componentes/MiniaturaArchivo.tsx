// T116 · Miniatura de un archivo privado (foto, recibo o soporte) con visor a pantalla completa. Pide la
// URL firmada de 10 minutos solo al mostrarse (contracts/api-rest.md §10).
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { UrlArchivoRespuesta } from '@malibu/contratos';
import { api } from '../api/cliente.js';
import { Icono } from './Icono.js';

export function useUrlArchivo(id: string | null) {
  return useQuery({
    queryKey: ['archivo', id],
    enabled: !!id,
    // La URL vence a los 10 minutos: se renueva antes.
    staleTime: 8 * 60_000,
    queryFn: () => api.get(`/archivos/${id}/url`, { esquema: UrlArchivoRespuesta }),
  });
}

export function MiniaturaArchivo({ id, etiqueta }: { id: string; etiqueta: string }) {
  const [abierto, setAbierto] = useState(false);
  const url = useUrlArchivo(id);
  const fuente = url.data?.url_get;
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto]);
  return (
    <>
      <button
        type="button"
        aria-label={`Ver ${etiqueta}`}
        className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50"
        onClick={() => setAbierto(true)}
      >
        {fuente ? (
          <img src={fuente} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <Icono
            nombre={url.isError ? 'broken_image' : 'image'}
            className="!text-lg text-slate-400"
          />
        )}
      </button>
      {abierto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={etiqueta}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4"
          onClick={() => setAbierto(false)}
        >
          <button
            type="button"
            aria-label="Cerrar"
            className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-slate-700"
            onClick={() => setAbierto(false)}
          >
            <Icono nombre="close" />
          </button>
          {fuente ? (
            <img
              src={fuente}
              alt={etiqueta}
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full rounded-lg"
            />
          ) : (
            <p className="text-white">Cargando…</p>
          )}
        </div>
      ) : null}
    </>
  );
}
