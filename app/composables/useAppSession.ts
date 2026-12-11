// App-wide session wiring, run once from app.vue: session load, active modules and theme.

// Public pages that must not load the session: login and seller identification for Claude.
const PUBLIC_PAGES = new Set(['/login', '/vincular'])
const SESSION_CHANNEL = 'papeleria-session'

export const useAppSession = () => {
  const route = useRoute()
  const session = useSessionStore()
  const modules = useModulesStore()
  const { initTheme } = useTheme()

  // Menu from the manifests of the business's active modules (F8-T2).
  watch(
    () => session.tenantId,
    (id) => {
      // Also covers the first page load, where module.global only runs on the server and skips the check.
      if (import.meta.client && id)
        modules
          .load(id)
          .then(() => {
            if (!modules.isPageEnabled(route.path)) navigateTo('/')
          })
          .catch(() => {})
    },
    { immediate: true },
  )

  watch(
    () => route.path,
    (path) => {
      if (PUBLIC_PAGES.has(path)) return
      // Normally already loaded by the global middleware; shares its request otherwise.
      void session.load()
    },
    { immediate: true },
  )

  // Another tab of this browser shares the cookies: when it signs in, switches business or signs out, this tab
  // asks again, and a tab coming back to the foreground does too. A different user or business discards every
  // screen and pending response of the old one with a full reload (F9-T1).
  const revalidate = async () => {
    if (PUBLIC_PAGES.has(route.path) || !session.isLoaded) return
    const result = await session.revalidate()
    if (result.status === 'changed') reloadNuxtApp({ path: '/' })
    else if (result.status === 'login') {
      session.reset()
      modules.reset()
      navigateTo('/login')
    }
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') void revalidate()
  }
  let channel: BroadcastChannel | null = null

  onMounted(() => {
    initTheme()
    channel = new BroadcastChannel(SESSION_CHANNEL)
    channel.onmessage = () => void revalidate()
    document.addEventListener('visibilitychange', onVisible)
  })
  onBeforeUnmount(() => {
    channel?.close()
    document.removeEventListener('visibilitychange', onVisible)
  })
}

/** Tells the other tabs that the session changed here (sign-in, business switch, sign-out). */
export const announceSessionChange = () => {
  const channel = new BroadcastChannel(SESSION_CHANNEL)
  channel.postMessage('changed')
  channel.close()
}
