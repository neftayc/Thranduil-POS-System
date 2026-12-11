import { defineApiHandler } from '../../shared/http/defineApiHandler'
import { activeModuleIds } from '../../shared/infrastructure/tenantModules'
import { moduleRegistry } from '../../shared/modules/registry'

// Modules of the business with their state, menu entries and pages (F8-T1). Every member reads it to build the menu.
export default defineApiHandler({ permission: 'products.view' }, async ({ uow }) => {
  const active = await uow.run(tx => activeModuleIds(tx, moduleRegistry))
  return moduleRegistry.all().map(m => ({
    id: m.id,
    name: m.name,
    kind: m.kind,
    dependsOn: m.dependsOn ?? [],
    active: active.has(m.id),
    menu: m.menu ?? [],
    pages: m.routes?.pages ?? []
  }))
})
