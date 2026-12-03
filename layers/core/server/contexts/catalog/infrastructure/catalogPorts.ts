import { randomBytes } from 'node:crypto'

import { eventPublisher } from '../../../shared/infrastructure/outbox'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { CatalogPorts } from '../application/ports'
import { makeDrizzleCatalogRepository } from './drizzleCatalogRepository'
import { makeLegacyBasePrice } from './legacy/legacyBasePrice'
import { makeLegacyStockOverride } from './legacy/legacyStockOverride'

/** Ports of the catalog on the request's transaction (inside `uow.run`). */
export const makeCatalogPorts = (tx: Tx, tenantId: string): CatalogPorts => ({
  repo: makeDrizzleCatalogRepository(tx),
  basePrice: makeLegacyBasePrice(tx),
  stock: makeLegacyStockOverride(tx),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) },
  skuSuffix: () => randomBytes(4).toString('hex').toUpperCase()
})
