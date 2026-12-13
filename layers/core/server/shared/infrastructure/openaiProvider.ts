import { createError } from 'h3'
import OpenAI from 'openai'

import type { AiProvider } from '../domain/aiProvider'

type AiConfig = { apiKey: string; model: string; embeddingModel: string }

/** OpenAI adapter of the AiProvider port; the models come from the runtime config (aiModel, posAgentEmbeddingModel). */
export const makeOpenAiProvider = ({ apiKey, model, embeddingModel }: AiConfig): AiProvider => {
  const client = new OpenAI({ apiKey, timeout: 60_000, maxRetries: 1 })
  return {
    async json({ instructions, prompt, image, schema }) {
      const response = await client.chat.completions.create({
        model,
        response_format: { type: 'json_schema', json_schema: { name: schema.name, schema: schema.schema, strict: true } },
        messages: [
          { role: 'system', content: instructions },
          {
            role: 'user',
            content: [
              ...(image
                ? [{ type: 'image_url' as const, image_url: { url: `data:${image.mimeType};base64,${Buffer.from(image.data).toString('base64')}`, detail: 'high' as const } }]
                : []),
              { type: 'text' as const, text: prompt }
            ]
          }
        ]
      })
      return JSON.parse(response.choices[0]?.message?.content || 'null')
    },
    async embed(texts) {
      if (!texts.length) return []
      const response = await client.embeddings.create({ model: embeddingModel, input: [...texts] })
      return response.data.sort((a, b) => a.index - b.index).map((item) => item.embedding)
    }
  }
}

/** The business's AI provider, built from the runtime config. Without OPENAI_API_KEY the feature answers 503. */
export const getAiProvider = (): AiProvider => {
  const config = useRuntimeConfig()
  const apiKey = String(config.openaiApiKey || '').trim()
  if (!apiKey) throw createError({ statusCode: 503, statusMessage: 'Falta OPENAI_API_KEY: la lectura con IA no está disponible' })
  return makeOpenAiProvider({ apiKey, model: String(config.aiModel), embeddingModel: String(config.posAgentEmbeddingModel) })
}
