// Sobre común de los eventos en tiempo real (contracts/eventos-tiempo-real.md §1).
import { z } from 'zod';
import { Instante, Uuid } from './comunes.js';

export const SobreEvento = z.object({
  evento_id: Uuid,
  emitido_en: Instante,
  /** Jornada del evento; nulo en las notificaciones que no dependen de una jornada. */
  jornada_id: Uuid.nullable(),
});
export type SobreEvento = z.infer<typeof SobreEvento>;

/** Evento que el servidor emite antes de cerrar la conexión: el cliente renueva y reconecta. */
export const EVENTO_DESCONEXION = 'desconexion';
export const MotivoDesconexion = z.enum(['token_vencido', 'no_autenticado']);
export type MotivoDesconexion = z.infer<typeof MotivoDesconexion>;

export const NotificacionNueva = SobreEvento.extend({
  id: z.string().regex(/^\d+$/),
  tipo: z.string(),
  titulo: z.string(),
  cuerpo: z.string().nullable(),
  enlace: z.string().nullable(),
});
export type NotificacionNueva = z.infer<typeof NotificacionNueva>;
