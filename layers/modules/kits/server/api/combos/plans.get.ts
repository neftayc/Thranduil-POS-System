import { and, eq } from 'drizzle-orm'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { kitWorkspaces } from '../../../../../core/server/shared/infrastructure/db/schema'

// The user's combo drafts in this business.
export default defineApiHandler({ permission: 'kits.plan' }, async ({ user, tenantId, uow }) => {
  const [row] = await uow.run(tx => tx.select({ combos: kitWorkspaces.combos, updatedAt: kitWorkspaces.updatedAt })
    .from(kitWorkspaces).where(and(eq(kitWorkspaces.tenantId, tenantId), eq(kitWorkspaces.userId, user.id))))
  return { combos: Array.isArray(row?.combos) ? row.combos : null, updated_at: row?.updatedAt ?? null }
})
