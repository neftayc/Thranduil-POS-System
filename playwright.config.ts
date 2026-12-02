import { defineConfig, devices } from '@playwright/test'
import { config } from 'dotenv'

config({ quiet: true })

// F1-T0 / F1-T8: end-to-end scenarios against a local Supabase with synthetic data.
// Local: `pnpm e2e` (resets the LOCAL database, seeds it, runs the app on :3100 and the scenarios).
// CI: job `e2e` in .github/workflows/ci.yml.
const port = Number(process.env.E2E_PORT || 3100)

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.mjs',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node .output/server/index.mjs`,
    env: { PORT: String(port), NITRO_PORT: String(port) },
    url: `http://localhost:${port}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000
  }
})
