import { subscriberRegistry, type SubscriberRegistry } from '../infrastructure/outbox'
import type { ModuleManifest } from './defineModule'

// Registry of the modules the application ships (F8-T1). The root app registers the manifests at startup
// (server/plugins/modules.ts); the core only reads them through this contract.

const owns = (prefixes: readonly string[] | undefined, path: string) =>
  (prefixes ?? []).some(p => path === p || path.startsWith(`${p}/`))

export const createModuleRegistry = (subscribers: SubscriberRegistry) => {
  const modules = new Map<string, ModuleManifest>()
  return {
    register: (manifest: ModuleManifest) => {
      if (modules.has(manifest.id)) throw new Error(`Module ${manifest.id} already registered`)
      modules.set(manifest.id, manifest)
      const moduleId = manifest.kind === 'core' ? undefined : manifest.id
      for (const s of manifest.subscribes ?? []) subscribers.subscribe(s.type, `${manifest.id}.${s.id}`, s.handler, moduleId)
    },
    get: (id: string) => modules.get(id),
    all: () => [...modules.values()],
    /** Optional module (not `core`) that owns an API path. */
    forApiPath: (path: string) => [...modules.values()].find(m => m.kind !== 'core' && owns(m.routes?.api, path))
  }
}

export type ModuleRegistry = ReturnType<typeof createModuleRegistry>

export const moduleRegistry: ModuleRegistry = createModuleRegistry(subscriberRegistry)
