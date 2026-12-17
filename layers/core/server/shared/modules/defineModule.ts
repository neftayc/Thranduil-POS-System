import type { Permission } from '../domain/permissions'
import type { SubscriberHandler } from '../infrastructure/outbox'

// Module manifest (architecture §8.4, F8-T1). A module declares what it adds; the core reads the manifests and never
// imports a module. Extension points and product attributes are added here when the first module needs them.

export type ModuleKind = 'core' | 'module' | 'vertical'
export type ModuleMenuGroup = 'reports' | 'maintenance' | 'stationery'

export type ModuleMenuItem = {
  to: string
  label: string
  hint: string
  group?: ModuleMenuGroup
  order: number
  /** Only users with this permission see the entry. */
  permission?: Permission
}

export type ModuleManifest = {
  id: string
  name: string
  /** `core` is always on; `module` and `vertical` are switched per business in `tenant_modules`. */
  kind: ModuleKind
  dependsOn?: readonly string[]
  menu?: readonly ModuleMenuItem[]
  /** Path prefixes owned by the module: 404 (API) or redirect (pages) while it is off for the business. */
  routes?: { api?: readonly string[]; pages?: readonly string[] }
  subscribes?: readonly { type: string; id: string; handler: SubscriberHandler }[]
}

export const defineModule = (manifest: ModuleManifest): ModuleManifest => manifest
