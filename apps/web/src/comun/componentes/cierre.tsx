// Cierre de paneles, hojas y ventanas sin perder lo escrito. Un clic en el fondo o un arrastre que termina fuera
// no cierra un formulario; con cambios sin guardar, Escape y la X preguntan antes de descartarlos.
import { type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { ModalConfirmacion } from './ModalConfirmacion.js';

/** La ventana que está encima de las demás: solo ella responde a Escape. */
const encima = (raiz: HTMLElement | null) =>
  raiz !== null && [...document.querySelectorAll('[role="dialog"]')].at(-1) === raiz;

/** Escape cierra solo la ventana de encima, no las que están debajo. */
export function useEscape(
  raiz: RefObject<HTMLElement | null>,
  activo: boolean,
  alPulsar: () => void,
) {
  const accion = useRef(alPulsar);
  accion.current = alPulsar;
  useEffect(() => {
    if (!activo) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !encima(raiz.current)) return;
      e.stopImmediatePropagation();
      accion.current();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [activo, raiz]);
}

/** Cierra con un clic en el fondo, pero no cuando el clic empezó adentro (al seleccionar un texto). */
export function useFondo(alCerrar: () => void) {
  const empezoEnElFondo = useRef(false);
  return {
    onMouseDown: (e: MouseEvent) => {
      empezoEnElFondo.current = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent) => {
      if (empezoEnElFondo.current && e.target === e.currentTarget) alCerrar();
    },
  };
}

/**
 * `raiz` va en el elemento `role="dialog"` y `alCambiar` en su `onChangeCapture`. `intentar` es lo que llama la X;
 * `modal` va fuera del `<form>`.
 */
export function useCierreProtegido<T extends HTMLElement>({
  activo,
  alCerrar,
  ocupado = false,
  conCambios = false,
  formulario = '',
}: {
  activo: boolean;
  alCerrar: () => void;
  /** Mientras guarda no se cierra. */
  ocupado?: boolean;
  /** Cambios que no pasan por un campo, como una firma o una fila agregada. */
  conCambios?: boolean;
  /** Cuando cambia, es otro formulario: empieza sin cambios. */
  formulario?: string | undefined;
}) {
  const raiz = useRef<T>(null);
  const escrito = useRef(false);
  const [preguntando, setPreguntando] = useState(false);
  useEffect(() => {
    escrito.current = false;
    setPreguntando(false);
  }, [activo, formulario]);
  const intentar = () => {
    if (ocupado) return;
    if (escrito.current || conCambios) setPreguntando(true);
    else alCerrar();
  };
  useEscape(raiz, activo, intentar);
  return {
    raiz,
    intentar,
    alCambiar: () => {
      escrito.current = true;
    },
    modal: (
      <ModalConfirmacion
        abierto={activo && preguntando}
        titulo="¿Descartar los cambios?"
        resumen="Lo que escribió no se ha guardado y se pierde al cerrar."
        textoConfirmar="Descartar cambios"
        textoCancelar="Seguir editando"
        variante="peligro"
        alConfirmar={() => {
          setPreguntando(false);
          alCerrar();
        }}
        alCancelar={() => setPreguntando(false)}
      />
    ),
  };
}
