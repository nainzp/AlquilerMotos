import { defineConfig } from 'vitest/config';

// Configuración de Vitest para todo el monorepo (T004). Vitest 4 y posteriores ya no leen
// vitest.workspace.ts: los proyectos se declaran aquí y cada uno tiene su propio vitest.config.ts.
export default defineConfig({
  test: {
    passWithNoTests: false,
    projects: ['packages/dominio', 'packages/contratos', 'apps/api', 'apps/web', 'db'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['packages/*/src/**/*.ts', 'apps/*/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.d.ts',
        'apps/api/src/main.ts',
        'apps/api/src/**/*.module.ts',
        'apps/api/src/bd/tipos.ts',
        'apps/web/src/main.tsx',
        'apps/web/src/sw.ts',
      ],
      thresholds: {
        // Principio IV y RNF-18: el motor exige 100 % de cobertura.
        'packages/dominio/src/**': { branches: 100, functions: 100, lines: 100, statements: 100 },
        // RNF-18: cobertura global del backend de 70 % o más.
        'apps/api/src/**': { branches: 65, functions: 70, lines: 70, statements: 70 },
        'packages/contratos/src/**': { lines: 80, statements: 80 },
        'apps/web/src/offline/**': { lines: 60, statements: 60 },
      },
    },
  },
});
