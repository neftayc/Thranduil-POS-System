import { createHash } from 'node:crypto'

import { makeSalesPorts, registerSale } from '../../../../core/server/contexts/sales'
import { DomainError } from '../../../../core/server/shared/domain/errors'
import { effectivePermissions } from '../../../../core/server/shared/domain/permissions'
import { Quantity } from '../../../../core/server/shared/domain/quantity'
import { unitOfWork, type UnitOfWork } from '../../../../core/server/shared/infrastructure/unitOfWork'
import { SaleNotCommittedError, SaleRejectedByPosError, type SaleDraft } from '../application/contracts'
import { closeOperationHolds } from './stockHolds'

/** The same operation always maps to the same client request id, so a retry after a lost answer returns its sale. */
export const operationRequestId = (operationId: string) => {
  const h = createHash('sha256').update(`agent-operation:${operationId}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export interface DomainExecutorOptions {
  /** Who registers: the seller, or the reviewer approving a venta por confirmar. */
  user: { id: string; role: string }
  /** Re-checks that the user may still sell; a throw means nothing is registered. */
  authorize: () => Promise<unknown>
  tenantId: () => Promise<string>
  uow?: UnitOfWork
  log?: (message: string, detail: unknown) => void
}

/**
 * F6-T10 (D18): the agent registers through registerSale in this process (source 'agent'), with the operation as the
 * idempotency key. A domain error is a definitive rejection (rolled back); any other error is indeterminate, and
 * retrying it is safe because the same operation cannot register two sales (SV14).
 */
export const makeDomainSaleExecutor = ({ user, authorize, tenantId, uow = unitOfWork, log = console.error }: DomainExecutorOptions) =>
  async (draft: SaleDraft, beforeCommit: () => Promise<void>, operationId?: string) => {
    try {
      await authorize()
    } catch (err) {
      throw new SaleNotCommittedError(`${err instanceof Error ? err.message : 'Sin autorización.'} No se registró una venta.`)
    }
    const tenant = await tenantId()
    const can = effectivePermissions(user.role)
    await beforeCommit()
    try {
      const sale = await uow.run({ tenantId: tenant, userId: user.id }, async (tx) => {
        // The confirmed operation takes the stock it held: its reservation is consumed in the sale's transaction.
        if (operationId) await closeOperationHolds(tx, operationId, 'consumed')
        return registerSale(makeSalesPorts(tx, tenant), {
          userId: user.id,
          can: { adjust: can.has('sales.manual_discount'), onBehalf: can.has('sales.on_behalf'), approve: can.has('sales.approve') },
          clientRequestId: operationId ? operationRequestId(operationId) : null,
          customerId: draft.customer_id, soldBy: draft.sold_by ?? null, approvedBy: draft.approved_by ?? null, source: 'agent',
          sourceId: null, paymentMethod: draft.payment_method,
          lines: draft.items.map((i) => ({
            productId: i.product_id, unitName: i.unit_name, qty: Quantity.of(String(i.qty)), priceUnit: String(i.price_unit),
            reason: i.manual_reason ?? null
          }))
        })
      })
      return { saleId: sale.id, total: draft.total }
    } catch (err) {
      if (!(err instanceof DomainError)) throw err
      log('registerSale rechazó la venta del agente', { code: err.code, message: err.message })
      throw new SaleRejectedByPosError(err.code.slice(0, 12))
    }
  }
