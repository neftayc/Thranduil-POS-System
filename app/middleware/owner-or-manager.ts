// Owner or manager pages. Default permission purchases.register (owner and manager in §10.1); each page
// declares its own with `definePageMeta({ middleware: ['owner-or-manager'], permission: '<permission>' })`.
export default defineNuxtRouteMiddleware(async (to) => {
  const access = await checkAccess(pagePermission(to.meta, 'purchases.register'))
  if (access.status === 'login') return navigateTo('/login')
  if (access.status === 'unavailable') return abortNavigation(sessionUnavailableError())
  if (access.status === 'forbidden') return navigateTo('/')
})
