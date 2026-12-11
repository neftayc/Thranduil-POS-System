import coreModule from '../../layers/core/server/module'
import { moduleRegistry } from '../../layers/core/server/shared/modules/registry'
import agentModule from '../../layers/modules/agent/module'
import kitsModule from '../../layers/modules/kits/module'
import papeleriaModule from '../../layers/verticals/papeleria/module'

// The root app registers every shipped module (F8-T1/T2); the core only reads the manifests through the registry.
export default defineNitroPlugin(() => {
  for (const manifest of [coreModule, agentModule, kitsModule, papeleriaModule]) {
    if (!moduleRegistry.get(manifest.id)) moduleRegistry.register(manifest)
  }
})
