// Owner or manager: ventas por confirmar, Compra Escolar.
export default defineNuxtRouteMiddleware(async () => {
  const session = await checkSession()
  if (session.status === 'login') return navigateTo('/login')
  if (session.status === 'unavailable') return abortNavigation(sessionUnavailableError())
  if (session.role !== 'owner' && session.role !== 'manager') return navigateTo('/')
})
