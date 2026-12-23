import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4817);
const viewport = { width: 1000, height: 700 };

export default defineConfig({
  testDir: 'e2e',
  // The tests watch animation; more browsers at once would only starve each other of frames.
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
  ],
  webServer: {
    command: 'node e2e/serve.js',
    url: `http://127.0.0.1:${port}/e2e/fixtures/page.html`,
    reuseExistingServer: false,
    env: { E2E_PORT: String(port) },
  },
});
