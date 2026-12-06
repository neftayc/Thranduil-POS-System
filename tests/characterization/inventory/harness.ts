import postgres from 'postgres'

export { enabled } from '../http'

// F5-T1: the purchase, sale and count RPCs, called as a seed user of business A inside a transaction that is rolled back.
export const A = '00000000-0000-0000-0000-000000000001'
export const OWNER = '00000001-0000-4000-8000-000000000001'
export const MANAGER = '00000002-0000-4000-8000-000000000002'
export const CASHIER = '00000003-0000-4000-8000-000000000003'

// Owner connection (no RLS); each test works in its own transaction.
export const db = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
  max: 1,
  prepare: false
})

export type Tx = postgres.TransactionSql

const ROLLBACK = new Error('rollback')

/** `as(user)` switches the transaction to that seed user; `admin()` goes back to the owner role. */
const session = (sql: Tx) => ({
  as: async (user: string) => {
    const claims = JSON.stringify({ sub: user, role: 'authenticated', tenant_id: A, session_id: user })
    await sql`select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true)`
  },
  admin: async () => {
    await sql`reset role`
  }
})
export type Session = ReturnType<typeof session>

/** Runs fn in a transaction that never commits. */
export const rolledBack = async <T>(fn: (sql: Tx, s: Session) => Promise<T>) => {
  let result!: T
  await db
    .begin(async (sql) => {
      result = await fn(sql, session(sql))
      throw ROLLBACK
    })
    .catch((err) => {
      if (err !== ROLLBACK) throw err
    })
  return result
}

/** Product of business A with base unit `unidad` and the presentation caja = 12, without balance, layers or movements. */
export const newProduct = async (sql: Tx, minStock = '0') => {
  const [p] = await sql`insert into public.products (tenant_id, sku, name, unit, min_stock)
                        values (${A}, ${'CHAR-INV-' + crypto.randomUUID().slice(0, 8)}, 'Caracterización inventario', 'unidad', ${minStock})
                        returning id`
  await sql`insert into public.product_unit_conversions (tenant_id, product_id, unit_name, factor_to_base)
            values (${A}, ${p!.id}, 'caja', 12)`
  return String(p!.id)
}

export const purchase = (sql: Tx, items: unknown[], supplier: string | null = null, invoice: string | null = 'CHAR-F1') =>
  sql`select public.create_purchase(${supplier}, ${invoice}, ${sql.json(items as never)}) as id`.then((r) => String(r[0]!.id))

/** Stock state of a product in every place the legacy code writes it. */
export const stock = async (sql: Tx, productId: string) => {
  const [row] = await sql`
    select (select stock_on_hand::text from public.inventory_balances where product_id = ${productId}) as balance,
           (select avg_cost::text from public.inventory_balances where product_id = ${productId}) as balance_avg,
           p.stock_on_hand::text as product, p.avg_cost::text as product_avg,
           (select coalesce(sum(qty), 0)::text from public.stock_movements where product_id = ${productId}) as movements,
           (select coalesce(sum(qty_remaining), 0)::text from public.stock_cost_layers where product_id = ${productId}) as layers
    from public.products p where p.id = ${productId}`
  return { ...row }
}

export const layers = async (sql: Tx, productId: string) =>
  (await sql`select source, qty_in::text, qty_remaining::text, cost_unit::text from public.stock_cost_layers
             where product_id = ${productId} order by layer_date, fifo_order`).map((r) => ({ ...r }))

export const movements = async (sql: Tx, productId: string) =>
  (await sql`select movement_type, qty::text, cost_unit::text, ref_table from public.stock_movements
             where product_id = ${productId} order by movement_type, qty`).map((r) => ({ ...r }))
