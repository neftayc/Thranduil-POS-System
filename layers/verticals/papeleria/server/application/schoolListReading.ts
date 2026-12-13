import type { ProductHit, ProductSearch } from '../../../../core/server/contexts/catalog'
import type { AiImage, AiProvider } from '../../../../core/server/shared/domain/aiProvider'
import { ValidationError } from '../../../../core/server/shared/domain/errors'
import { Quantity } from '../../../../core/server/shared/domain/quantity'

// F8-T11: reading a school list from a photo and matching it to the catalog. The AI interprets (what each line asks
// for, which candidate is that product); the code verifies (shape, quantities, that a pick is one of the candidates
// the search returned for that line) and reads price and stock live.

export type ListItem = { qty: number; item: string; raw: string; marcado?: string }

export type ProductOption = { product_id: string; sku: string | null; name: string; unit: string; sale_price: number; stock_on_hand: number }
export type MatchedLine = {
  requested_item: string
  requested_qty: number
  raw: string
  best_match: ProductOption | null
  alternatives: ProductOption[]
  stock_status: 'ok' | 'low' | 'no_match'
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_ITEMS = 100
const CANDIDATES = 8

const READ_INSTRUCTIONS = `Lees la foto de una lista de útiles escolares de Perú para una papelería que la va a vender.
Devuelve cada útil que la lista pide, de todas sus columnas y secciones, en el orden en que aparece:
- qty: cuántos de ese producto hay que entregar para cumplir el renglón (entero; 1 si no lo dice).
- item: el producto escrito completo, sin la cantidad, como lo buscaría el vendedor en su catálogo; conserva tamaño, medida, rayado, color, número de hojas o piezas y marca.
- raw: el texto del renglón tal como se lee.
- marcado: si el renglón tiene una marca hecha a mano (check, aspa, «falta», subrayado), lo que indica: falta, comprar o ya_tiene; si no, null.
No incluyas títulos, colegio, grado ni indicaciones que no piden un producto. Si la imagen no es una lista de útiles, items va vacío.`

const MATCH_INSTRUCTIONS = `Eres el vendedor de una papelería de Perú. Para cada útil pedido por una lista escolar tienes candidatos de tu catálogo.
- best: la clave del candidato que ES ese útil (mismo tipo de producto y, si la lista los indica, tamaño, medida, rayado, color, hojas o piezas; la marca solo cuenta si la lista la pide). Si ninguno es ese útil, null: es mejor no ofrecer nada que ofrecer otro producto.
- alternative: otro candidato que también cumple el pedido (otra marca o presentación), o null.`

const nullable = (type: string) => ({ type: [type, 'null'] })
const READ_SCHEMA = {
  name: 'school_list',
  schema: {
    type: 'object', additionalProperties: false, required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['qty', 'item', 'raw', 'marcado'],
          properties: { qty: { type: 'integer' }, item: { type: 'string' }, raw: { type: 'string' }, marcado: nullable('string') }
        }
      }
    }
  }
}
const MATCH_SCHEMA = {
  name: 'school_list_match',
  schema: {
    type: 'object', additionalProperties: false, required: ['picks'],
    properties: {
      picks: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['line', 'best', 'alternative'],
          properties: { line: { type: 'integer' }, best: nullable('string'), alternative: nullable('string') }
        }
      }
    }
  }
}

// Each line is capped like the agent's matchQuery, to bound the embeddings cost.
const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 300) : '')
const count = (value: unknown) => (Number.isInteger(value) && (value as number) >= 1 ? (value as number) : 1)

/** Lines the AI or the client sent, verified: a product text, a whole quantity ≥ 1, at most MAX_ITEMS. */
export const toListItems = (value: unknown): ListItem[] => {
  const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : []
  return rows.filter((row) => row && text(row.item)).slice(0, MAX_ITEMS).map((row) => ({
    qty: count(row.qty),
    item: text(row.item),
    raw: text(row.raw) || text(row.item),
    ...(text(row.marcado) ? { marcado: text(row.marcado) } : {})
  }))
}

export const readListPhoto = async (ai: AiProvider, image: AiImage): Promise<{ items: ListItem[] }> => {
  if (!IMAGE_TYPES.includes(image.mimeType)) throw new ValidationError(`Tipo de archivo no permitido: ${image.mimeType}`)
  if (image.data.byteLength > MAX_IMAGE_BYTES) throw new ValidationError('La imagen no puede superar 5 MB.')
  const answer = await ai.json({ instructions: READ_INSTRUCTIONS, prompt: 'Extrae los útiles de esta lista.', image, schema: READ_SCHEMA })
  return { items: toListItems((answer as { items?: unknown } | null)?.items) }
}

const option = (hit: ProductHit): ProductOption => ({
  product_id: hit.id, sku: hit.sku, name: hit.name, unit: hit.unit,
  // The page shows and multiplies these: plain numbers at the edge, as the legacy contract had.
  sale_price: Number(hit.salePrice.toNumericString()), stock_on_hand: Number(hit.stockOnHand.toNumericString())
})

export const matchListItems = async (ai: AiProvider, search: ProductSearch, input: unknown): Promise<{ matched: MatchedLine[] }> => {
  const items = toListItems(input)
  if (!items.length) throw new ValidationError('Se requiere un array de items')
  const candidates = await search.search(items.map((i) => i.item), CANDIDATES)

  const keyed = new Map<string, ProductHit>()
  const prompt = items.map((it, i) => [
    `${i}: «${it.item}» × ${it.qty}`,
    ...(candidates[i] ?? []).map((hit, j) => {
      keyed.set(`c${i}_${j}`, hit)
      return `  c${i}_${j}: ${hit.name}${hit.brand ? ` (${hit.brand})` : ''} · ${hit.unit}`
    })
  ].join('\n')).join('\n')
  const answer = keyed.size ? await ai.json({ instructions: MATCH_INSTRUCTIONS, prompt, schema: MATCH_SCHEMA }) : null
  const picks = (answer as { picks?: { line?: unknown; best?: unknown; alternative?: unknown }[] } | null)?.picks ?? []

  // A pick only counts if it is a candidate of that same line.
  const own = (line: number, key: unknown) => (typeof key === 'string' && key.startsWith(`c${line}_`) ? keyed.get(key) ?? null : null)
  return {
    matched: items.map((it, i) => {
      const pick = picks.find((p) => p.line === i)
      const best = own(i, pick?.best)
      const alternative = best ? own(i, pick?.alternative) : null
      return {
        requested_item: it.item,
        requested_qty: it.qty,
        raw: it.raw,
        best_match: best && option(best),
        alternatives: alternative && alternative.id !== best?.id ? [option(alternative)] : [],
        stock_status: !best ? 'no_match' : best.stockOnHand.greaterThanOrEqual(Quantity.of(it.qty)) ? 'ok' : 'low'
      }
    })
  }
}
