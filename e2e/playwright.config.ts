import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

// RNF-11: escritorio (Chromium y Firefox) y celulares (Chromium Android y Safari iOS).
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox-escritorio', use: { ...devices['Desktop Firefox'] } },
    { name: 'chromium-pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } },
  ],
  // Si no se indica E2E_BASE_URL, Playwright arranca la API y la web con pnpm dev.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'pnpm dev',
        cwd: '..',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
