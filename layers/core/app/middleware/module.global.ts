import { useModulesStore } from '../stores/modules'
import { useSessionStore } from '../stores/session'

declare const defineNuxtRouteMiddleware: (fn: (to: { path: string }) => unknown) => unknown
declare const navigateTo: (path: string) => unknown

// Pages of a module that is off for the business redirect to the start page (F8-T1). Runs after auth.global,
// so the session is loaded; without a business it does nothing.
export default defineNuxtRouteMiddleware(async (to) => {
  // The server render has no session cookie to forward: the check runs in the browser.
  if (typeof window === 'undefined') return
  const { tenantId } = useSessionStore()
  if (!tenantId) return
  const modules = useModulesStore()
  try {
    await modules.load(tenantId)
  } catch {
    return
  }
  if (!modules.isPageEnabled(to.path)) return navigateTo('/')
})
