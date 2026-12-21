import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run start',
    url: `${baseURL}/api/config`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      APP_MODE: 'demo',
      NODE_ENV: 'test',
      PORT: '4173',
      APP_URL: baseURL,
      DATA_DIR: mkdtempSync(join(tmpdir(), 'rental-record-browser-')),
      DATABASE_URL: '',
    },
  },
});
