import { randomUUID } from 'node:crypto'

import { eventPublisher } from '../../../shared/infrastructure/outbox'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { CountPorts, InventoryPorts, ReservationPorts, TransferPorts } from '../application/ports'
import { makeDrizzleCountRepository } from './drizzleCountRepository'
import { makeDrizzleInventoryRepository } from './drizzleInventoryRepository'
import { makeDrizzleReservationRepository } from './drizzleReservationRepository'

/** Ports of inventory on the request's transaction (inside `uow.run`). */
export const makeInventoryPorts = (tx: Tx): InventoryPorts => ({ repo: makeDrizzleInventoryRepository(tx) })

/** Inventory ports plus counts and events, for the count use cases. */
export const makeCountPorts = (tx: Tx, tenantId: string): CountPorts => ({
  ...makeInventoryPorts(tx),
  counts: makeDrizzleCountRepository(tx),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) },
  now: () => new Date()
})

/** Inventory ports plus reservations, for the reservation use cases. */
export const makeReservationPorts = (tx: Tx): ReservationPorts => ({
  ...makeInventoryPorts(tx),
  reservations: makeDrizzleReservationRepository(tx)
})

/** Inventory ports plus events, for transfers. */
export const makeTransferPorts = (tx: Tx, tenantId: string): TransferPorts => ({
  ...makeInventoryPorts(tx),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) },
  newId: randomUUID
})
