import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

type Row = Record<string, string>

/**
 * R1 (F7-T4): totals from report_dashboard plus the six products furthest below their minimum. Amounts travel as
 * numeric text. Without reports.costs the cost fields are null.
 */
export const dashboard = async (tx: Tx, range: { from?: string; to?: string }, canSeeCosts: boolean) => {
  const [t] = (await tx.execute(sql`select * from public.report_dashboard(${range.from ?? null}::date, ${range.to ?? null}::date)`)) as Row[]
  const lowStock = await tx.execute(sql`
    select id, name, unit, stock_on_hand, min_stock from public.product_catalog_lite
    where tenant_id = public.current_tenant() and active and stock_on_hand <= min_stock
    order by stock_on_hand, name limit 6`)
  const cost = (v: string | undefined) => (canSeeCosts ? v ?? null : null)
  return {
    salesCount: Number(t!.sales_count), salesGross: t!.sales_gross, salesVoided: t!.sales_voided,
    salesReturned: t!.sales_returned, salesNet: t!.sales_net,
    purchasesCount: Number(t!.purchases_count), purchasesTotal: cost(t!.purchases_total),
    costOfSales: cost(t!.cost_of_sales), stockValue: cost(t!.stock_value),
    activeProducts: Number(t!.active_products), lowStock: Number(t!.low_stock), stockUnits: t!.stock_units,
    potentialRevenue: t!.potential_revenue, lowStockItems: lowStock
  }
}
