// Pure domain type: no Nuxt, h3 or Supabase imports (D38).
import Big from 'big.js'
import { parseBig, Quantity } from './quantity'

export type Currency = 'PEN'
export const DEFAULT_CURRENCY: Currency = 'PEN'
export const MONEY_SCALE = 2

export type MoneyInput = string | number | Money

export interface LineTax {
  /** Amount without tax. */
  net: Money
  tax: Money
  /** Amount with tax. */
  gross: Money
}

/**
 * Immutable money amount over big.js. Intermediate values keep full precision;
 * call `round()` to apply per-line half-up rounding to 2 decimals (D38, D56).
 */
export class Money {
  private constructor(
    private readonly value: Big,
    readonly currency: Currency,
  ) {}

  /** Accepts string or number. Strings are parsed exactly, without a float. */
  static of(input: MoneyInput, currency: Currency = DEFAULT_CURRENCY): Money {
    if (input instanceof Money) return input.currency === currency ? input : mismatch(input.currency, currency)
    return new Money(parseBig(input), currency)
  }

  /** Reads a value coming from a `numeric` column (string preferred, number tolerated). */
  static fromNumeric(input: string | number, currency: Currency = DEFAULT_CURRENCY): Money {
    return Money.of(input, currency)
  }

  static zero(currency: Currency = DEFAULT_CURRENCY): Money {
    return new Money(new Big(0), currency)
  }

  /** D56: sums the amounts already rounded per line. */
  static sumRounded(lines: readonly Money[], currency: Currency = DEFAULT_CURRENCY): Money {
    return lines.reduce((acc, line) => acc.plus(line.round()), Money.zero(currency))
  }

  /** Historical method: sums exact amounts and rounds only the total. Kept to compare against D56. */
  static sumThenRound(lines: readonly Money[], currency: Currency = DEFAULT_CURRENCY): Money {
    return lines.reduce((acc, line) => acc.plus(line), Money.zero(currency)).round()
  }

  plus(other: Money): Money {
    this.assertSame(other)
    return new Money(this.value.plus(other.value), this.currency)
  }

  minus(other: Money): Money {
    this.assertSame(other)
    return new Money(this.value.minus(other.value), this.currency)
  }

  /** Multiplies by a quantity or a plain factor (e.g. a discount or tax rate). Not rounded. */
  times(factor: Quantity | string | number): Money {
    const f = factor instanceof Quantity ? factor.toBig() : parseBig(factor)
    return new Money(this.value.times(f), this.currency)
  }

  negate(): Money {
    return new Money(this.value.times(-1), this.currency)
  }

  /** Rounds half-up (ties away from zero) to 2 decimals. */
  round(): Money {
    return new Money(this.value.round(MONEY_SCALE, Big.roundHalfUp), this.currency)
  }

  /** Line amount: unit price times quantity, rounded per line. */
  lineAmount(quantity: Quantity): Money {
    return this.times(quantity).round()
  }

  /**
   * Splits a line amount into net, tax and gross, rounding the tax per line.
   * @param rate tax rate as a decimal, e.g. '0.18'
   * @param priceIncludesTax true when this amount already contains the tax
   */
  lineTax(rate: string | number, priceIncludesTax: boolean): LineTax {
    const r = parseBig(rate)
    if (r.lt(0)) throw new RangeError('Tax rate cannot be negative')
    const line = this.round()
    if (priceIncludesTax) {
      const tax = new Money(line.value.times(r).div(r.plus(1)).round(MONEY_SCALE, Big.roundHalfUp), this.currency)
      return { net: line.minus(tax), tax, gross: line }
    }
    const tax = line.times(r.toString()).round()
    return { net: line, tax, gross: line.plus(tax) }
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.value.eq(other.value)
  }
  lessThan(other: Money): boolean {
    this.assertSame(other)
    return this.value.lt(other.value)
  }
  lessThanOrEqual(other: Money): boolean {
    this.assertSame(other)
    return this.value.lte(other.value)
  }
  greaterThan(other: Money): boolean {
    this.assertSame(other)
    return this.value.gt(other.value)
  }
  greaterThanOrEqual(other: Money): boolean {
    this.assertSame(other)
    return this.value.gte(other.value)
  }
  isZero(): boolean {
    return this.value.eq(0)
  }
  isNegative(): boolean {
    return this.value.lt(0)
  }
  isPositive(): boolean {
    return this.value.gt(0)
  }

  /** Fixed 2-decimal string (rounded half-up) for `numeric` columns. */
  toNumericString(): string {
    return this.value.round(MONEY_SCALE, Big.roundHalfUp).toFixed(MONEY_SCALE)
  }
  toString(): string {
    return this.toNumericString()
  }
  toJSON(): string {
    return this.toNumericString()
  }

  private assertSame(other: Money): void {
    if (this.currency !== other.currency) mismatch(this.currency, other.currency)
  }
}

function mismatch(a: string, b: string): never {
  throw new TypeError(`Currency mismatch: ${a} vs ${b}`)
}
