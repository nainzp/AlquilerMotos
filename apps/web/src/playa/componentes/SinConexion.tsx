// T152 · Avisos de la operación sin señal: lo que está pendiente de sincronizar y lo que exige conexión.
import { Link } from 'react-router-dom';
import { Icono } from '../../comun/componentes/Icono.js';
import { useEnLinea } from '../../comun/conexion.js';

/** Marca pequeña junto al dato que aún no confirma el servidor. */
export function IconoPendiente() {
  return (
    <span
      role="img"
      aria-label="Pendiente de sincronizar"
      title="Pendiente de sincronizar"
      className="ml-1 inline-flex align-middle text-sky-700"
    >
      <Icono nombre="cloud_upload" className="!text-sm" />
    </span>
  );
}

export function AvisoPendiente() {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">
      <Icono nombre="cloud_upload" className="!text-base" />
      <span className="flex-1">Hay cambios guardados en este dispositivo, sin enviar.</span>
      <Link to="/playa/sincronizacion" className="font-semibold underline">
        Ver
      </Link>
    </p>
  );
}

/** Explica por qué un botón está deshabilitado sin señal (no se muestra en línea). */
export function SoloConSenal({ accion }: { accion: string }) {
  const enLinea = useEnLinea();
  return enLinea ? null : (
    <p className="mt-1 text-xs text-slate-500">{accion} necesita conexión.</p>
  );
}
