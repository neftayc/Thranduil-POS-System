import { sql } from 'drizzle-orm'

import { getDb, type Db } from './db/client'

/** Transaction handle handed to a use case; every statement inside runs in the same transaction. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export type UnitOfWorkContext = {
  tenantId: string
  userId: string
}

export type UnitOfWork = {
  /**
   * Runs `fn` in one transaction: everything is committed or nothing is. Inside it `app.tenant_id` and `app.user_id`
   * are set with `set_config(..., true)` (transaction-local, safe behind Supavisor), so RLS and the Drizzle helpers
   * see the authorised business and user. If `fn` throws, the transaction is rolled back and the error rethrown.
   */
  run: <T>(ctx: UnitOfWorkContext, fn: (tx: Tx) => Promise<T>) => Promise<T>
}

export const createUnitOfWork = (getClient: () => Db): UnitOfWork => ({
  run: (ctx, fn) =>
    getClient().transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.tenant_id', ${ctx.tenantId}, true), set_config('app.user_id', ${ctx.userId}, true)`
      )
      return fn(tx)
    })
})

/** Default unit of work over the shared per-instance client (DATABASE_URL). */
export const unitOfWork: UnitOfWork = createUnitOfWork(getDb)
