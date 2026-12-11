import { and, eq, sql } from 'drizzle-orm'

import { Money } from '../../../shared/domain/money'
import { cashMovements, cashSessions } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { CashRepository } from '../application/ports'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`
const mainLocation = sql`public.default_location_id(${tenant})`

export const makeDrizzleCashRepository = (tx: Tx): CashRepository => ({
  async insertSession(openingAmount) {
    // The partial unique index (one open per user and location) turns a second open into no row.
    const rows = await tx.insert(cashSessions).values({ locationId: mainLocation, userId: user, openingAmount: openingAmount.toNumericString() })
      .onConflictDoNothing().returning({ id: cashSessions.id })
    return rows[0]?.id ?? null
  },

  async openSession(lock) {
    const query = tx.select({ id: cashSessions.id, opening: cashSessions.openingAmount, openedAt: cashSessions.openedAt }).from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenant), eq(cashSessions.userId, user), eq(cashSessions.status, 'open'), eq(cashSessions.locationId, mainLocation)))
    const [row] = lock ? await query.for(lock) : await query
    return row ? { id: row.id, openingAmount: Money.of(row.opening), openedAt: row.openedAt } : null
  },

  async flows(sessionId) {
    const rows = await tx.select({ type: cashMovements.type, amount: cashMovements.amount }).from(cashMovements)
      .where(and(eq(cashMovements.tenantId, tenant), eq(cashMovements.sessionId, sessionId)))
    return rows.map((r) => ({ type: r.type as 'sale_cash', amount: Money.of(r.amount) }))
  },

  async insertMovement(sessionId, type, amount, reason) {
    await tx.insert(cashMovements).values({ sessionId, type, amount: amount.toNumericString(), reason, createdBy: user })
  },

  async close(sessionId, expected, counted, notes) {
    await tx.update(cashSessions).set({
      status: 'closed', closedAt: sql`now()`, expectedAmount: expected.toNumericString(), countedAmount: counted.toNumericString(), notes
    }).where(and(eq(cashSessions.tenantId, tenant), eq(cashSessions.id, sessionId)))
  }
})
