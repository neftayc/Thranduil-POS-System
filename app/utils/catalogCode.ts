// Code and row shape of the maintenance catalogs (units, payment methods, customer groups, categories) (F9-T13).
export type CatalogRow = { code: string; label: string; active: boolean; sort_order: number }

export const normalizeCode = (value: string) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

export const prettyCode = (value: string) => String(value || '').replace(/_/g, ' ')
