import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

type Query = {
  code: string | null; from?: string; to?: string; adjustmentsAsSales: boolean
  search?: string; status?: string; active?: boolean; movement?: boolean; category?: string
  sort: string; limit: number; offset: number
}

/** R3 (F7-T7): one page of report_product_profitability plus the totals of every filtered product. */
export const productProfitability = async (tx: Tx, q: Query) => {
  const [row] = (await tx.execute(sql`select public.report_product_profitability(
    ${q.from ?? null}::date, ${q.to ?? null}::date, ${q.adjustmentsAsSales}, ${q.search ?? null}, ${q.status ?? null},
    ${q.active ?? null}::boolean, ${q.movement ?? null}::boolean, ${q.category ?? null}, ${q.sort}, ${q.limit}, ${q.offset}) as report`)) as { report: object }[]
  return {
    generated_at: new Date().toISOString(), period_code: q.code, period_start: q.from ?? null, period_end: q.to ?? null,
    adjustments_counted_as_sales: q.adjustmentsAsSales, ...row!.report
  }
}
