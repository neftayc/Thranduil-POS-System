import { kitPlansSchema } from '../../../../../../shared/schemas/modules'
import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { kitWorkspaces } from '../../../../../core/server/shared/infrastructure/db/schema'

// Saves the user's combo drafts in this business (one row per user).
export default defineApiHandler({ permission: 'kits.plan', body: kitPlansSchema }, async ({ user, tenantId, body, uow }) => {
  const updatedAt = new Date().toISOString()
  await uow.run(tx => tx.insert(kitWorkspaces).values({ tenantId, userId: user.id, combos: body.combos, updatedAt })
    .onConflictDoUpdate({ target: [kitWorkspaces.tenantId, kitWorkspaces.userId], set: { combos: body.combos, updatedAt } }))
  return { ok: true, updated_at: updatedAt }
})
