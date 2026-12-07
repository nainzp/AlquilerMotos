// T044 · Validación de entradas con los esquemas Zod de @malibu/contratos (R-07).
import { Injectable, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Uso: `@Body(new ValidacionZod(Esquema)) cuerpo: z.infer<typeof Esquema>`. Lanza ZodError → 400. */
@Injectable()
export class ValidacionZod<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly esquema: T) {}

  transform(valor: unknown): z.infer<T> {
    return this.esquema.parse(valor);
  }
}
