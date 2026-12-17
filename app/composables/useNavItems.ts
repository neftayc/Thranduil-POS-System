// Menu from the manifests of the business's active modules (F8-T2), filtered by the user's permissions.
export const useNavItems = () => {
  const session = useSessionStore()
  const modules = useModulesStore()
  return computed(() =>
    modules.modules
      .filter((m) => m.active)
      .flatMap((m) => m.menu)
      .filter((item) => !item.permission || session.can(item.permission))
      .sort((a, b) => a.order - b.order),
  )
}
