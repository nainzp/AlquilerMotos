import type { UsuarioSesion } from '../../comun/sesion.js';

/** Usuario técnico con el que se arma la liquidación completa de los PDF y reportes (sin alcance propio). */
export const SISTEMA: UsuarioSesion = {
  id: '00000000-0000-0000-0000-000000000000',
  rol: 'administrador',
  empleadoId: null,
  duenoId: null,
  sesionId: '',
};
