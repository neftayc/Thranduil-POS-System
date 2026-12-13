import { closeReservationsOf, makeReservationPorts, reservedByProduct, reserveStock } from '../../../../core/server/contexts/inventory'
import { DomainError } from '../../../../core/server/shared/domain/errors'
import { Quantity } from '../../../../core/server/shared/domain/quantity'
import { unitOfWork, type Tx, type UnitOfWork, type UnitOfWorkContext } from '../../../../core/server/shared/infrastructure/unitOfWork'
import type { Reservation, StockHolds } from '../application/contracts'

// F6-T10: the ventas por confirmar hold their stock in the shared reservations (source 'agent_operation').

const SOURCE = 'agent_operation'

/** Consumes (confirmed sale) or releases the active reservations of an operation, inside the caller's transaction. */
export const closeOperationHolds = (tx: Tx, operationId: string, status: 'consumed' | 'released') =>
  closeReservationsOf(makeReservationPorts(tx), SOURCE, operationId, status)

/**
 * Each call runs in the business's unit of work. In dry-run nothing is written: `hold` only reports what it would
 * hold, and the reads are the real ones.
 */
export const makeStockHolds = (context: () => Promise<UnitOfWorkContext>, options: { dryRun?: boolean; uow?: UnitOfWork } = {}): StockHolds => {
  const run = async <T>(fn: (tx: Tx) => Promise<T>) => (options.uow ?? unitOfWork).run(await context(), fn)
  return {
    reserved: exceptOperationId => run(async (tx) => {
      const totals = await reservedByProduct(makeReservationPorts(tx), exceptOperationId ? { sourceType: SOURCE, sourceId: exceptOperationId } : null)
      return new Map([...totals].map(([id, qty]) => [id, Number(qty.toNumericString())]))
    }),

    // Idempotent: the operation's previous reservations are released first, so it never holds twice.
    hold: async (operationId, reservations, expiresAt) => options.dryRun ? reservations : run(async (tx) => {
      const ports = makeReservationPorts(tx)
      await closeReservationsOf(ports, SOURCE, operationId, 'released')
      const held: Reservation[] = []
      // In product order, like every balance lock (§4.1).
      for (const r of [...reservations].sort((a, b) => (a.product_id < b.product_id ? -1 : 1))) {
        const qty = Quantity.of(r.qty.toFixed(3))
        if (qty.isZero()) continue
        try {
          await reserveStock(ports, { productId: r.product_id, qty, sourceType: SOURCE, sourceId: operationId, expiresAt: new Date(expiresAt) })
          held.push(r)
        } catch (error) {
          // Not a stock item, or taken meanwhile by a POS sale (INV4): that line stays unreserved.
          if (!(error instanceof DomainError)) throw error
        }
      }
      return held
    }),

    release: async (operationId) => {
      if (!options.dryRun) await run(tx => closeOperationHolds(tx, operationId, 'released'))
    }
  }
}
