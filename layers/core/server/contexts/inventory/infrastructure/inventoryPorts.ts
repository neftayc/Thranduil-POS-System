import { randomUUID } from 'node:crypto'

import { sql } from 'drizzle-orm'

import { eventPublisher } from '../../../shared/infrastructure/outbox'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { CountPorts, InventoryPorts, ReservationPorts, TransferPorts } from '../application/ports'
import { makeDrizzleCountRepository } from './drizzleCountRepository'
import { makeDrizzleInventoryRepository } from './drizzleInventoryRepository'
import { makeDrizzleReservationRepository } from './drizzleReservationRepository'

/** Ports of inventory on the request's transaction (inside `uow.run`); events go to the business of that transaction. */
export const makeInventoryPorts = (tx: Tx): InventoryPorts => ({
  repo: makeDrizzleInventoryRepository(tx),
  events: {
    async publish(type, payload) {
      const [row] = await tx.execute<{ id: string }>(sql`select public.current_tenant() as id`)
      await eventPublisher.publish(tx, { tenantId: row!.id, type, payload })
    }
  }
})

/** Inventory ports plus counts, for the count use cases. */
export const makeCountPorts = (tx: Tx): CountPorts => ({
  ...makeInventoryPorts(tx),
  counts: makeDrizzleCountRepository(tx),
  now: () => new Date()
})

/** Inventory ports plus reservations, for the reservation use cases. */
export const makeReservationPorts = (tx: Tx): ReservationPorts => ({
  ...makeInventoryPorts(tx),
  reservations: makeDrizzleReservationRepository(tx)
})

/** Inventory ports plus ids, for transfers. */
export const makeTransferPorts = (tx: Tx): TransferPorts => ({ ...makeInventoryPorts(tx), newId: randomUUID })
