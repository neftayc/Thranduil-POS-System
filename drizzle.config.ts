import { defineConfig } from 'drizzle-kit'

// D37: Drizzle never owns migrations (the Supabase CLI does). This config exists only for `pnpm db:schema`,
// which introspects the database into the generated schema file. Never run `drizzle-kit generate/push/migrate`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './layers/core/server/shared/infrastructure/db/schema.ts',
  out: './.drizzle-pull',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' },
  schemaFilter: ['public'],
  // Tables app_backend cannot access (dropped in F1-T18) stay out of the generated schema.
  tablesFilter: ['!stg_*', '!import_batches', '!whatsapp_sessions']
})
