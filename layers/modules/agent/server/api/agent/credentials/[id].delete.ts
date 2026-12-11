import { z } from 'zod'

import { NotFoundError } from '../../../../../../core/server/shared/domain/errors'
import { defineApiHandler } from '../../../../../../core/server/shared/http/defineApiHandler'
import { revokeAgentCredential } from '../../../infrastructure/agentCredentials'

// Revokes a connector credential of the business (F8-T5): the connector using it gets 401 from then on.
export default defineApiHandler({ permission: 'settings.manage' }, async ({ event, uow }) => {
  const id = z.uuid().safeParse(event.context.params?.id)
  if (!id.success || !(await uow.run(tx => revokeAgentCredential(tx, id.data)))) throw new NotFoundError('Credencial no encontrada')
  return { revoked: true }
})
