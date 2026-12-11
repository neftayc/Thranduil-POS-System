import { ValidationError } from '../../../shared/domain/errors'
import { businessTemplate } from '../domain/businessTemplates'
import type { NewTenant, TenantRepository } from './tenantPorts'

const SLUG = /^[a-z0-9][a-z0-9-]{2,39}$/

/** CrearNegocio (F8-T12): the business is ready for its business type when the transaction commits. */
export const createTenant = async (repo: TenantRepository, input: NewTenant): Promise<string> => {
  const name = input.name.trim()
  if (!name) throw new ValidationError('El nombre del negocio es obligatorio')
  if (!SLUG.test(input.slug)) throw new ValidationError('Identificador inválido: minúsculas, números y guiones (3 a 40)')
  const template = businessTemplate(input.businessType)
  if (!template) throw new ValidationError(`Giro desconocido: ${input.businessType}`)
  const tenantId = await repo.create({ ...input, name })
  await repo.applyTemplate(tenantId, input.ownerId, template)
  return tenantId
}
