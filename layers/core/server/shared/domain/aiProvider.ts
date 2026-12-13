// Integration port `ProveedorIA` (arquitectura §6.2). A pure type, so any context, module or vertical can depend on
// it; the OpenAI adapter lives in shared/infrastructure/openaiProvider.ts. The AI interprets; the caller verifies
// what comes back (shape, ranges, ids) before using it.

export type AiImage = { data: Uint8Array; mimeType: string }

export type AiJsonRequest = {
  instructions: string
  prompt: string
  image?: AiImage
  /** JSON Schema of the answer (strict structured output). */
  schema: { name: string; schema: Record<string, unknown> }
}

export interface AiProvider {
  /** Answer that follows `schema`, already parsed; still unverified. */
  json(request: AiJsonRequest): Promise<unknown>
  /** One vector per text, with the model of the product search index. */
  embed(texts: readonly string[]): Promise<number[][]>
}
