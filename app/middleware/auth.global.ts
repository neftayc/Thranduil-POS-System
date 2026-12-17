export default defineNuxtRouteMiddleware(async (to) => {
  // /vincular authenticates with its own form (seller identification for Claude).
  if (to.path === '/vincular' || to.path === '/cuenta/invitacion') return

  // Landing on /login drops whatever session the store held, so the next sign-in loads the new user.
  if (to.path === '/login') {
    useSessionStore().reset()
    return
  }

  const access = await checkAccess()
  if (access.status === 'login') return navigateTo('/login')
  if (access.status === 'password') {
    if (to.path !== '/cuenta/clave') return navigateTo('/cuenta/clave')
    return
  }
  if (access.status === 'select') {
    // Account pages work before a business is chosen: the selector and the new password after an email link.
    if (!['/seleccionar-negocio', '/cuenta/clave'].includes(to.path)) return navigateTo('/seleccionar-negocio')
    return
  }
  if (access.status === 'unavailable') return abortNavigation(sessionUnavailableError())
})
