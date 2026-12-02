// Pure domain type: no Nuxt, h3 or Supabase imports (D38).
import Big from 'big.js'

export type QuantityInput = string | number | Quantity

export const QUANTITY_SCALE = 3

export interface QuantityOptions {
  /** Negative quantities (returns, stock adjustments) must be requested explicitly. */
  allowNegative?: boolean
}

/**
 * Immutable decimal quantity with up to 3 decimals (meters, kilos).
 * Strings are parsed without going through a JS float.
 */
export class Quantity {
  private constructor(private readonly value: Big) {}

  static of(input: QuantityInput, options: QuantityOptions = {}): Quantity {
    if (input instanceof Quantity) {
      if (input.isNegative() && !options.allowNegative) throw new RangeError('Quantity cannot be negative')
      return input
    }
    const big = parseBig(input)
    if (big.lt(0) && !options.allowNegative) throw new RangeError('Quantity cannot be negative')
    if (big.round(QUANTITY_SCALE, Big.roundHalfUp).cmp(big) !== 0) {
      throw new RangeError(`Quantity allows at most ${QUANTITY_SCALE} decimals: ${String(input)}`)
    }
    return new Quantity(big)
  }

  static zero(): Quantity {
    return new Quantity(new Big(0))
  }

  plus(other: Quantity): Quantity {
    return new Quantity(this.value.plus(other.value))
  }

  minus(other: Quantity, options: QuantityOptions = {}): Quantity {
    const result = this.value.minus(other.value)
    if (result.lt(0) && !options.allowNegative) throw new RangeError('Quantity cannot be negative')
    return new Quantity(result)
  }

  /** Unit conversion: multiplies by a factor (e.g. 1 box = 12 units), rounded half-up to 3 decimals. */
  convert(factor: string | number): Quantity {
    const result = this.value.times(parseBig(factor)).round(QUANTITY_SCALE, Big.roundHalfUp)
    return new Quantity(result)
  }

  equals(other: Quantity): boolean {
    return this.value.eq(other.value)
  }
  lessThan(other: Quantity): boolean {
    return this.value.lt(other.value)
  }
  lessThanOrEqual(other: Quantity): boolean {
    return this.value.lte(other.value)
  }
  greaterThan(other: Quantity): boolean {
    return this.value.gt(other.value)
  }
  greaterThanOrEqual(other: Quantity): boolean {
    return this.value.gte(other.value)
  }
  isZero(): boolean {
    return this.value.eq(0)
  }
  isNegative(): boolean {
    return this.value.lt(0)
  }

  /** Exact decimal as a Big copy, for Money arithmetic. */
  toBig(): Big {
    return new Big(this.value)
  }

  /** Fixed 3-decimal string for `numeric` columns. */
  toNumericString(): string {
    return this.value.toFixed(QUANTITY_SCALE)
  }
  toString(): string {
    return this.toNumericString()
  }
  toJSON(): string {
    return this.toNumericString()
  }
}

/** Parses string or number into Big; strings never touch a float. */
export function parseBig(input: string | number): Big {
  if (typeof input === 'number' && !Number.isFinite(input)) throw new TypeError(`Invalid decimal: ${input}`)
  try {
    return new Big(typeof input === 'string' ? input.trim() : input)
  } catch {
    throw new TypeError(`Invalid decimal: ${String(input)}`)
  }
}
