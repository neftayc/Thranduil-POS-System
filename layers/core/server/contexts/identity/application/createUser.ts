import type { AdminRepository, CreateUserInput } from './usersPorts'

export const createUser = async (repo: AdminRepository, tenantId: string, input: CreateUserInput, redirectTo: string) =>
  repo.createUser(tenantId, input, redirectTo)
