import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 45000,
  expect: { timeout: 10000 },
  use: {
    baseURL: 'http://127.0.0.1:4198',
    channel: process.env.BROWSER_CHANNEL || undefined,
    viewport: { width: 1440, height: 940 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node dist/api/server/main.js',
    url: 'http://127.0.0.1:4198/api/queue',
    env: {
      CLINIC_DATA_DIR: 'memory://',
      DATABASE_URL: '',
      SEED_DEMO: 'true',
      CLINIC_VOICE: 'demo',
      PORT: '4198',
      HOST: '127.0.0.1',
    },
    reuseExistingServer: false,
    timeout: 45000,
  },
});
