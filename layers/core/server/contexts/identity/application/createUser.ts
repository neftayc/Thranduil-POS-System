import type { AdminRepository, CreateUserInput } from './usersPorts'

export const createUser = async (repo: AdminRepository, tenantId: string, input: CreateUserInput, origin: string) =>
  repo.createUser(tenantId, input, origin)
