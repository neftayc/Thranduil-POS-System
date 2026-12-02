import { defineConfig } from 'drizzle-kit'

// D37: Drizzle never owns migrations (the Supabase CLI does). This config exists only for `pnpm db:schema`,
// which introspects the database into the generated schema file. Never run `drizzle-kit generate/push/migrate`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './layers/core/server/shared/infrastructure/db/schema.ts',
  out: './.drizzle-pull',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' },
  schemaFilter: ['public'],
  // The legacy stg_*, import_batches and whatsapp_sessions tables were dropped in F1-T18.
})
