// App-wide session wiring, run once from app.vue: session load, active modules and theme.

// Public pages that must not load the session: login and seller identification for Claude.
const PUBLIC_PAGES = new Set(['/login', '/vincular'])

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

  onMounted(() => {
    initTheme()
  })
}
