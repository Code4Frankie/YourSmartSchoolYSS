import { defineConfig, devices } from '@playwright/test';
import { WEB_PORT } from './tests/helpers.js';

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    timezoneId: 'Africa/Lagos',
    // Set BROWSER_PATH to use a Chrome that is already on the machine.
    launchOptions: process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {},
  },
  projects: [
    { name: 'phone', use: devices['Pixel 5'], grepInvert: /@only-wide/ },
    { name: 'computer', use: devices['Desktop Chrome'], grep: /@wide|@only-wide/ },
  ],
  // Needs the API's packages: run npm ci in api/ first.
  webServer: { command: 'node start.mjs', url: `http://localhost:${WEB_PORT}`, timeout: 120_000, reuseExistingServer: false },
});
