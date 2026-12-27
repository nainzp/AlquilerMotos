// Sonido y vibración de los avisos del cronómetro (RF-019): sirena sintetizada, sin archivos, para que se oiga
// en la playa. «Por vencer» dura unos 3 segundos y «vencido» unos 6, al máximo volumen que deja el navegador;
// el volumen final lo pone el celular. Se silencia por dispositivo (M-12).
import { sonidoSilenciado } from './preferencias.js';

export type TipoAviso = 'por_vencer' | 'vencido';

/** Tonos de cada aviso: frecuencias en hercios, segundos de cada tono y repeticiones. */
const SIRENA: Record<TipoAviso, { tonos: readonly number[]; paso: number; veces: number }> = {
  por_vencer: { tonos: [880, 1175], paso: 0.25, veces: 6 },
  vencido: { tonos: [1319, 988], paso: 0.3, veces: 10 },
};

export const VIBRACION: Record<TipoAviso, number[]> = {
  por_vencer: [500, 200, 500, 200, 500],
  vencido: [1000, 250, 1000, 250, 1000, 250, 1000],
};

export const duracionAviso = (tipo: TipoAviso): number => {
  const s = SIRENA[tipo];
  return s.tonos.length * s.paso * s.veces;
};

let contexto: AudioContext | null = null;
/** Hasta cuándo suena el aviso en curso (reloj del audio): dos a la vez no se entienden. */
let ocupadoHasta = 0;

function preparar(): AudioContext | null {
  try {
    contexto ??= new AudioContext();
    if (contexto.state === 'suspended') void contexto.resume().catch(() => undefined);
    return contexto;
  } catch {
    // Navegador sin audio: queda el aviso visual y la vibración.
    return null;
  }
}

/** El navegador solo deja sonar después de un toque: con el primero, el audio queda listo. */
export function prepararSonidoAlTocar(): () => void {
  const alTocar = () => void preparar();
  window.addEventListener('pointerdown', alTocar, { passive: true });
  window.addEventListener('keydown', alTocar);
  return () => {
    window.removeEventListener('pointerdown', alTocar);
    window.removeEventListener('keydown', alTocar);
  };
}

function sonar(tipo: TipoAviso): void {
  const ctx = preparar();
  if (!ctx || ctx.currentTime < ocupadoHasta) return;
  const { tonos, paso, veces } = SIRENA[tipo];
  const inicio = ctx.currentTime + 0.05;
  const fin = inicio + duracionAviso(tipo);
  // Onda cuadrada con compresor: a igual volumen, se oye bastante más fuerte que un tono puro.
  const osc = ctx.createOscillator();
  osc.type = 'square';
  for (let i = 0; i < veces * tonos.length; i++)
    osc.frequency.setValueAtTime(tonos[i % tonos.length]!, inicio + i * paso);
  const ganancia = ctx.createGain();
  ganancia.gain.setValueAtTime(0, inicio);
  ganancia.gain.linearRampToValueAtTime(1, inicio + 0.02);
  ganancia.gain.setValueAtTime(1, fin - 0.05);
  ganancia.gain.linearRampToValueAtTime(0, fin);
  const compresor = ctx.createDynamicsCompressor();
  osc.connect(ganancia).connect(compresor).connect(ctx.destination);
  osc.start(inicio);
  osc.stop(fin);
  ocupadoHasta = fin;
}

/** Da el aviso: sirena (si no está silenciada en este dispositivo) y vibración. */
export function avisar(tipo: TipoAviso, forzarSonido = false): void {
  if (forzarSonido || !sonidoSilenciado()) {
    try {
      sonar(tipo);
    } catch {
      // Un navegador que no admite algo del audio no puede tumbar la pantalla.
    }
  }
  try {
    navigator.vibrate?.(VIBRACION[tipo]);
  } catch {
    // Sin vibración.
  }
}
