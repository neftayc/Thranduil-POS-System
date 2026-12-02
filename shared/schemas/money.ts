import { z } from 'zod'
import { Money } from '../../layers/core/server/shared/domain/money'
import { Quantity } from '../../layers/core/server/shared/domain/quantity'

const decimalInput = z.union([z.string(), z.number()])

/** Accepts a string or number and converts it to `Money` (strings are not parsed as floats). */
export const moneySchema = decimalInput.transform((value, ctx) => {
  try {
    return Money.of(value)
  } catch {
    ctx.issues.push({ code: 'custom', message: 'Importe inválido', input: value })
    return z.NEVER
  }
})

/** Accepts a string or number and converts it to a non-negative `Quantity` (max 3 decimals). */
export const quantitySchema = decimalInput.transform((value, ctx) => {
  try {
    return Quantity.of(value)
  } catch (error) {
    ctx.issues.push({
      code: 'custom',
      message: error instanceof RangeError ? 'Cantidad inválida: máximo 3 decimales y no negativa' : 'Cantidad inválida',
      input: value,
    })
    return z.NEVER
  }
})
