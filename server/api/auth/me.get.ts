import { defineEventHandler } from 'h3'

import { effectivePermissions } from '../../../layers/core/server/shared/domain/permissions'
import { DEFAULT_TENANT_ID } from '../../../layers/core/server/shared/domain/tenant'
import { getUserRole, requireSession } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const { user } = await requireSession(event)
  const role = await getUserRole(event)

  return {
    user,
    role,
    // Role permissions only; per-user grants (D57) have no table yet.
    permissions: [...effectivePermissions(role)],
    tenantId: DEFAULT_TENANT_ID
  }
})
