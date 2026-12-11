import { sql } from 'drizzle-orm'

import { NotFoundError } from '../../../shared/domain/errors'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'

/**
 * R10 (F7-T11): Z report of a cash session. Anyone who operates a till reads their own sessions; other people's need
 * cash.view_all, and are answered as not found otherwise so their existence does not leak.
 */
export const cashSessionReport = async (tx: Tx, sessionId: string, viewer: { userId: string; canViewAll: boolean }) => {
  const [row] = (await tx.execute(sql`select public.report_cash_session(${sessionId}::uuid) as report`)) as
    { report: { user_id: string } | null }[]
  const report = row?.report
  if (!report || (report.user_id !== viewer.userId && !viewer.canViewAll)) throw new NotFoundError('Sesión de caja no encontrada')
  return report
}
