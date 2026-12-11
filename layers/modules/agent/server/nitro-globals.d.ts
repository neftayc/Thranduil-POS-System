import type { H3Event } from 'h3'

// Nitro auto-imports these at build time; the strict layers typecheck (tsconfig.layers.json) does not load Nitro's
// generated globals, so the agent layer declares the two it uses.
declare global {
  const useRuntimeConfig: (event?: H3Event) => Record<string, unknown>
  const defineNitroPlugin: (plugin: () => void) => unknown
}

export {}
