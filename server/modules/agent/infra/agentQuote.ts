import type { SupabaseClient } from '@supabase/supabase-js'

import { makePricingPorts, resolvePrices } from '../../../../layers/core/server/contexts/pricing'
import { unitOfWork } from '../../../../layers/core/server/shared/infrastructure/unitOfWork'
import { getSupabaseAdminClient } from '../../../../layers/core/server/utils/supabase'
import type { ValidationCatalog } from '../app/validateDraft'

// The official price for the agent (F4-T9): pricing.resolvePrices instead of the resolve_sale_item_pricing RPC. The
// agent still verifies every price against it («la IA interpreta, el código verifica»). It has no business in its
// session yet: it prices in the platform's fallback business, as the RPC did, as the seller or reviewer `userId`.
/** The platform's fallback business: the agent's sessions have no business of their own yet. Cached once found. */
export const makeFallbackTenant = (db: SupabaseClient = getSupabaseAdminClient()) => {
  let tenant: Promise<string> | undefined
  const read = async () => {
    const { data, error } = await db.from('platform_config').select('fallback_tenant_id').limit(1).maybeSingle()
    if (error || !data?.fallback_tenant_id) throw error || new Error('Negocio no configurado')
    return String(data.fallback_tenant_id)
  }
  return () => (tenant ??= read().catch((err) => { tenant = undefined; throw err }))
}

export const makeAgentQuote = (userId: string, db: SupabaseClient = getSupabaseAdminClient()): ValidationCatalog['quote'] => {
  const fallbackTenant = makeFallbackTenant(db)
  return async (product, qty, unit, customerId) => {
    const tenantId = await fallbackTenant()
    const [r] = await unitOfWork.run({ tenantId, userId }, (tx) =>
      resolvePrices(makePricingPorts(tx, tenantId), {
        lines: [{ productId: product.id, unit: unit || product.unit, qty: String(qty) }],
        customerId
      })
    )
    return { unit_name: r!.unit, price: Number(r!.priceUom), factor: Number(r!.factor), currency: r!.currency }
  }
}
