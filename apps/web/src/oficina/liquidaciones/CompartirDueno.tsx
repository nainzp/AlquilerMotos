// T161 · Compartir el reporte de un dueño (RF-048, SRS 9.5): enlace firmado de 7 días para copiar o enviar
// por WhatsApp. El mensaje lo envía la persona desde su WhatsApp; el sistema solo lo prepara.
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { EnlaceDueno } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearFecha, formatearHora } from '../../comun/formato.js';

export function CompartirDueno({
  jornadaId,
  dueno,
  alCerrar,
}: {
  jornadaId: string;
  dueno: { id: string; nombre: string };
  alCerrar: () => void;
}) {
  const toast = useToast();
  const { mutate, data, error } = useMutation({
    mutationFn: () =>
      api.post(`/jornadas/${jornadaId}/reportes/duenos/${dueno.id}/enlace`, undefined, {
        esquema: EnlaceDueno,
      }),
  });
  // Cada enlace queda en la bitácora: se pide una sola vez al abrir (incluso bajo StrictMode).
  const solicitado = useRef(false);
  useEffect(() => {
    if (solicitado.current) return;
    solicitado.current = true;
    mutate();
  }, [mutate]);
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar();
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [alCerrar]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(data!.url);
      toast('exito', 'Enlace copiado');
    } catch {
      toast('alerta', 'No se pudo copiar. Selecciónelo y cópielo a mano.');
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Compartir el reporte de ${dueno.nombre}`}
        className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
      >
        <h2 className="text-lg font-semibold">Compartir el reporte de {dueno.nombre}</h2>
        {error ? (
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
            {error.message}
          </p>
        ) : !data ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
            <Icono nombre="progress_activity" className="animate-spin" />
            Preparando el enlace…
          </p>
        ) : (
          <div className="mt-3 space-y-3 text-sm">
            <p className="text-slate-600">
              Quien tenga este enlace puede abrir el PDF sin ingresar al sistema. Vence el{' '}
              {formatearFecha(data.vence_en)} a las {formatearHora(data.vence_en)}.
            </p>
            <input
              readOnly
              aria-label="Enlace del reporte"
              value={data.url}
              onFocus={(e) => e.target.select()}
              className="cifra w-full rounded-lg border-campo text-xs"
            />
            {data.con_telefono ? null : (
              <p className="text-amber-700">
                El dueño no tiene celular registrado: WhatsApp le pedirá elegir el contacto.
              </p>
            )}
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Boton variante="secundario" onClick={alCerrar}>
            Cerrar
          </Boton>
          {data ? (
            <>
              <Boton variante="secundario" icono="content_copy" onClick={() => void copiar()}>
                Copiar enlace
              </Boton>
              <a
                href={data.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-cyan-600 px-4 py-2 font-semibold text-white"
              >
                <Icono nombre="share" />
                Abrir WhatsApp
              </a>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
