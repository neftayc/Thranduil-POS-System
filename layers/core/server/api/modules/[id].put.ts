import { moduleIdSchema, setModuleSchema } from '../../../../../shared/schemas/modules'
import { NotFoundError } from '../../shared/domain/errors'
import { defineApiHandler } from '../../shared/http/defineApiHandler'
import { setModuleEnabled } from '../../shared/infrastructure/tenantModules'
import { moduleRegistry } from '../../shared/modules/registry'

// Turns a module on or off for the business (F8-T1). Dependencies are checked; data is never deleted.
export default defineApiHandler({ permission: 'settings.manage', body: setModuleSchema }, async ({ event, body, uow }) => {
  const id = moduleIdSchema.safeParse(event.context.params?.id)
  if (!id.success) throw new NotFoundError('Módulo no encontrado')
  await uow.run(tx => setModuleEnabled(tx, moduleRegistry, id.data, body.enabled))
  return { id: id.data, enabled: body.enabled }
})
