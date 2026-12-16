// T151, T152 · Pone en marcha el sincronizador mientras haya una sesión de playa (también si el jefe está en
// la oficina) y une sus resultados con las pantallas: lo confirmado pasa a la copia local antes de salir de
// la cola (sin parpadeo), se refrescan las consultas y se avisa si algo necesita atención.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import type { EstadoJornadaActual, MiDia } from '@malibu/contratos';
import { ARCHIVO_PENDIENTE, OPERACION_PREVIA_FALLIDA } from '@malibu/contratos';
import { useToast } from '../comun/componentes/Toast.js';
import { useEnLinea } from '../comun/conexion.js';
import { useSesion } from '../comun/sesion/ContextoSesion.js';
import { CLAVE_ESTADO, CLAVE_JORNADA, CLAVE_MI_DIA } from '../comun/tiempo-real.js';
import {
  cola,
  COPIA,
  fotos,
  ganchos,
  guardarCopia,
  leerCopia,
  operaSinConexion,
  sincronizador,
} from './offline.js';
import { aplicarAhorro, aplicarOperaciones } from './optimista.js';

export function useCola() {
  return useSyncExternalStore(cola.suscribir, cola.instantanea);
}

export function useSincronizador() {
  return useSyncExternalStore(sincronizador.suscribir, sincronizador.instantanea);
}

export function SincronizacionPlaya() {
  const { sesion } = useSesion();
  const consultas = useQueryClient();
  const toast = useToast();
  const usuario =
    sesion.estado === 'activo' && operaSinConexion(sesion.yo.rol) ? sesion.yo.id : null;

  // El servidor volvió a responder (aunque el navegador nunca avisó que no había red): no se espera al
  // siguiente reintento, que puede tardar hasta 60 s.
  const enLinea = useEnLinea();
  useEffect(() => {
    if (usuario && enLinea) void sincronizador.ahora();
  }, [usuario, enLinea]);

  useEffect(() => {
    if (!usuario) return;
    ganchos.alConfirmar = async (ops) => {
      const actualizar = async <T,>(
        clave: readonly unknown[],
        copia: string,
        cambio: (v: T) => T,
      ) => {
        const previo =
          consultas.getQueryData<T | null>(clave) ?? (await leerCopia<T | null>(copia))?.valor;
        if (!previo) return;
        const nuevo = cambio(previo);
        if (nuevo === previo) return;
        consultas.setQueryData(clave, nuevo);
        await guardarCopia(copia, nuevo);
      };
      await actualizar<EstadoJornadaActual>(CLAVE_ESTADO, COPIA.jornada, (e) =>
        aplicarOperaciones(e, ops),
      );
      await actualizar<MiDia>(CLAVE_MI_DIA, COPIA.miDia, (d) => aplicarAhorro(d, ops));
    };
    ganchos.alTerminarLote = (resultados) => {
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      const problemas = resultados.filter(
        (r) =>
          (r.resultado === 'conflicto' || r.resultado === 'rechazada') &&
          r.codigo !== OPERACION_PREVIA_FALLIDA &&
          r.codigo !== ARCHIVO_PENDIENTE,
      );
      if (problemas.length > 0) {
        toast(
          'error',
          problemas.length === 1
            ? `Una operación no se pudo aplicar: ${problemas[0]!.mensaje ?? 'revísela'}. Resuélvala en «Sincronización».`
            : `${problemas.length} operaciones no se pudieron aplicar. Resuélvalas en «Sincronización».`,
        );
      }
    };
    // Sin esto, un celular con poco espacio puede borrar la cola por su cuenta.
    void navigator.storage?.persist?.().catch(() => undefined);
    sincronizador.iniciar();
    void fotos.limpiarHuerfanas().catch(() => undefined);
    return () => {
      sincronizador.detener();
      delete ganchos.alConfirmar;
      delete ganchos.alTerminarLote;
    };
  }, [usuario, consultas, toast]);

  return null;
}
