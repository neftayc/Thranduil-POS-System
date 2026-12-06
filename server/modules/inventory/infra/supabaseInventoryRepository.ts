import { createError } from 'h3'

import type { InventoryPageResult, InventoryRepository } from '../ports'
import { getSupabaseUserClient } from '../../../utils/supabase'

export const makeSupabaseInventoryRepository = (accessToken: string): InventoryRepository => {
  const supabase = getSupabaseUserClient(accessToken)

  return {
    async getPage(): Promise<InventoryPageResult> {
      const [productsRes, sessionRes] = await Promise.all([
        supabase
          .from('product_catalog')
          .select('id, sku, name, brand, unit, stock_on_hand, min_stock, avg_cost, sale_price, active')
          .order('name'),
        supabase
          .from('inventory_count_sessions')
          .select('*')
          .eq('status', 'open')
          .order('opened_at', { ascending: false })
          .limit(1)
      ])

      if (productsRes.error) throw createError({ statusCode: 500, statusMessage: productsRes.error.message })
      if (sessionRes.error) throw createError({ statusCode: 500, statusMessage: sessionRes.error.message })

      const session = sessionRes.data?.[0] || null
      let sessionItems: any[] = []
      if (session?.id) {
        const { data, error } = await supabase
          .from('inventory_count_items')
          .select('id, session_id, product_id, stock_system, counted, non_sellable, stock_final, delta_qty, avg_cost, reason, reconfirmed, applied, applied_at, updated_at')
          .eq('session_id', session.id)
          .order('updated_at', { ascending: false })

        if (error) throw createError({ statusCode: 500, statusMessage: error.message })
        sessionItems = data || []
      }

      return {
        products: productsRes.data || [],
        session,
        sessionItems
      }
    }
  }
}
