// T096 · Avisos del cronómetro en el dispositivo (RF-019, RNF-09): ámbar con vibración y sonido corto
// una vez; carmesí al vencer y luego un sonido cada 60 s. El sonido se silencia por dispositivo (M-12).
// Mantiene la pantalla encendida (Wake Lock) mientras haya cronómetros visibles.
import { useEffect, useRef } from 'react';
import type { ServicioRespuesta } from '@malibu/contratos';
import { sonidoSilenciado } from '../../comun/preferencias.js';
import { estadoCronometro, type MemoriaAviso, siguienteAviso } from '../logica.js';
import { useAhora } from './useCronometro.js';

let contexto: AudioContext | null = null;

/** Pitido sintetizado (sin archivos): corto para «por vencer», doble y más agudo para «vencido». */
function pitar(tipo: 'por_vencer' | 'vencido'): void {
  if (sonidoSilenciado()) return;
  try {
    contexto ??= new AudioContext();
    if (contexto.state === 'suspended') {
      void contexto.resume().catch(() => undefined);
    }
    const tonos = tipo === 'vencido' ? [0, 0.35] : [0];
    for (const inicio of tonos) {
      const osc = contexto.createOscillator();
      const ganancia = contexto.createGain();
      osc.frequency.value = tipo === 'vencido' ? 1046 : 784;
      ganancia.gain.value = 0.2;
      osc.connect(ganancia).connect(contexto.destination);
      const t = contexto.currentTime + inicio;
      osc.start(t);
      osc.stop(t + 0.25);
    }
  } catch {
    // Navegador sin audio o sin interacción previa: queda el aviso visual.
  }
}

function vibrar(tipo: 'por_vencer' | 'vencido'): void {
  try {
    navigator.vibrate?.(tipo === 'vencido' ? [300, 150, 300] : 200);
  } catch {
    // Sin vibración.
  }
}

/** Pantalla encendida mientras `activo`; se vuelve a pedir al regresar a la pestaña. */
export function useWakeLock(activo: boolean): void {
  useEffect(() => {
    if (!activo || !('wakeLock' in navigator)) return;
    let candado: WakeLockSentinel | null = null;
    let vigente = true;
    const pedir = async () => {
      try {
        if (document.visibilityState === 'visible')
          candado = await navigator.wakeLock.request('screen');
        if (!vigente) await candado?.release();
      } catch {
        // Sin permiso o batería baja: la pantalla puede apagarse.
      }
    };
    void pedir();
    const alVolver = () => void pedir();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vigente = false;
      document.removeEventListener('visibilitychange', alVolver);
      void candado?.release();
    };
  }, [activo]);
}

/**
 * Revisa cada segundo los servicios en el agua y da los avisos que correspondan. Se evalúa con la hora que
 * ya se mostró en pantalla (`useAhora`, reloj compartido), no en cada tic suelto: así el aviso coincide con
 * el color de la tarjeta (CP-09).
 */
export function useAlertas(servicios: readonly ServicioRespuesta[], minutosPrevios: number): void {
  const enAgua = servicios.filter((s) => s.estado === 'en_agua' && s.salida_en);
  const ahora = useAhora(enAgua.length > 0);
  const memoria = useRef(new Map<string, MemoriaAviso>());
  useWakeLock(enAgua.length > 0);

  useEffect(() => {
    const vigentes = new Set<string>();
    for (const s of enAgua) {
      vigentes.add(s.id);
      const { tono } = estadoCronometro(s.salida_en!, s.minutos_contratados, ahora, minutosPrevios);
      const previa = memoria.current.get(s.id) ?? { porVencer: false, ultimoVencido: null };
      const { aviso, memoria: nueva } = siguienteAviso(previa, tono, ahora);
      memoria.current.set(s.id, nueva);
      if (aviso) {
        pitar(aviso);
        vibrar(aviso);
      }
    }
    for (const id of memoria.current.keys()) if (!vigentes.has(id)) memoria.current.delete(id);
    // Solo depende del reloj: la lista se lee en cada tic.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ahora, minutosPrevios]);
}
