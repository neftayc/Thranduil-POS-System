import type { Permission } from '../../layers/core/server/shared/domain/permissions'

export type NavGroup = 'operacion' | 'gestion'
export type NavItem = {
  to: string
  label: string
  hint: string
  group: NavGroup
  // Permission the item requires (§10.1); omitted = visible to every signed-in user.
  permission?: Permission
}

// Menu from the manifests of the business's active modules (F8-T2), filtered by the user's permissions.
export const useNavItems = () => {
  const session = useSessionStore()
  const modules = useModulesStore()
  return computed<NavItem[]>(() =>
    modules.modules
      .filter((m) => m.active)
      .flatMap((m) => m.menu)
      .filter((item) => !item.permission || session.can(item.permission))
      .sort((a, b) => a.order - b.order)
      .map((item) => ({
        to: item.to,
        label: item.label,
        hint: item.hint,
        group: item.group === 'operation' ? 'operacion' : 'gestion',
        permission: item.permission,
      })),
  )
}
