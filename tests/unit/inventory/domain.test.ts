import { describe, expect, it } from 'vitest'

import {
  applyInbound,
  applyOutbound,
  reverseInbound,
  assertAvailable,
  assertStockItem,
  consumeFifo,
  countDelta,
  crossesMinStock
} from '../../../layers/core/server/contexts/inventory'
import type { CostLayer } from '../../../layers/core/server/contexts/inventory'
import { ConflictError, ValidationError } from '../../../layers/core/server/shared/domain/errors'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'

// F5-T5: the pure inventory domain, one block per invariant of fase-5 §3.2.
const q = (value: string) => Quantity.of(value)
const layer = (id: string, day: number, order: number, remaining: string, unitCost: string): CostLayer =>
  ({ id, layerDate: new Date(Date.UTC(2026, 0, day)), fifoOrder: order, qtyRemaining: q(remaining), unitCost })

describe('inventory domain', () => {
  describe('P5 / INV10: applyInbound', () => {
    it('weights the average cost by quantity, as create_purchase does', () => {
      const first = applyInbound({ onHand: q('0'), avgCost: '0' }, q('10'), '2')
      expect(first).toEqual({ onHand: q('10'), avgCost: '2.0000' })
      // (10 × 2 + 30 × 3) / 40 = 2.75
      expect(applyInbound(first, q('30'), '3')).toEqual({ onHand: q('40'), avgCost: '2.7500' })
    })

    it('rounds the average half up to 4 decimals and works with fractions', () => {
      // (1.5 × 0.333 + 24 × 0.8333) / 25.5 = 0.80385…
      expect(applyInbound({ onHand: q('1.5'), avgCost: '0.333' }, q('24'), '0.8333').avgCost).toBe('0.8039')
    })

    it('P5 parity: weights with the exact base cost (10/12), not the one rounded to 4 decimals', () => {
      // (10 × 2 + 24 × 10/12) / 34 = 1.17647… as create_purchase; with '0.8333' it would give 1.1764.
      const exact = applyInbound({ onHand: q('10'), avgCost: '2' }, q('24'), '0.83333333333333333333')
      expect(exact.avgCost).toBe('1.1765')
    })

    it('a zero resulting stock leaves the average at 0', () => {
      expect(applyInbound({ onHand: q('0'), avgCost: '5' }, q('0'), '9')).toEqual({ onHand: q('0'), avgCost: '0.0000' })
    })
  })

  describe('INV3 / INV10: applyOutbound', () => {
    it('lowers the stock and keeps the average cost', () => {
      expect(applyOutbound({ onHand: q('2.5'), avgCost: '1.2000' }, q('2.25'), 'P')).toEqual({ onHand: q('0.25'), avgCost: '1.2000' })
    })

    it('never leaves the stock negative', () => {
      expect(() => applyOutbound({ onHand: q('1'), avgCost: '1' }, q('1.001'), 'Lápiz')).toThrow(expect.objectContaining({ message: 'Stock insuficiente para Lápiz', code: 'insufficient_stock' }))
    })
  })

  describe('D58: reverseInbound', () => {
    it('is the inverse of applyInbound', () => {
      expect(reverseInbound({ onHand: q('40'), avgCost: '2.75' }, q('30'), '3', 'P')).toEqual({ onHand: q('10'), avgCost: '2.0000' })
    })

    it('leaves 0 average with no stock, never a negative average, and never negative stock', () => {
      expect(reverseInbound({ onHand: q('5'), avgCost: '2' }, q('5'), '2', 'P')).toEqual({ onHand: q('0'), avgCost: '0.0000' })
      expect(reverseInbound({ onHand: q('5'), avgCost: '1' }, q('4'), '2', 'P').avgCost).toBe('0.0000')
      expect(() => reverseInbound({ onHand: q('1'), avgCost: '1' }, q('2'), '1', 'P')).toThrow('Stock insuficiente para P')
    })
  })

  describe('INV5: consumeFifo', () => {
    const layers = [layer('new', 3, 1, '10', '3'), layer('old-2', 1, 2, '5', '2.5'), layer('old-1', 1, 1, '5', '2'), layer('empty', 1, 0, '0', '9')]

    it('takes from the oldest layer first (date, then FIFO order) and returns the weighted cost', () => {
      const r = consumeFifo(layers, q('12'), 'P')
      expect(r.allocations).toEqual([
        { layerId: 'old-1', qty: q('5'), unitCost: '2' },
        { layerId: 'old-2', qty: q('5'), unitCost: '2.5' },
        { layerId: 'new', qty: q('2'), unitCost: '3' }
      ])
      // (5 × 2 + 5 × 2.5 + 2 × 3) / 12 = 2.375
      expect(r.unitCost).toBe('2.3750')
    })

    it('splits fractional quantities and rounds the unit cost to 4 decimals', () => {
      const r = consumeFifo([layer('a', 1, 1, '0.5', '1'), layer('b', 2, 1, '2', '2')], q('1.75'), 'Cable')
      expect(r.allocations.map((a) => [a.layerId, a.qty.toString()])).toEqual([['a', '0.500'], ['b', '1.250']])
      // (0.5 + 2.5) / 1.75 = 1.714285…
      expect(r.unitCost).toBe('1.7143')
    })

    it('fails when the layers do not cover the quantity, without partial allocations', () => {
      expect(() => consumeFifo(layers, q('20.001'), 'P')).toThrow('Stock insuficiente para P')
    })

    it('a zero quantity allocates nothing', () => {
      expect(consumeFifo(layers, q('0'), 'P')).toEqual({ allocations: [], unitCost: '0.0000' })
    })
  })

  describe('INV4: assertAvailable', () => {
    it('a reservation fits in on hand minus active reservations', () => {
      expect(() => assertAvailable(q('10'), q('7.5'), q('2.5'), 'P')).not.toThrow()
      expect(() => assertAvailable(q('10'), q('7.5'), q('2.501'), 'P')).toThrow(ConflictError)
    })

    it('reservations above the stock leave nothing available', () => {
      expect(() => assertAvailable(q('1'), q('3'), q('0.001'), 'P')).toThrow(ConflictError)
    })
  })

  describe('INV9: assertStockItem', () => {
    it('only stock items have stock', () => {
      expect(() => assertStockItem('stock_item')).not.toThrow()
      expect(() => assertStockItem('service')).toThrow(new ValidationError('Un servicio no tiene stock'))
      expect(() => assertStockItem('kit')).toThrow(new ValidationError('Un kit se mueve por sus componentes'))
    })
  })

  describe('D59: countDelta', () => {
    it('is the difference to the stock seen when counting, with sign and decimals', () => {
      expect(countDelta(q('8'), q('10')).toString()).toBe('-2.000')
      expect(countDelta(q('10.75'), q('10.5')).toString()).toBe('0.250')
      expect(countDelta(q('3'), q('3')).isZero()).toBe(true)
    })
  })

  describe('F5-T12: crossesMinStock', () => {
    it('fires only when the stock goes from above the minimum to it or below', () => {
      expect(crossesMinStock(q('6'), q('5'), q('5'))).toBe(true)
      expect(crossesMinStock(q('6'), q('5.5'), q('5'))).toBe(false)
      expect(crossesMinStock(q('4'), q('3'), q('5'))).toBe(false)
      expect(crossesMinStock(q('4'), q('0'), q('0'))).toBe(false)
    })
  })
})
