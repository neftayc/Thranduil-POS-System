import type { AdminRepository } from '../ports'

export const listUsers = async (repo: AdminRepository, tenantId: string) => repo.listUsers(tenantId)

