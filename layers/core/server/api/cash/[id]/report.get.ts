import { saleIdSchema } from '../../../../../../shared/schemas/sales'
import { cashSessionReport } from '../../../contexts/reports'
import { ValidationError } from '../../../shared/domain/errors'
import { defineApiHandler } from '../../../shared/http/defineApiHandler'

// Z report of a cash session (F7-T11): own sessions with cash.operate, any with cash.view_all.
export default defineApiHandler({ permission: 'cash.operate' }, async ({ event, user, permissions, uow }) => {
  const id = saleIdSchema.safeParse(event.context.params?.id)
  if (!id.success) throw new ValidationError()
  return uow.run((tx) => cashSessionReport(tx, id.data, { userId: user.id, canViewAll: permissions.has('cash.view_all') }))
})
