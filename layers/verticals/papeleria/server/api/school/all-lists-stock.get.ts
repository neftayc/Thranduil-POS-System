import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { completableSetsWithTolerance, pickDefaultBrand, priceSchoolItems, type SchoolList } from '../../application/schoolPricing'
import { unwrap } from '../../infrastructure/schoolDb'

// Every active list of the business ranked by what its stock can sell. Any member reads (school_stock.view).
export default defineApiHandler({ permission: 'school_stock.view' }, async (ctx) => {
  const { tenantId } = ctx
  const supabase = getSupabaseAdminClient()

  const lists = unwrap(await supabase
    .from('pap_lists')
    .select(`
      id, year, active, notes,
      institution:pap_institutions(name),
      grade:pap_grades(name, level),
      section:pap_sections(name),
      items:pap_list_items(
        id, item_description, qty,
        brands:pap_list_item_brands(
          id, is_default,
          product:products(id, name, sale_price)
        )
      )
    `)
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .overrideTypes<SchoolList[], { merge: false }>())
  await priceSchoolItems(ctx, (lists ?? []).flatMap((list) => list.items ?? []))

  const result = (lists || []).map((list) => {
    let price_min = 0 // Sum of the cheapest product for each item
    let price_max = 0 // Sum of the most expensive product for each item
    let total_price = 0 // Sum of the default products
    const completable_sets_arr: number[] = []
    let items_with_product = 0
    const total_items = list.items?.length || 0

    list.items?.forEach((item) => {
      const product = pickDefaultBrand(item.brands)?.product

      // Price ranges over every brand of the item
      const qty_needed = item.qty || 1
      const item_prices = item.brands
        ?.filter((b) => b.product && b.product.sale_price)
        .map((b) => b.product!.sale_price!) || []

      if (item_prices.length > 0) {
        price_min += Math.min(...item_prices) * qty_needed
        price_max += Math.max(...item_prices) * qty_needed
      }

      if (product) {
        items_with_product++
        const price = product.sale_price || 0
        const stock = product.stock_on_hand || 0
        total_price += price * qty_needed
        completable_sets_arr.push(Math.floor(stock / qty_needed))
      } else {
        completable_sets_arr.push(0) // An item without a linked product completes no set
      }
    })

    const completable_sets = completableSetsWithTolerance(completable_sets_arr, total_items)
    const coverage_pct = total_items > 0 ? (items_with_product / total_items) * 100 : 0
    const realizable_value = completable_sets * total_price
    const score = realizable_value * 0.5 + coverage_pct * 10 + completable_sets * 5

    return {
      id: list.id,
      institution_name: list.institution?.name,
      grade_name: list.grade?.name,
      grade_level: list.grade?.level,
      section_name: list.section?.name,
      year: list.year,
      total_price,
      price_min,
      price_max,
      completable_sets,
      realizable_value,
      coverage_pct,
      total_items,
      items_with_product,
      score,
      badge: null as string | null
    }
  })

  result.sort((a, b) => b.score - a.score)

  const [top] = result
  if (top && top.score > 0) top.badge = '⭐ Mayor retorno'
  result.forEach((r, i) => {
    // Good coverage but no complete set: suggest restocking
    if (i > 0 && r.coverage_pct >= 80 && r.completable_sets === 0 && !r.badge) r.badge = '📦 Sugiere restock'
    if (i > 0 && r.completable_sets >= 10 && !r.badge) r.badge = '🔥 Alta rotación'
  })

  return result
})
