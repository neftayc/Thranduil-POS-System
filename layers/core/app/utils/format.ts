// Common display formatting (F1-T17). Until Phase 2 (tenant_settings) the locale, currency and time zone are
// constants; every helper accepts options so callers can override them later without a new copy of the function.
// Presentation only: never use these to compute values or to build payloads sent to the server.

export const DEFAULT_LOCALE = 'es-PE'
export const DEFAULT_CURRENCY = 'PEN'
export const DEFAULT_TIME_ZONE = 'America/Lima'

export type FormatMoneyOptions = {
  locale?: string
  currency?: string
  /** Show the currency symbol (default true). `false` prints only the grouped number, e.g. `1,234.50`. */
  symbol?: boolean
  /** Fraction digits (default 2). */
  decimals?: number
}

export type FormatNumberOptions = {
  locale?: string
  minDecimals?: number
  maxDecimals?: number
}

export type FormatDateOptions = {
  locale?: string
  timeZone?: string
  /** Intl `dateStyle` / `timeStyle` for formatDateTime, `dateStyle` for formatDate. */
  dateStyle?: 'full' | 'long' | 'medium' | 'short'
  timeStyle?: 'full' | 'long' | 'medium' | 'short'
}

/** Coerces any value to a finite number; null, NaN, Infinity and unparsable strings give `fallback`. */
export const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const formatterCache = new Map<string, Intl.NumberFormat>()
const getNumberFormat = (key: string, locale: string, options: Intl.NumberFormatOptions) => {
  let formatter = formatterCache.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options)
    formatterCache.set(key, formatter)
  }
  return formatter
}

/** `S/ 1,234.50` (no-break space after the symbol). Negative amounts keep the sign before the symbol (`-S/ 5.00`). Non-numeric input prints as 0. */
export const formatMoney = (value: unknown, options: FormatMoneyOptions = {}): string => {
  const locale = options.locale ?? DEFAULT_LOCALE
  const currency = options.currency ?? DEFAULT_CURRENCY
  const decimals = options.decimals ?? 2
  const symbol = options.symbol ?? true
  const formatter = getNumberFormat(`m|${locale}|${currency}|${decimals}|${symbol}`, locale, {
    ...(symbol ? { style: 'currency', currency } : {}),
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })
  // Keep a no-break space between symbol and amount (as Intl does) so `S/ 254.00` never wraps in narrow cards.
  return formatter.format(toNumber(value)).replace(/\s/g, '\u00A0')
}

/** Plain number with grouping: up to 2 decimals by default (`1,234.5`). */
export const formatNumber = (value: unknown, options: FormatNumberOptions = {}): string => {
  const locale = options.locale ?? DEFAULT_LOCALE
  const minimumFractionDigits = options.minDecimals ?? 0
  const maximumFractionDigits = Math.max(minimumFractionDigits, options.maxDecimals ?? 2)
  return getNumberFormat(`n|${locale}|${minimumFractionDigits}|${maximumFractionDigits}`, locale, {
    minimumFractionDigits,
    maximumFractionDigits
  }).format(toNumber(value))
}

const toDate = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value as string | number)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Date only (`dateStyle` short by default). Invalid or empty input gives `'—'`. */
export const formatDate = (value: unknown, options: FormatDateOptions = {}): string => {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleDateString(options.locale ?? DEFAULT_LOCALE, {
    timeZone: options.timeZone ?? DEFAULT_TIME_ZONE,
    dateStyle: options.dateStyle ?? 'short'
  })
}

/** Date and time (`short` both by default). Invalid or empty input gives `'—'`. */
export const formatDateTime = (value: unknown, options: FormatDateOptions = {}): string => {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleString(options.locale ?? DEFAULT_LOCALE, {
    timeZone: options.timeZone ?? DEFAULT_TIME_ZONE,
    dateStyle: options.dateStyle ?? 'short',
    timeStyle: options.timeStyle ?? 'short'
  })
}
