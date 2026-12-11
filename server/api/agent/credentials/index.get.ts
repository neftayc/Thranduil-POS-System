import { defineApiHandler } from '../../../../layers/core/server/shared/http/defineApiHandler'
import { listAgentCredentials } from '../../../modules/agent/infra/agentCredentials'

// Connector credentials of the business (F8-T5): labels and dates only, never the token.
export default defineApiHandler({ permission: 'settings.manage' }, ({ uow }) => uow.run(tx => listAgentCredentials(tx)))
