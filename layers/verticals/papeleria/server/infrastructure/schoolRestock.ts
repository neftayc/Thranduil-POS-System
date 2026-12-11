import { sql } from 'drizzle-orm'

import type { Tx } from '../../../../core/server/shared/infrastructure/unitOfWork'

type Summary = { suggested_products: number; stockouts_now: number; total_buy_units: string; estimated_investment: string }

/** R6 (F7-T10): report_school_restock plus the scenario and the overview line the page shows. */
export const schoolRestock = async (tx: Tx, q: { min_required_units: number; limit: number }) => {
  const [row] = (await tx.execute(
    sql`select public.report_school_restock(${q.min_required_units}, ${q.limit}) as report`
  )) as { report: Summary & { recommendations: unknown[] } }[]
  const { recommendations, ...summary } = row!.report
  const overview = [
    `Alerta inmediata con mínimo global de ${q.min_required_units} unidades por producto.`,
    `${summary.suggested_products} productos están por debajo del umbral.`,
    `Sin stock: ${summary.stockouts_now}.`,
    `Compra sugerida: ${summary.total_buy_units} unidades con inversión estimada S/ ${summary.estimated_investment}.`
  ].join(' ')
  return {
    scenario: { generated_at: new Date().toISOString(), min_required_units: q.min_required_units },
    summary, overview, recommendations
  }
}
