import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Fuentes de los paquetes del monorepo (@malibu/dominio, @malibu/contratos). Vite usa «/» también en
// Windows.
const PAQUETES = /\/packages\/[^/]+\/src\/.*\.ts$/;

// SWC compila los decoradores de NestJS con sus metadatos, que Oxc no emite. unplugin-swc apaga Oxc;
// se vuelve a encender solo para los paquetes (sin decoradores), que así llegan con la misma
// transformación que en su propio proyecto: con dos transformaciones de la misma fuente, la cobertura
// v8 no une sus funciones y el motor no alcanza el 100 % exigido.
export default defineConfig({
  plugins: [
    swc.vite({ module: { type: 'es6' }, exclude: ['**/node_modules/**', '**/packages/*/src/**'] }),
    { name: 'paquetes-con-oxc', enforce: 'post', config: () => ({ oxc: { include: PAQUETES } }) },
  ],
  test: {
    name: 'api',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    passWithNoTests: false,
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/**/*.module.ts', 'src/bd/tipos.ts'],
      // RNF-18: cobertura global del backend de 70 % o más.
      thresholds: { lines: 70, statements: 70 },
    },
  },
});
