import { describeAgentModes, resolveAgentModes, resolveSelectorMode } from '../application/runtimeModes'

// Logs at startup whether the sales agent registers sales or only validates (dry-run).
export default defineNitroPlugin(() => {
  const config = useRuntimeConfig()
  console.warn(`${describeAgentModes(resolveAgentModes(config))}; selector: ${resolveSelectorMode(config)}`)
})
