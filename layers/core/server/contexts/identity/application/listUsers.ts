import type { AdminRepository } from './usersPorts'

export const listUsers = async (repo: AdminRepository, tenantId: string) => repo.listUsers(tenantId)

