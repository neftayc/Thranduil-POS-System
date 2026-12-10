import { eventPublisher } from '../../../shared/infrastructure/outbox'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { CashPorts, SalesPorts } from '../application/ports'
import { makeDrizzleCashRepository } from './drizzleCashRepository'
import { makeDrizzleOrderRepository } from './drizzleOrderRepository'
import { makeDrizzleSalesRepository } from './drizzleSalesRepository'
import { nextDocumentNumber } from './drizzleDocumentSeries'
import { makeSalePricing } from './salePricing'
import { makeSaleStock } from './saleStock'

/** Ports of sales on the request's transaction (inside `uow.run`). */
export const makeSalesPorts = (tx: Tx, tenantId: string): SalesPorts => ({
  repo: makeDrizzleSalesRepository(tx),
  cash: makeDrizzleCashRepository(tx),
  pricing: makeSalePricing(tx, tenantId),
  stock: makeSaleStock(tx),
  orders: makeDrizzleOrderRepository(tx),
  nextNumber: (docType) => nextDocumentNumber(tx, docType),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) },
  now: () => new Date()
})

/** Ports of the cash use cases. */
export const makeCashPorts = (tx: Tx, tenantId: string): CashPorts => ({
  cash: makeDrizzleCashRepository(tx),
  events: { publish: async (type, payload) => void (await eventPublisher.publish(tx, { tenantId, type, payload })) }
})
