import { defineConfig } from 'vitest/config';

// Pruebas de restricciones, triggers y roles contra PostgreSQL 16 efímero (Testcontainers).
// Requieren Docker en marcha.
export default defineConfig({
  test: {
    name: 'db',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    passWithNoTests: false,
    testTimeout: 120_000,
    hookTimeout: 180_000,
  },
});
