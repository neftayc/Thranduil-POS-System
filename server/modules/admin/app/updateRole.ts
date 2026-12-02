import type { AdminRepository, UpdateRoleInput } from '../ports'

export const updateUserRole = async (repo: AdminRepository, tenantId: string, input: UpdateRoleInput) =>
  repo.updateRole(tenantId, input)

