// SKU as the app stores it: trimmed and upper-cased. Empty means «generate one».
export const normalizeSku = (value: string | null | undefined): string | null => (value ?? '').trim().toUpperCase() || null

// SKU-<BASE>-<suffix>: BASE is the name upper-cased, without accents or symbols, 8 characters at most (ITEM if
// nothing is left). The caller supplies the random suffix and retries on a collision.
export const generateSku = (name: string, suffix: string): string => {
  const base =
    name
      .toUpperCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 8) || 'ITEM'
  return `SKU-${base}-${suffix.toUpperCase()}`
}
