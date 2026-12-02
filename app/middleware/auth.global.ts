export default defineNuxtRouteMiddleware(async (to) => {
  // /vincular authenticates with its own form (seller identification for Claude).
  if (to.path === '/vincular') return

  // Landing on /login drops whatever session the store held, so the next sign-in loads the new user.
  if (to.path === '/login') {
    useSessionStore().reset()
    return
  }

  const access = await checkAccess()
  if (access.status === 'login') return navigateTo('/login')
  if (access.status === 'select') {
    if (to.path !== '/seleccionar-negocio') return navigateTo('/seleccionar-negocio')
    return
  }
  if (access.status === 'unavailable') return abortNavigation(sessionUnavailableError())
})
