import type { Quantity } from '../../../shared/domain/quantity'
import { invalidTransfer } from '../domain/errors'
import type { TransferPorts } from './ports'
import { issue, receive } from './stock'

export interface TransferStockInput {
  productId: string
  from: string
  to: string
  qty: Quantity
}

/**
 * D7: moves stock between two locations of the business in one transaction. The origin issues through FIFO
 * (`transfer_out`); the destination receives one layer per allocation, at its exact cost (`transfer_in`), so the
 * inventory value does not change.
 */
export const transferStock = async (ports: TransferPorts, input: TransferStockInput) => {
  const { repo } = ports
  if (input.from === input.to || !(await repo.activeLocation(input.from)) || !(await repo.activeLocation(input.to))) throw invalidTransfer()
  // §4.1: one fixed lock order (by location id), so two opposite transfers do not deadlock.
  const [first, second] = [input.from, input.to].sort()
  const balances = new Map([
    [first!, (await repo.lockBalances([input.productId], first!)).get(input.productId)!],
    [second!, (await repo.lockBalances([input.productId], second!)).get(input.productId)!]
  ])
  const origin = balances.get(input.from)!
  const destination = balances.get(input.to)!

  const transferId = ports.newId()
  const ref = { refTable: 'stock_transfer', refId: transferId }
  const { allocations } = await issue(ports, origin, input.from, input.qty, { ...ref, type: 'transfer_out' })
  for (const a of allocations) {
    await receive(ports, destination, input.to, a.qty, a.unitCost, { ...ref, type: 'transfer_in' }, { source: 'transfer' })
  }
  await ports.events.publish('StockTransferred', {
    transferId, productId: input.productId, from: input.from, to: input.to, qty: input.qty.toNumericString()
  })
  return { ok: true as const, transferId }
}
