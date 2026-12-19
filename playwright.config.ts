import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  // Les tests longs (5 minutes réelles) ne tournent qu'avec LONG=1.
  grepInvert: process.env.LONG ? undefined : /@long/,
  timeout: 120_000,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1180, height: 820 },
    hasTouch: true,
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
