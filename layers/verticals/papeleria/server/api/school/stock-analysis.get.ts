import { createError, getQuery } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import {
  completableSetsWithTolerance, pickDefaultBrand, priceSchoolItems, type SchoolBrand, type SchoolList
} from '../../application/schoolPricing'

const VARIANTS = ['default', 'economic', 'premium'] as const
type Variant = (typeof VARIANTS)[number]
type MatchStatus = 'no_match' | 'ok' | 'low' | 'out_of_stock'
const perVariant = <T>(make: () => T) => ({ default: make(), economic: make(), premium: make() }) as Record<Variant, T>

// One list of the business with each item valued in its default, cheapest and dearest brand. Any member reads
// (school_stock.view).
export default defineApiHandler({ permission: 'school_stock.view' }, async (ctx) => {
  const { event, tenantId } = ctx
  const query = getQuery(event)
  if (!query.list_id) throw createError({ statusCode: 400, statusMessage: 'list_id requerido' })

  const supabase = getSupabaseAdminClient()

  const { data: listData, error } = await supabase
    .from('pap_lists')
    .select(`
      id, year, active, notes,
      institution:pap_institutions(name),
      grade:pap_grades(name, level),
      section:pap_sections(name),
      items:pap_list_items(
        id, item_description, qty, sort_order, notes,
        brands:pap_list_item_brands(
          id, brand, is_default,
          product:products(id, sku, name, sale_price, unit)
        )
      )
    `)
    .eq('tenant_id', tenantId)
    .eq('id', query.list_id)
    .single()
    .overrideTypes<SchoolList, { merge: false }>()

  if (error || !listData) throw createError({ statusCode: 404, statusMessage: 'Lista no encontrada' })
  await priceSchoolItems(ctx, listData.items || [])

  const total_price = perVariant(() => 0)
  const completable_sets_arr = perVariant((): number[] => [])
  const items_with_product = perVariant(() => 0)
  const total_items = listData.items?.length || 0

  const items = listData.items?.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map((item) => {
    const qty_needed = item.qty || 1

    const defaultBrand = pickDefaultBrand(item.brands)
    // Cheapest and dearest priced brands (the default one when none is priced)
    let minPriceBrand: SchoolBrand | undefined = defaultBrand
    let maxPriceBrand: SchoolBrand | undefined = defaultBrand
    item.brands?.forEach((b) => {
      const price = b.product?.sale_price
      if (!price) return
      if (!minPriceBrand?.product?.sale_price || price < minPriceBrand.product.sale_price) minPriceBrand = b
      if (!maxPriceBrand?.product?.sale_price || price > maxPriceBrand.product.sale_price) maxPriceBrand = b
    })
    const brands: Record<Variant, SchoolBrand | undefined> = { default: defaultBrand, economic: minPriceBrand, premium: maxPriceBrand }

    const item_subtotals = perVariant(() => 0)
    const match_statuses = perVariant((): MatchStatus => 'no_match')

    VARIANTS.forEach((v) => {
      const product = brands[v]?.product
      if (!product) {
        completable_sets_arr[v].push(0)
        return
      }
      items_with_product[v]++
      const price = product.sale_price || 0
      const stock = product.stock_on_hand || 0
      item_subtotals[v] = price * qty_needed
      total_price[v] += item_subtotals[v]
      completable_sets_arr[v].push(Math.floor(stock / qty_needed))
      match_statuses[v] = stock >= qty_needed ? 'ok' : stock > 0 ? 'low' : 'out_of_stock'
    })

    const variant = (v: Variant) => {
      const product = brands[v]?.product
      return {
        linked_product: product
          ? {
              id: product.id,
              sku: product.sku,
              name: product.name,
              brand: brands[v]?.brand,
              sale_price: product.sale_price,
              stock_on_hand: product.stock_on_hand,
              unit: product.unit
            }
          : null,
        subtotal: item_subtotals[v],
        match_status: match_statuses[v]
      }
    }

    return {
      id: item.id,
      description: item.item_description,
      qty: item.qty,
      notes: item.notes,
      variants: { default: variant('default'), economic: variant('economic'), premium: variant('premium') }
    }
  })

  const metric = (v: Variant) => {
    const completable_sets = completableSetsWithTolerance(completable_sets_arr[v], total_items)
    return {
      total_price: total_price[v],
      completable_sets,
      realizable_value: completable_sets * total_price[v],
      coverage_pct: total_items > 0 ? (items_with_product[v] / total_items) * 100 : 0,
      items_with_product: items_with_product[v]
    }
  }

  return {
    list: {
      id: listData.id,
      institution_name: listData.institution ? listData.institution.name : undefined,
      grade_name: listData.grade ? listData.grade.name : undefined,
      grade_level: listData.grade ? listData.grade.level : undefined,
      section_name: listData.section ? listData.section.name : undefined,
      year: listData.year,
      notes: listData.notes
    },
    metrics: { default: metric('default'), economic: metric('economic'), premium: metric('premium'), total_items },
    items: items || []
  }
})
