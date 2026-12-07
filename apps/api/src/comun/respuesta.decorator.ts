// T044 · Cada endpoint declara el esquema Zod de su respuesta con @Respuesta(Esquema). La prueba de
// contrato (T053) valida las respuestas reales contra él y falla si un endpoint no lo declara.
import { SetMetadata } from '@nestjs/common';
import type { z } from 'zod';

export const ESQUEMA_RESPUESTA = 'esquemaRespuesta';

export const Respuesta = (esquema: z.ZodType) => SetMetadata(ESQUEMA_RESPUESTA, esquema);
