import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

export type DocType = 'ticket' | 'return_note' | 'order'
export const DEFAULT_SERIES: Record<DocType, string> = { ticket: 'T001', return_note: 'D001', order: 'P001' }

// SV5/D42: the row lock of the UPDATE serialises concurrent sales, and the number is taken inside the same
// transaction as the document: a rollback gives the number back, so there are no gaps.
export const nextDocumentNumber = async (tx: Tx, docType: DocType, series = DEFAULT_SERIES[docType]) => {
  const [row] = await tx.execute<{ number: string }>(sql`
    update public.document_series set next_number = next_number + 1
    where tenant_id = public.current_tenant() and doc_type = ${docType} and series = ${series}
    returning (next_number - 1)::text as number`)
  if (!row) throw new Error(`document series ${docType}/${series} missing`)
  return { series, number: row.number }
}
