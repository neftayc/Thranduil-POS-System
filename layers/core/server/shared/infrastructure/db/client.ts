import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema'

export type Db = PostgresJsDatabase<typeof schema>

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal'])

/** TLS is required for every host except the local Supabase (direct port 54322). */
export const isRemoteDatabase = (url: string): boolean => !LOCAL_HOSTS.has(new URL(url).hostname)

/**
 * Builds a Drizzle client over postgres.js.
 * - `prepare: false`: Supavisor in transaction mode (port 6543) does not support prepared statements.
 * - `max: 1`: one connection per serverless instance; measure waits under concurrency in staging before raising it.
 */
export const createDb = (url: string, options: { max?: number } = {}): { db: Db; close: () => Promise<void> } => {
  const sql = postgres(url, {
    prepare: false,
    max: options.max ?? 1,
    ssl: isRemoteDatabase(url) ? 'require' : false
  })
  return { db: drizzle(sql, { schema }), close: () => sql.end({ timeout: 5 }) }
}

let instance: ReturnType<typeof createDb> | undefined

/** The client is created once per instance, on first use, from DATABASE_URL (app_backend role, never postgres). */
export const getDb = (): Db => {
  if (!instance) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    instance = createDb(url)
  }
  return instance.db
}
