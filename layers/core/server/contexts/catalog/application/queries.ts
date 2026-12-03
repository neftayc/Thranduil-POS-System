import { ValidationError } from '../../../shared/domain/errors'
import type { CatalogPorts } from './ports'

type Repo = Pick<CatalogPorts, 'repo'>

// Presentations of a product; an unknown product has none (GET /api/products/:id/conversions).
export const getConversions = ({ repo }: Repo, productId: string) => repo.conversions(productId)

export const getKitComponents = ({ repo }: Repo, kitId: string) => repo.kitComponents(kitId)

const blankToNull = (value: string | null | undefined) => value?.trim() || null

// BuscarSimilares (verify-brand): products with the same name (ignoring case) and exactly the same brand, empty
// brand included, other than `excludeId`; active ones first, then by name.
export const findSimilarProducts = async (
  { repo }: Repo,
  input: { name?: string | null; brand?: string | null; excludeId?: string | null }
) => {
  const name = input.name?.trim()
  if (!name) throw new ValidationError('Nombre de producto obligatorio.')
  const brand = blankToNull(input.brand)
  const excludeId = blankToNull(input.excludeId)
  const matches = (await repo.findByName(name))
    .filter((p) => blankToNull(p.brand) === brand && p.id !== excludeId)
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }))
  return { exists: matches.length > 0, requested: { name, brand }, match: matches[0] ?? null, matchesCount: matches.length }
}
