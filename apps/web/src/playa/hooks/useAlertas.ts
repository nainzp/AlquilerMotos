// T096 · Avisos del cronómetro en el dispositivo (RF-019, RNF-09): el primero cuando faltan
// `alerta.minutos_previos` y luego uno cada `alerta.repetir_minutos`, con sirena y vibración; al vencer cambia a
// carmesí. Mantiene la pantalla encendida (Wake Lock) mientras haya cronómetros visibles.
import { useEffect, useRef } from 'react';
import type { EstadoJornadaActual } from '@malibu/contratos';
import { avisar, prepararSonidoAlTocar, type TipoAviso } from '../../comun/sonido.js';
import { estadoCronometro, type MemoriaAviso, siguienteAviso } from '../logica.js';
import { useAhora } from './useCronometro.js';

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
export function useAlertas(estado: EstadoJornadaActual | null | undefined): void {
  const previos = estado?.snapshot.parametros['alerta.minutos_previos'] ?? 3;
  const repetir = estado?.snapshot.parametros['alerta.repetir_minutos'] ?? 1;
  const enAgua = (estado?.servicios ?? []).filter((s) => s.estado === 'en_agua' && s.salida_en);
  const ahora = useAhora(enAgua.length > 0);
  const memoria = useRef(new Map<string, MemoriaAviso>());
  useWakeLock(enAgua.length > 0);
  useEffect(prepararSonidoAlTocar, []);

  useEffect(() => {
    const vigentes = new Set<string>();
    const avisos = new Set<TipoAviso>();
    for (const s of enAgua) {
      vigentes.add(s.id);
      const { tono } = estadoCronometro(s.salida_en!, s.minutos_contratados, ahora, previos);
      const r = siguienteAviso(memoria.current.get(s.id) ?? null, tono, ahora, repetir);
      if (r.memoria) memoria.current.set(s.id, r.memoria);
      else memoria.current.delete(s.id);
      if (r.aviso) avisos.add(r.aviso);
    }
    // Varias motos a la vez dan un solo aviso, el más urgente.
    if (avisos.size > 0) avisar(avisos.has('vencido') ? 'vencido' : 'por_vencer');
    for (const id of memoria.current.keys()) if (!vigentes.has(id)) memoria.current.delete(id);
    // Solo depende del reloj: la lista se lee en cada tic.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ahora, previos, repetir]);
}
