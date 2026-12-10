import { A, CASHIER, OWNER, newProduct, purchase, type Session, type Tx } from '../inventory/harness'

export { A, CASHIER, MANAGER, OWNER, db, enabled, rolledBack } from '../inventory/harness'

/** A product with a retail price and stock: 10 units at 2.00 and 10 at 3.00 (two FIFO layers); the session ends as `user`. */
export const product = async (sql: Tx, as: Session['as'], price = '5.00', user = CASHIER) => {
  const id = await newProduct(sql)
  await sql`insert into public.product_prices (tenant_id, product_id, price_list, regular_price, sale_price)
            values (${A}, ${id}, 'retail', ${price}, ${price})`
  await as(OWNER)
  await purchase(sql, [{ product_id: id, qty: 10, cost_unit: 2 }])
  await purchase(sql, [{ product_id: id, qty: 10, cost_unit: 3 }])
  await as(user)
  return id
}

export const sale = (sql: Tx, items: unknown[], method: string | null = 'efectivo', soldBy: string | null = null, approvedBy: string | null = null) =>
  sql`select public.create_sale(null, ${method}, ${sql.json(items as never)}, ${soldBy}, ${approvedBy}) as id`.then((r) => String(r[0]!.id))

export const saleRow = async (sql: Tx, id: string) => {
  const [s] = await sql`select total::text, payment_method, sold_by, approved_by, created_by from public.sales where id = ${id}`
  const items = await sql`select qty::text, price_unit::text, price_unit_uom::text, auto_price_unit::text, total::text, unit_name,
                                 factor_to_base::text, manual_discount_pct::text, manual_discount_amount::text, manual_discount_reason
                          from public.sale_items where sale_id = ${id} order by created_at, id`
  return { ...s, items: items.map((i) => ({ ...i })) }
}

