import type { Money } from '../../../shared/domain/money'
import type { PricingPorts } from './ports'

// Retail price history (product_prices, the single source, §3.5): a new current price only when it changed, plus the
// derived copy in products.sale_price. Replaces steps 8–9 of upsert_product_catalog.
export const setBasePrice = async ({ repo, events }: PricingPorts, productId: string, price: Money) => {
  const amount = price.round().toNumericString()
  const current = await repo.currentRetailPrice(productId)
  if (current?.amount !== amount) {
    await repo.replaceRetailPrice(productId, amount, current?.id ?? null)
    await events.publish('BasePriceChanged', { productId, amount, previous: current?.amount ?? null })
  }
  await repo.copySalePrice(productId, amount)
}
