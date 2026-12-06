import { sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'

import { makePurchasingPorts, registerPurchase } from '../../../layers/core/server/contexts/purchasing'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork, type Tx } from '../../../layers/core/server/shared/infrastructure/unitOfWork'
import { A, OWNER, db as admin, enabled, newProduct, purchase, rolledBack } from '../../characterization/inventory/harness'

// F5-T7: registerPurchase leaves exactly what create_purchase leaves (P2–P10): lines, total, layers, movements, balance
// and the product copy. Each engine runs in its own rolled-back transaction on a fresh product.
type Line = { qty: string; unit?: string; cost: string }
const purchases: Line[][] = [
  [{ qty: '2', unit: 'Caja', cost: '10' }, { qty: '1.5', cost: '0.333' }],
  [{ qty: '3', unit: 'caja', cost: '7.77' }, { qty: '0.125', cost: '0.0001' }]
]

const snapshot = async (query: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]>, id: string) => ({
  lines: await query(`select unit_name, qty_uom::text, factor_to_base::text, cost_unit_uom::text, qty::text, cost_unit::text, total_cost::text
                      from public.purchase_items where product_id = $1 order by qty_uom, cost_unit_uom`, [id]),
  totals: await query(`select pu.total_cost::text from public.purchases pu where pu.id in (select purchase_id from public.purchase_items where product_id = $1)
                       order by 1`, [id]),
  layers: await query(`select source, qty_in::text, qty_remaining::text, cost_unit::text from public.stock_cost_layers where product_id = $1
                       order by qty_in, cost_unit`, [id]),
  movements: await query(`select movement_type, qty::text, cost_unit::text, ref_table from public.stock_movements where product_id = $1
                          order by qty, cost_unit`, [id]),
  balance: await query(`select b.stock_on_hand::text, b.avg_cost::text, p.stock_on_hand::text as product_stock, p.avg_cost::text as product_avg
                        from public.inventory_balances b join public.products p on p.id = b.product_id where b.product_id = $1`, [id])
})

describe.skipIf(!enabled)('registerPurchase = create_purchase', () => {
  const { db, close } = createDb(process.env.DATABASE_URL ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => db)
  afterAll(async () => Promise.all([close(), admin.end({ timeout: 5 })]))

  const viaRpc = () => rolledBack(async (sql_, { as, admin: back }) => {
    const id = await newProduct(sql_)
    await as(OWNER)
    for (const lines of purchases) await purchase(sql_, lines.map((l) => ({ product_id: id, qty: l.qty, unit_name: l.unit, cost_unit: l.cost })))
    await back()
    return snapshot((q, p) => sql_.unsafe(q, p as never[]) as never, id)
  })

  const ROLLBACK = new Error('rollback')
  const viaDomain = async () => {
    let result!: Awaited<ReturnType<typeof snapshot>>
    await uow.run({ tenantId: A, userId: OWNER }, async (tx: Tx) => {
      const [p] = await tx.execute<{ id: string }>(sql`insert into public.products (sku, name, unit)
        values (${'CHAR-PAR-' + crypto.randomUUID().slice(0, 8)}, 'Paridad compras', 'unidad') returning id`)
      await tx.execute(sql`insert into public.product_unit_conversions (product_id, unit_name, factor_to_base) values (${p!.id}, 'caja', 12)`)
      for (const lines of purchases) {
        await registerPurchase(makePurchasingPorts(tx, A), {
          invoiceNo: 'CHAR-F1',
          lines: lines.map((l) => ({ productId: p!.id, unitName: l.unit, qty: Quantity.of(l.qty), unitCost: l.cost }))
        })
      }
      result = await snapshot(async (q) => [...(await tx.execute(sql.raw(q.replaceAll('$1', `'${p!.id}'`))))] as never, p!.id)
      throw ROLLBACK
    }).catch((err) => {
      if (err !== ROLLBACK) throw err
    })
    return result
  }

  it('P2–P10: same lines, totals, layers, movements, balance and product copy', async () => {
    const [rpc, domain] = [await viaRpc(), await viaDomain()]
    expect(domain).toEqual(rpc)
    // (20 + 0.4995 + 23.31 + 0.0000125) / 61.625
    expect(rpc.balance).toEqual([{ stock_on_hand: '61.625', avg_cost: '0.7109', product_stock: '61.625', product_avg: '0.7109' }])
  })
})
