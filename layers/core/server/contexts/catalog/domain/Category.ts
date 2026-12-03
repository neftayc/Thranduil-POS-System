import { invalidCategory } from './errors'

// Category code from its name (normalize_category_code): lower-case, spaces to «_», only letters, digits and «_»,
// no «_» at the ends. A name that leaves no code (only symbols) is rejected; the SQL stored an empty code.
export const categoryCode = (name: string): string => {
  const code = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_]+/gu, '')
    .replace(/^_+|_+$/g, '')
  if (!code) throw invalidCategory(name)
  return code
}

export const categoryName = (name: string | null | undefined): string | null => name?.trim() || null
