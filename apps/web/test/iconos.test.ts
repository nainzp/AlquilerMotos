// T173 · La fuente de íconos va recortada a los que nombra el código (scripts/fuente-iconos.mjs). Si se usa
// un ícono nuevo sin regenerarla, se vería su nombre en lugar del dibujo.
import { describe, expect, it } from 'vitest';
import { iconosUsados } from '../scripts/fuente-iconos.mjs';
import lista from '../src/comun/fuentes/material-symbols-outlined.json';

describe('fuente de íconos recortada', () => {
  it('trae todos los íconos que nombra el código', () => {
    const faltan = iconosUsados().filter((n) => !lista.iconos.includes(n));
    expect(
      faltan,
      `Faltan en la fuente: ${faltan.join(', ')}. Corra pnpm --filter @malibu/web fuente-iconos`,
    ).toEqual([]);
  });

  it('usa los mismos ejes que .icono', () => {
    expect(lista.ejes).toEqual({ FILL: 0, wght: 400, GRAD: 0, opsz: 24 });
  });
});
