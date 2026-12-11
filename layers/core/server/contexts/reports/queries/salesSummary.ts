import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

/** R8 (F7-T5): the POS «Reportes» tab over every sale of the range (today by default), from report_sales_summary. */
export const salesSummary = async (tx: Tx, range: { from?: string; to?: string }) => {
  const [row] = (await tx.execute(
    sql`select public.report_sales_summary(${range.from ?? null}::date, ${range.to ?? null}::date) as summary`
  )) as { summary: unknown }[]
  return row!.summary
}
