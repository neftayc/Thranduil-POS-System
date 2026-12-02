export default defineNuxtRouteMiddleware(async (to) => {
  // /vincular authenticates with its own form (seller identification for Claude).
  if (to.path === '/login' || to.path === '/vincular') {
    return
  }

  const session = await checkSession()
  if (session.status === 'login') return navigateTo('/login')
  if (session.status === 'unavailable') return abortNavigation(sessionUnavailableError())
})
