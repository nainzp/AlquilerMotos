// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/dev-dist/**',
      'playwright-report/**',
      'test-results/**',
      'e2e/playwright-report/**',
      'e2e/test-results/**',
      'e2e/.tmp/**',
      'apps/api/src/bd/tipos.ts',
      '.specify/**',
      'acuaticas-propuesta-cliente/**',
      'acuaticas-sistema-gestion/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['carga/**/*.js'],
    languageOptions: { globals: { __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly' } },
  },
  {
    // Principio III: los montos del motor se calculan solo con Decimal, nunca con coma flotante.
    files: ['packages/dominio/src/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='parseFloat']",
          message:
            'Prohibido en el motor: convierta montos con aMonto() de decimal.ts (principio III).',
        },
        {
          selector:
            "CallExpression[callee.object.name='Number'][callee.property.name='parseFloat']",
          message:
            'Prohibido en el motor: convierta montos con aMonto() de decimal.ts (principio III).',
        },
        {
          selector: "CallExpression[callee.name='Number']",
          message:
            'Prohibido en el motor: use Decimal para montos, nunca Number() (principio III).',
        },
      ],
    },
  },
  prettier,
);
