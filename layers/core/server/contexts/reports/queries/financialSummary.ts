import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

type Period = { code: string | null; from?: string; to?: string; adjustmentsAsSales: boolean }

/** R2 (F7-T6): report_financial_summary with the contract the page reads; amounts as numeric text. */
export const financialSummary = async (tx: Tx, period: Period) => {
  const [row] = (await tx.execute(sql`select * from public.report_financial_summary(
    ${period.from ?? null}::date, ${period.to ?? null}::date, ${period.adjustmentsAsSales})`)) as Record<string, string>[]
  return {
    generated_at: new Date().toISOString(), period_code: period.code, period_start: period.from ?? null,
    period_end: period.to ?? null, adjustments_counted_as_sales: period.adjustmentsAsSales, ...row
  }
}
