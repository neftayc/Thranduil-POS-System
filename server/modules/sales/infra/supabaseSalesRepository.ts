import { createError } from 'h3'

import type {
  SalesPageResult,
  SalesRepository
} from '../ports'
import { getSupabaseUserClient } from '../../../utils/supabase'

export const makeSupabaseSalesRepository = (accessToken: string): SalesRepository => {
  const supabase = getSupabaseUserClient(accessToken)

  return {
    async getPage(): Promise<SalesPageResult> {
      const [productsRes, uomsRes, paymentRes, customersRes, customerGroupsRes, historyRes] = await Promise.all([
        supabase
          .from('product_catalog')
          .select('id, name, sku, brand, category_name, unit, sale_price, stock_on_hand')
          .eq('active', true)
          .order('name'),
        supabase
          .from('product_unit_conversions')
          .select('product_id, unit_name, factor_to_base, is_active')
          .eq('is_active', true),
        supabase
          .from('payment_method_catalog')
          .select('code, label')
          .eq('active', true)
          .order('sort_order')
          .order('label'),
        supabase.from('customers').select('id, name, customer_group').order('name'),
        supabase
          .from('customer_groups')
          .select('code, label')
          .eq('active', true)
          .order('sort_order')
          .order('label'),
        supabase
          .from('sales')
          .select(
            `
        id,
        sale_date,
        total,
        payment_method,
        status,
        series,
        number,
        created_at,
        customers (name),
        sale_items (
          id,
          unit_name,
          qty_uom,
          factor_to_base,
          price_unit_uom,
          qty,
          price_unit,
          total,
          products (name, sku, unit)
        )
      `
          )
          .order('created_at', { ascending: false })
          .limit(50)
      ])

      if (productsRes.error) throw createError({ statusCode: 500, statusMessage: productsRes.error.message })
      if (uomsRes.error) throw createError({ statusCode: 500, statusMessage: uomsRes.error.message })
      if (paymentRes.error) throw createError({ statusCode: 500, statusMessage: paymentRes.error.message })
      if (customersRes.error) throw createError({ statusCode: 500, statusMessage: customersRes.error.message })
      if (customerGroupsRes.error) throw createError({ statusCode: 500, statusMessage: customerGroupsRes.error.message })
      if (historyRes.error) throw createError({ statusCode: 500, statusMessage: historyRes.error.message })

      return {
        products: productsRes.data || [],
        conversions: uomsRes.data || [],
        paymentMethods: paymentRes.data || [],
        customers: customersRes.data || [],
        customerGroups: customerGroupsRes.data || [],
        salesHistory: historyRes.data || []
      }
    },

    async listHeld() {
      const { data, error } = await supabase
        .from('sales_orders')
        .select(
          `
      id,
      order_code,
      status,
      customer_id,
      payment_method,
      notes,
      total,
      created_at,
      updated_at,
      sales_order_items (
        id,
        product_id,
        unit_name,
        qty_uom,
        factor_to_base,
        auto_price_unit,
        price_unit_uom,
        pricing_source,
        pricing_detail,
        total,
        products (name, sku)
      )
    `
        )
        .eq('status', 'open')
        .order('updated_at', { ascending: false })
        .limit(120)

      if (error) throw createError({ statusCode: 500, statusMessage: error.message })
      return { orders: data || [] }
    }
  }
}
