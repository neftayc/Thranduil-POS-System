import { sql } from 'drizzle-orm'

import { createDb, getDb } from '../../../../core/server/shared/infrastructure/db/client'
import type { Tx } from '../../../../core/server/shared/infrastructure/unitOfWork'

// Database access of the agent stores (F8-T4). Each call runs in a short transaction bound to the business, so the
// tenant_guard policies of the agent tables apply.

/** Business the store works for, resolved on first use (today the fallback business; per business in F8-T5). */
export type TenantSource = () => Promise<string>

export const inTenant = async <T>(tenant: TenantSource, fn: (...args: [Tx]) => Promise<T>, db = getDb()): Promise<T> => {
  const tenantId = await tenant()
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`)
    return fn(tx)
  })
}

let lockClient: ReturnType<typeof createDb> | undefined
/**
 * Own connection for the agent's exclusive section: it keeps a transaction (and its advisory lock) open while the
 * work runs on the shared client, which has a single connection. Transaction-scoped locks are the only ones that are
 * safe behind Supavisor in transaction mode.
 */
export const getLockDb = () => {
  if (!lockClient) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    // Each business holds its lock on its own connection for the whole agent turn, so one connection per
    // concurrently active business: with a single one, a second business would wait instead of being told «busy».
    lockClient = createDb(url, { max: Number(process.env.POS_AGENT_LOCK_CONNECTIONS || 10) })
  }
  return lockClient.db
}
