import { eventPublisher } from '../../../shared/infrastructure/outbox'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { SalesPorts } from '../application/ports'
import { makeDrizzleSalesRepository } from './drizzleSalesRepository'
import { nextDocumentNumber } from './drizzleDocumentSeries'
import { makeSalePricing } from './salePricing'
import { makeSaleStock } from './saleStock'

/** Ports of sales on the request's transaction (inside `uow.run`). */
export const makeSalesPorts = (tx: Tx, tenantId: string): SalesPorts => ({
  repo: makeDrizzleSalesRepository(tx),
  pricing: makeSalePricing(tx, tenantId),
  stock: makeSaleStock(tx),
  nextNumber: () => nextDocumentNumber(tx, 'ticket'),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) }
})
