import { z } from 'zod'

import { defineApiHandler } from '../../../../../../core/server/shared/http/defineApiHandler'
import { createAgentCredential } from '../../../infrastructure/agentCredentials'

// New connector credential for the business (F8-T5, D54). The token is returned only in this response.
export default defineApiHandler(
  { permission: 'settings.manage', body: z.object({ label: z.string().trim().min(1).max(80) }) },
  ({ body, uow }) => uow.run(tx => createAgentCredential(tx, body.label))
)
