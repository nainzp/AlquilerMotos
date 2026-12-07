// Usuario autenticado de la petición (lo fija el guard de autenticación a partir del token).
import type { Rol } from '@malibu/contratos';

export interface UsuarioSesion {
  id: string;
  rol: Rol;
  /** Empleado vinculado (motorista, planillera, jefe de playa, vendedor). */
  empleadoId: string | null;
  /** Dueño vinculado (rol dueño). */
  duenoId: string | null;
  /** Sesión (token de renovación) con la que se emitió el token de acceso. */
  sesionId: string;
}
