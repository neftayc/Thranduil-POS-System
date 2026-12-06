import { parseBig } from '../../../shared/domain/quantity'
import type { Quantity } from '../../../shared/domain/quantity'
import { invalidPurchaseLine, productNotFound, purchaseLine, purchaseNotFound } from '../domain/purchase'
import type { PurchasingPorts } from './ports'

export interface CorrectPurchaseInput {
  purchaseId: string
  items: readonly { id: string; unitName?: string | null; qty: Quantity; unitCost: string }[]
}

/**
 * Corrects purchase lines without breaking stock, FIFO or cost (replaces PC1–PC3, F5-T8): only lines whose entry was
 * not consumed (INV11); the entry is reversed and entered again, the previous version is kept. A line already equal
 * to the request is skipped, so a retry changes nothing.
 */
export const correctPurchase = async (ports: PurchasingPorts, input: CorrectPurchaseInput) => {
  const { repo } = ports
  const stored = await repo.lines(input.purchaseId)
  if (!stored) throw purchaseNotFound()
  const byId = new Map(stored.map((l) => [l.id, l]))
  if (input.items.some((i) => !byId.has(i.id))) throw invalidPurchaseLine()

  const units = await ports.units.forProducts(stored.map((l) => l.productId))
  const changes = input.items.flatMap((i) => {
    const previous = byId.get(i.id)!
    const product = units.get(previous.productId)
    if (!product) throw productNotFound()
    const line = purchaseLine(previous.productId, product.resolve(i.unitName ?? previous.unitName), i.qty, i.unitCost)
    const same = line.unitName === previous.unitName && line.qtyUom.toNumericString() === previous.qtyUom &&
      parseBig(line.unitCostUom).eq(parseBig(previous.unitCostUom))
    return same ? [] : [{ previous, line }]
  })
  if (!changes.length) return { ok: true as const, changed: 0 }

  for (const { previous, line } of changes) await repo.correctLine(previous, line)
  await ports.stock.correctPurchase(input.purchaseId, changes.map(({ previous, line }) => ({
    productId: line.productId, purchaseItemId: previous.id, qtyBase: line.qtyBase, unitCostBase: line.unitCostBase
  })))
  const total = await repo.refreshTotal(input.purchaseId)
  await ports.events.publish('PurchaseCorrected', { purchaseId: input.purchaseId, total, lines: changes.map((c) => c.previous.id) })
  return { ok: true as const, changed: changes.length }
}
