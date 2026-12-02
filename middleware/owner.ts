export default defineNuxtRouteMiddleware(async () => {
  const session = await checkSession()
  if (session.status === 'login') return navigateTo('/login')
  if (session.status === 'unavailable') return abortNavigation(sessionUnavailableError())
  if (session.role !== 'owner') return navigateTo('/')
})
