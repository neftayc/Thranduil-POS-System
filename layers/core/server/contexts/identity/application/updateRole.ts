import type { AdminRepository, UpdateRoleInput } from './usersPorts'

export const updateUserRole = async (repo: AdminRepository, tenantId: string, input: UpdateRoleInput) =>
  repo.updateRole(tenantId, input)

