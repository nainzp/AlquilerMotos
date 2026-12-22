import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'contratos',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    passWithNoTests: false,
  },
});
