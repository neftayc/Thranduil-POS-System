import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// h3 is stubbed so server modules load outside Nuxt (see tests/stubs/h3.mjs).
const alias = { h3: fileURLToPath(new URL('./tests/stubs/h3.mjs', import.meta.url)) }

export default defineConfig({
  test: {
    // Tests use temporary directories and file-backed stores: run files one at a time.
    fileParallelism: false,
    // Cold-loading TypeScript modules and the disposable Postgres test need more than the 5s default.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Playwright specs live in tests/e2e and run with `pnpm e2e`.
    exclude: ['**/node_modules/**', 'tests/e2e/**'],
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.test.ts', 'tests/*.test.mjs'],
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          environment: 'node',
          include: ['tests/integration/**/*.test.ts'],
        },
      },
    ],
  },
})
