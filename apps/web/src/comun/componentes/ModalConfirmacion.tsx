// T055 · Modal de confirmación (SRS 7.1): capa con desenfoque, título, resumen de la acción y su efecto,
// campo de motivo cuando aplica (mínimo 10 caracteres) y Cancelar / Confirmar.
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Boton, type VarianteBoton } from './Boton.js';

export interface PropsModalConfirmacion {
  abierto: boolean;
  titulo: string;
  resumen: string;
  textoConfirmar?: string;
  variante?: VarianteBoton;
  pedirMotivo?: boolean;
  /** Mínimo de caracteres del motivo (por defecto 10; las anulaciones de RN-18 piden 15). */
  motivoMinimo?: number;
  /** Rótulo del campo de texto («Motivo», «Comentario»). */
  etiquetaMotivo?: string;
  cargando?: boolean;
  /** Falta algo en los campos propios de la acción. */
  deshabilitado?: boolean;
  /** Campos propios de la acción, entre el resumen y los botones. */
  children?: ReactNode;
  alConfirmar: (motivo: string | null) => void;
  alCancelar: () => void;
}

export const MOTIVO_MINIMO = 10;

export function ModalConfirmacion({
  abierto,
  titulo,
  resumen,
  textoConfirmar = 'Confirmar',
  variante = 'primario',
  pedirMotivo,
  motivoMinimo = MOTIVO_MINIMO,
  etiquetaMotivo = 'Motivo',
  cargando,
  deshabilitado = false,
  children,
  alConfirmar,
  alCancelar,
}: PropsModalConfirmacion) {
  const [motivo, setMotivo] = useState('');
  const idTitulo = useId();
  const dialogo = useRef<HTMLDivElement>(null);
  const alCancelarRef = useRef(alCancelar);
  alCancelarRef.current = alCancelar;

  useEffect(() => {
    if (!abierto) return;
    setMotivo('');
    dialogo.current?.focus();
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alCancelarRef.current();
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto]);

  if (!abierto) return null;
  const motivoValido = !pedirMotivo || motivo.trim().length >= motivoMinimo;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center">
      <div
        ref={dialogo}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl outline-none"
      >
        <h2 id={idTitulo} className="text-lg font-semibold">
          {titulo}
        </h2>
        <p className="mt-2 text-sm text-slate-600">{resumen}</p>
        {children}
        {pedirMotivo ? (
          <label className="mt-4 block text-sm">
            <span className="font-medium text-slate-700">{etiquetaMotivo}</span>
            <textarea
              className="mt-1 w-full rounded-lg border-campo text-sm"
              rows={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <span className="text-xs text-slate-500">Mínimo {motivoMinimo} caracteres.</span>
          </label>
        ) : null}
        <div className="mt-6 flex justify-end gap-2">
          <Boton variante="secundario" onClick={alCancelar}>
            Cancelar
          </Boton>
          <Boton
            variante={variante}
            disabled={!motivoValido || deshabilitado}
            cargando={cargando}
            onClick={() => alConfirmar(pedirMotivo ? motivo.trim() : null)}
          >
            {textoConfirmar}
          </Boton>
        </div>
      </div>
    </div>
  );
}
