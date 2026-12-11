import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

type Query = { as_of_date?: string; include_adjust_out_as_sales: boolean; limit: number }

/** R5 (F7-T9): report_sales_restock for the current business, with the scenario the page shows. */
export const salesRestock = async (tx: Tx, q: Query) => {
  const [row] = (await tx.execute(sql`select
    coalesce(${q.as_of_date ?? null}::date, (now() at time zone coalesce((select timezone from public.tenant_settings
      where tenant_id = public.current_tenant()), 'America/Lima'))::date) as as_of`)) as { as_of: string }[]
  const asOf = String(row!.as_of).slice(0, 10)
  const [report] = (await tx.execute(sql`select public.report_sales_restock(
    ${asOf}::date, ${q.include_adjust_out_as_sales}, ${q.limit}) as report`)) as { report: object }[]
  return {
    scenario: {
      generated_at: new Date().toISOString(), as_of_date: asOf, base_period_start: `${Number(asOf.slice(0, 4)) - 1}-01-01`,
      base_period_end_inclusive: asOf, include_adjust_out_as_sales: q.include_adjust_out_as_sales
    },
    ...report!.report
  }
}
