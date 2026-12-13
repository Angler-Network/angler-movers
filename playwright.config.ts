import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3100);
// One new, empty data directory per run. The workers load this file again, so they take it from the environment.
process.env.E2E_DATA_DIR ??= mkdtempSync(join(tmpdir(), 'movers-e2e-'));

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e-results',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  fullyParallel: true,
  // A form that is used before the page has hydrated must not fail a required check.
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 1,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  // The production build in demo mode, as a reader runs it from the README: no key, and a data directory with no note in it.
  webServer: {
    command: `node ../../node_modules/next/dist/bin/next start -p ${PORT} -H 127.0.0.1`,
    cwd: 'apps/web',
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: 'production',
      DEMO_MODE: 'true',
      MOVERS_DATA_DIR: process.env.E2E_DATA_DIR,
      COINGECKO_API_KEY: '',
      ANGLER_API_KEY: '',
      LLM_API_KEY: '',
    },
  },
});
