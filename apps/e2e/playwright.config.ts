import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// The real app in a real browser: the built API, the built website, and an empty test database.
// Run "pnpm e2e" from the main folder: it builds first.

const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://cosmo_app:cosmo_app@localhost:5432/cosmo_test';
const OWNER_DB = process.env.TEST_MIGRATION_DATABASE_URL ?? 'postgres://cosmo_owner:cosmo_owner@localhost:5432/cosmo_test';

// Read by the API, and by the tests when they make a wholesaler
const env = {
  // Turns off the limit on logins per minute, as in the API tests
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DB,
  MIGRATION_DATABASE_URL: OWNER_DB,
  TEST_MIGRATION_DATABASE_URL: OWNER_DB,
  WEB_ORIGIN: 'http://localhost:3000',
  PORT: '4000',
  // Only for this test database
  PLATFORM_KEY: Buffer.alloc(32, 7).toString('base64'),
  // Photos of the tests, away from the ones of the app
  STORAGE_DRIVER: 'local',
  LOCAL_UPLOAD_DIR: join(tmpdir(), 'cosmo-e2e-uploads'),
  // Never ask the real AI service from a test
  ANTHROPIC_API_KEY: '',
};
Object.assign(process.env, env);

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  // A flaky test is a bug to fix, so nothing is tried again
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:3000',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    // Always a new server on an empty database, never one that is already running with real data
    { command: 'tsx prepare-db.ts && node ../api/dist/server.js', url: 'http://localhost:4000/health', env, reuseExistingServer: false },
    { command: 'pnpm --filter @cosmo/web start', url: 'http://localhost:3000/ar', env: { NODE_ENV: 'production' }, reuseExistingServer: false },
  ],
});
