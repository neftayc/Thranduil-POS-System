// Seeds the synthetic baseline once per run (F1-T0). Expects a freshly reset local database:
//   supabase db reset --local && pnpm exec playwright test
import { config } from 'dotenv'
import { seedBaseline } from './fixtures/baseline.mjs'

export default async function globalSetup() {
  config({ quiet: true })
  if (process.env.E2E_SKIP_SEED === '1') return
  await seedBaseline(process.env)
}
