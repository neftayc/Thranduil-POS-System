import { makeProductUnits } from '../../catalog'
import { eventPublisher } from '../../../shared/infrastructure/outbox'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { PurchasingPorts } from '../application/ports'
import { makeDrizzlePurchasingRepository } from './drizzlePurchasingRepository'
import { makeStockReceiver } from './stockReceiver'

/** Ports of purchasing on the request's transaction (inside `uow.run`). Units resolve with the catalog rules. */
export const makePurchasingPorts = (tx: Tx, tenantId: string): PurchasingPorts => ({
  repo: makeDrizzlePurchasingRepository(tx),
  units: makeProductUnits(tx),
  stock: makeStockReceiver(tx),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) },
  now: () => new Date()
})
