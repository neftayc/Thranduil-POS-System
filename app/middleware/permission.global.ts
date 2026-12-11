// Pages that need a permission declare it with `definePageMeta({ permission: '<permission>' })` (F9-T1, §10.1).
// It only hides the page: every route the page calls checks the same permission on the server.
import type { Permission } from '../../layers/core/server/shared/domain/permissions'

export default defineNuxtRouteMiddleware(async (to) => {
  const permission = to.meta.permission
  if (typeof permission !== 'string') return
  const access = await checkAccess(permission as Permission)
  if (access.status === 'login') return navigateTo('/login')
  if (access.status === 'unavailable') return abortNavigation(sessionUnavailableError())
  if (access.status === 'forbidden') return navigateTo('/')
})
