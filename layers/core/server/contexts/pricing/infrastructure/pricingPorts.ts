import { eventPublisher } from '../../../shared/infrastructure/outbox'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { PricingPorts } from '../application/ports'
import { makeDrizzlePricingRepository } from './drizzlePricingRepository'
import { makeProductUnits } from './productUnits'

/** Ports of pricing on the request's transaction (inside `uow.run`). */
export const makePricingPorts = (tx: Tx, tenantId: string): PricingPorts => ({
  repo: makeDrizzlePricingRepository(tx),
  units: makeProductUnits(tx),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) },
  now: () => new Date()
})
