import type { AdminRepository, CreateUserInput } from '../ports'

export const createUser = async (repo: AdminRepository, tenantId: string, input: CreateUserInput) =>
  repo.createUser(tenantId, input)

