import { defineConfig } from 'vitest/config';

// Al correr desde la raíz, la cobertura la fija vitest.config.ts de la raíz.
// Al correr solo este paquete (pnpm --filter @malibu/dominio test -- --coverage), rige esta.
export default defineConfig({
  test: {
    name: 'dominio',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    passWithNoTests: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Principio IV (NO NEGOCIABLE): 100 % de cobertura del motor.
      thresholds: { branches: 100, functions: 100, lines: 100, statements: 100 },
    },
  },
});
