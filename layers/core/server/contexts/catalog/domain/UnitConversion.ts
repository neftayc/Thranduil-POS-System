import { parseBig } from '../../../shared/domain/quantity'
import { duplicateUnit, invalidFactor, unitNotConfigured } from './errors'
import type { UnitCatalog } from './UnitCatalog'

// A presentation of a product: how many base units one `unit` holds. The factor keeps 6 decimals, like the column.
export type UnitConversion = { unit: string; factorToBase: string; active: boolean }

export type ConversionInput = { unit_name?: unknown; factor_to_base?: unknown; is_active?: unknown }

const FACTOR_SCALE = 6
const HALF_UP = 1 // big.js rounding mode, as the numeric column rounds

const factorOf = (value: unknown, unit: string): string => {
  let factor
  try {
    factor = parseBig(typeof value === 'number' ? value : String(value ?? '').trim()).round(FACTOR_SCALE, HALF_UP)
  } catch {
    throw invalidFactor(unit)
  }
  if (factor.lte(0)) throw invalidFactor(unit)
  return factor.toFixed(FACTOR_SCALE)
}

// Rules of replace_product_unit_conversions: blank names and the base unit are skipped, the unit must exist, the
// factor must be positive and a unit may appear once. Anything that is not a list means «no presentations».
export const buildConversions = (items: unknown, baseUnit: string, units: UnitCatalog): UnitConversion[] => {
  if (!Array.isArray(items)) return []
  const result: UnitConversion[] = []
  for (const item of items as ConversionInput[]) {
    const text = String(item?.unit_name ?? '').trim()
    if (!text) continue
    const unit = units.require(text)
    if (unit === baseUnit) continue
    if (result.some((c) => c.unit === unit)) throw duplicateUnit(unit)
    result.push({ unit, factorToBase: factorOf(item.factor_to_base, unit), active: item.is_active !== false })
  }
  return result
}

// Unit and factor of `text` for a product (resolve_product_uom_factor): the text resolves against the catalog; no
// unit or the base unit has factor 1, otherwise the factor of an active presentation.
export const factorFor = (
  text: string | null | undefined,
  baseUnit: string,
  conversions: readonly UnitConversion[],
  units: UnitCatalog
): { unit: string; factor: string } => {
  const unit = text?.trim() ? units.require(text) : baseUnit
  if (unit === baseUnit) return { unit, factor: '1' }
  const conversion = conversions.find((c) => c.active && c.unit === unit)
  if (!conversion) throw unitNotConfigured(unit)
  return { unit, factor: conversion.factorToBase }
}
