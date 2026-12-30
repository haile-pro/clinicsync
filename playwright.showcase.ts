import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'showcase-tests',
  timeout: 75000,
  workers: 1,
  expect: { timeout: 20000 },
  use: {
    baseURL: 'http://127.0.0.1:4199/clinicsync/',
    channel: process.env.BROWSER_CHANNEL || undefined,
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 940 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview:demo -- --base /clinicsync/',
    url: 'http://127.0.0.1:4199/clinicsync/',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
