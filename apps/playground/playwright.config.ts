/** Browser tests of the playground. They read the built library, so build it first. */
import { defineConfig } from '@playwright/test';

const PORT = 5417;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.pw.ts', // so that Vitest does not pick them up
  workers: 2,
  use: { baseURL: `http://127.0.0.1:${PORT}`, channel: 'chrome', viewport: { width: 1280, height: 720 } },
  webServer: { command: `vite --host 127.0.0.1 --port ${PORT} --strictPort`, url: `http://127.0.0.1:${PORT}` },
});
