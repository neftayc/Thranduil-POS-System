import { sql, type SQL } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

const tenant = sql`public.current_tenant()`

/** One json array per query, so numbers and nesting keep the shape the page read from PostgREST. */
const rows = async (tx: Tx, query: SQL) =>
  ((await tx.execute(sql`select coalesce(json_agg(r), '[]') as list from (${query}) r`))[0] as { list: unknown[] }).list

/**
 * Read models of the sales page (replace server/modules/sales, F6-T12): active products with the main location's
 * stock, presentations, payment methods, customers and groups, the last 50 sales, and the open orders.
 */
export const salesPage = async (tx: Tx) => ({
  products: await rows(tx, sql`select id, name, sku, brand, category_name, unit, sale_price, stock_on_hand from public.product_catalog
                               where active and id in (select id from public.products where tenant_id = ${tenant}) order by name`),
  conversions: await rows(tx, sql`select product_id, unit_name, factor_to_base, is_active from public.product_unit_conversions
                                  where tenant_id = ${tenant} and is_active`),
  paymentMethods: await rows(tx, sql`select code, label from public.payment_method_catalog where tenant_id = ${tenant} and active
                                     order by sort_order, label`),
  customers: await rows(tx, sql`select id, name, customer_group from public.customers where tenant_id = ${tenant} order by name`),
  customerGroups: await rows(tx, sql`select code, label from public.customer_groups where tenant_id = ${tenant} and active
                                     order by sort_order, label`),
  salesHistory: await rows(tx, sql`
    select s.id, s.sale_date, s.total, s.payment_method, s.status, s.series, s.number, s.created_at,
           case when c.id is null then null else json_build_object('name', c.name) end as customers,
           coalesce((select json_agg(json_build_object(
                      'id', si.id, 'unit_name', si.unit_name, 'qty_uom', si.qty_uom, 'factor_to_base', si.factor_to_base,
                      'price_unit_uom', si.price_unit_uom, 'qty', si.qty, 'price_unit', si.price_unit, 'total', si.total,
                      'products', json_build_object('name', p.name, 'sku', p.sku, 'unit', p.unit)) order by si.created_at)
                     from public.sale_items si join public.products p on p.id = si.product_id
                     where si.sale_id = s.id), '[]') as sale_items
    from public.sales s left join public.customers c on c.id = s.customer_id
    where s.tenant_id = ${tenant} order by s.created_at desc limit 50`)
})

export const heldOrders = async (tx: Tx) => ({
  orders: await rows(tx, sql`
    select o.id, o.order_code, o.status, o.customer_id, o.payment_method, o.notes, o.total, o.created_at, o.updated_at,
           coalesce((select json_agg(json_build_object(
                      'id', i.id, 'product_id', i.product_id, 'unit_name', i.unit_name, 'qty_uom', i.qty_uom,
                      'factor_to_base', i.factor_to_base, 'auto_price_unit', i.auto_price_unit, 'price_unit_uom', i.price_unit_uom,
                      'pricing_source', i.pricing_source, 'pricing_detail', i.pricing_detail, 'total', i.total,
                      'products', json_build_object('name', p.name, 'sku', p.sku)) order by i.created_at)
                     from public.sales_order_items i join public.products p on p.id = i.product_id
                     where i.order_id = o.id), '[]') as sales_order_items
    from public.sales_orders o
    where o.tenant_id = ${tenant} and o.status = 'open' order by o.updated_at desc limit 120`)
})
