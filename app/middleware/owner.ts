// Owner-only pages. Default permission settings.manage (owner only in §10.1); each page narrows it with
// `definePageMeta({ middleware: ['owner'], permission: '<permission>' })`.
export default defineNuxtRouteMiddleware(async (to) => {
  const access = await checkAccess(pagePermission(to.meta, 'settings.manage'))
  if (access.status === 'login') return navigateTo('/login')
  if (access.status === 'unavailable') return abortNavigation(sessionUnavailableError())
  if (access.status === 'forbidden') return navigateTo('/')
})
