import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

type Period = { code: string | null; from?: string; to?: string; adjustmentsAsSales: boolean }
type Bucket = Record<string, string> & { granularity: 'weekly' | 'monthly' | 'yearly' | 'total' }

/** R4 (F7-T8): totals and weekly, monthly and yearly series from report_exec_series; labels belong to the page. */
export const executiveProfitability = async (tx: Tx, period: Period) => {
  const rows = (await tx.execute(sql`select * from public.report_exec_series(
    ${period.from ?? null}::date, ${period.to ?? null}::date, ${period.adjustmentsAsSales})`)) as Bucket[]
  const of = (g: Bucket['granularity']) => rows.filter((r) => r.granularity === g)
  return {
    generated_at: new Date().toISOString(), period_code: period.code, period_start: period.from ?? null,
    period_end: period.to ?? null, adjustments_counted_as_sales: period.adjustmentsAsSales,
    totals: of('total')[0], weekly: of('weekly'), monthly: of('monthly'), yearly: of('yearly')
  }
}
