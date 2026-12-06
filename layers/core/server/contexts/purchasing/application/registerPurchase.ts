import type { Quantity } from '../../../shared/domain/quantity'
import { productNotFound, purchaseDate, purchaseLine, purchaseTotal, supplierNotFound } from '../domain/purchase'
import type { PurchasingPorts } from './ports'

export interface RegisterPurchaseInput {
  clientRequestId?: string | null
  supplierId?: string | null
  invoiceNo?: string | null
  purchaseDate?: Date | null
  lines: readonly { productId: string; unitName?: string | null; qty: Quantity; unitCost: string }[]
}

/**
 * Replaces create_purchase (F5-T7): header, lines, one layer and movement per line, balances and average cost, and
 * PurchaseRegistered, in the caller's unit of work. Repeating a client request id returns the first purchase.
 */
export const registerPurchase = async (ports: PurchasingPorts, input: RegisterPurchaseInput) => {
  const { repo } = ports
  if (input.clientRequestId) {
    const existing = await repo.findByClientRequest(input.clientRequestId)
    if (existing) return { id: existing, replayed: true }
  }
  if (input.supplierId && !(await repo.supplierExists(input.supplierId))) throw supplierNotFound()

  const units = await ports.units.forProducts(input.lines.map((l) => l.productId))
  const lines = input.lines.map((l) => {
    const product = units.get(l.productId)
    if (!product) throw productNotFound()
    return purchaseLine(l.productId, product.resolve(l.unitName), l.qty, l.unitCost)
  })
  const date = purchaseDate(input.purchaseDate, ports.now())
  const total = purchaseTotal(lines)

  const id = await repo.insertPurchase({
    clientRequestId: input.clientRequestId ?? null, supplierId: input.supplierId ?? null, invoiceNo: input.invoiceNo ?? null,
    purchaseDate: date, total
  })
  // A concurrent request with the same id committed first: its purchase is the result.
  if (!id) return { id: (await repo.findByClientRequest(input.clientRequestId!))!, replayed: true }

  const received = []
  for (const line of lines) {
    received.push({ productId: line.productId, purchaseItemId: await repo.insertLine(id, line), qtyBase: line.qtyBase, unitCostBase: line.unitCostBase })
  }
  await ports.stock.receivePurchase(id, date, received)
  await ports.events.publish('PurchaseRegistered', { purchaseId: id, total, lines: lines.length })
  return { id, replayed: false }
}
