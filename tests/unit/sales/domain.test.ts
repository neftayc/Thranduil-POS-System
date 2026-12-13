import { describe, expect, it } from 'vitest'

import { assertReturnable, closeCash, refundAmount, sameLines, settlePayments } from '../../../layers/core/server/contexts/sales'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'

const m = (v: string) => Money.of(v)

describe('sales domain', () => {
  it('SV6: payments must add up to the total; cash returns the change', () => {
    const r = settlePayments(m('25.50'), [{ method: 'efectivo', amount: m('20.50'), received: m('50') }, { method: 'yape', amount: m('5') }])
    expect([r.change.toString(), r.cash.toString()]).toEqual(['29.50', '20.50'])
    expect(() => settlePayments(m('25.50'), [{ method: 'yape', amount: m('25.49') }])).toThrow('no suman')
    expect(() => settlePayments(m('10'), [{ method: 'efectivo', amount: m('10'), received: m('9.99') }])).toThrow('no cubre')
  })

  it('SV13: expected cash is opening + in − out and the difference is counted − expected', () => {
    const r = closeCash(m('100'), [
      { type: 'sale_cash', amount: m('35.20') },
      { type: 'refund_cash', amount: m('5.20') },
      { type: 'cash_out', amount: m('20') },
      { type: 'cash_in', amount: m('10') }
    ], m('119.90'))
    expect([r.expected.toString(), r.difference.toString()]).toEqual(['120.00', '-0.10'])
  })

  it('SV11: a return never exceeds what is left of the line', () => {
    const q = (v: string) => Quantity.of(v)
    expect(() => assertReturnable(q('3'), q('1'), q('2'))).not.toThrow()
    expect(() => assertReturnable(q('3'), q('1'), q('2.001'))).toThrow('supera')
    expect(() => assertReturnable(q('3'), q('0'), q('0'))).toThrow('supera')
  })

  it('SV11: partial refunds are proportional and the last one closes the line exactly', () => {
    const q = (v: string) => Quantity.of(v)
    const line = { total: m('10.00'), sold: q('3') }
    const first = refundAmount({ ...line, refunded: m('0'), returned: q('0') }, q('1'))
    const second = refundAmount({ ...line, refunded: first, returned: q('1') }, q('1'))
    const last = refundAmount({ ...line, refunded: first.plus(second), returned: q('2') }, q('1'))
    expect([first, second, last].map(String)).toEqual(['3.33', '3.33', '3.34'])
  })
})

describe('sameLines (SV14)', () => {
  const q = (v: string) => Quantity.of(v)
  const sold = [
    { productId: 'p1', unitName: 'unidad', isBase: true, qty: q('3') },
    { productId: 'p2', unitName: 'docena', isBase: false, qty: q('2') }
  ]

  it('the same request in any order, split or with the base unit omitted is the same sale', () => {
    expect(sameLines(sold, [
      { productId: 'p2', unitName: 'Docena', qty: q('1') }, { productId: 'p1', qty: q('3') }, { productId: 'p2', unitName: 'docena', qty: q('1') }
    ])).toBe(true)
  })

  it('another quantity, product or unit is a different sale', () => {
    expect(sameLines(sold, [{ productId: 'p1', qty: q('3') }, { productId: 'p2', unitName: 'docena', qty: q('3') }])).toBe(false)
    expect(sameLines(sold, [{ productId: 'p1', qty: q('3') }])).toBe(false)
    expect(sameLines(sold, [{ productId: 'p1', qty: q('3') }, { productId: 'p2', unitName: 'unidad', qty: q('2') }])).toBe(false)
  })
})
