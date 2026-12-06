import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm'

import {
  customerGroups,
  customers,
  productCustomerGroupPrices,
  productPresentationPrices,
  productPrices,
  productPromotions,
  products,
  productWholesaleTiers,
  tenantSettings,
  uomCatalog
} from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { PricingRepository, RuleWrite } from '../application/ports'
import type { PriceRule, RuleKind } from '../domain/rules'

// The business of the transaction (uow sets app.tenant_id). Every query filters by it; RLS is the safety net.
const tenant = sql`public.current_tenant()`

// Ids come from requests: a malformed one is «not found», not a cast error of Postgres.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const uuids = (ids: readonly string[]) => ids.filter((id) => UUID.test(id))

const tables = {
  customer_group: productCustomerGroupPrices,
  presentation: productPresentationPrices,
  wholesale: productWholesaleTiers,
  promotion: productPromotions
} as const

type Table = (typeof tables)[RuleKind]
type Row = Record<string, unknown> & { id: string; productId: string; customerGroup: string | null; startsAt: string | null
  endsAt: string | null; priority: number; active: boolean; createdAt: string }

const date = (value: string | null) => (value === null ? null : new Date(value))

// Rows to domain rules. Timestamps keep milliseconds: two rules created in the same millisecond tie on createdAt.
const toRule = (kind: RuleKind, row: Row): PriceRule => {
  const scope = {
    id: row.id, productId: row.productId, customerGroup: row.customerGroup, startsAt: date(row.startsAt),
    endsAt: date(row.endsAt), priority: row.priority, active: row.active, createdAt: new Date(row.createdAt)
  }
  switch (kind) {
    case 'customer_group': return { ...scope, kind, unitPriceBase: row.unitPriceBase as string }
    case 'presentation': return { ...scope, kind, unit: row.unitName as string, priceUom: row.priceUom as string }
    case 'wholesale': return { ...scope, kind, minQtyBase: row.minQtyBase as string, unitPriceBase: row.unitPriceBase as string }
    case 'promotion': return {
      ...scope, kind, name: row.name as string, startsAt: new Date(row.startsAt!), unit: row.unitName as string | null,
      promoType: row.promoType as 'percent' | 'fixed_price_uom', value: row.promoValue as string, minQtyBase: row.minQtyBase as string
    }
  }
}

// Domain rule to columns; the rule currency is not written (R11: it is ignored, the column default stays).
const toColumns = (rule: RuleWrite) => {
  const { id: _id, kind: _kind, productId, customerGroup, startsAt, endsAt, priority, active } = rule
  const scope = { productId, customerGroup, priority, active, startsAt: startsAt?.toISOString() ?? null, endsAt: endsAt?.toISOString() ?? null }
  switch (rule.kind) {
    case 'customer_group': return { ...scope, unitPriceBase: rule.unitPriceBase }
    case 'presentation': return { ...scope, unitName: rule.unit, priceUom: rule.priceUom }
    case 'wholesale': return { ...scope, minQtyBase: rule.minQtyBase, unitPriceBase: rule.unitPriceBase }
    case 'promotion': return {
      ...scope, startsAt: rule.startsAt.toISOString(), name: rule.name, unitName: rule.unit, promoType: rule.promoType,
      promoValue: rule.value, minQtyBase: rule.minQtyBase
    }
  }
}

/** Bound to one transaction: build it inside `uow.run`, never keep it between requests. */
export const makeDrizzlePricingRepository = (tx: Tx): PricingRepository => {
  const select = async (kind: RuleKind, where: SQL | undefined) => {
    const table: Table = tables[kind]
    const rows = await tx.select().from(table).where(and(eq(table.tenantId, tenant), where))
      .orderBy(asc(table.priority), desc(table.createdAt))
    return rows.map((row) => toRule(kind, row as unknown as Row))
  }

  return {
    async catalogs() {
      const retail = sql`(select pp.sale_price from public.product_prices pp where pp.product_id = ${products.id}
        and pp.price_list = 'retail' and pp.is_current order by pp.valid_from desc, pp.created_at desc limit 1)`
      const [productRows, units, groups] = await Promise.all([
        tx.select({ id: products.id, sku: products.sku, name: products.name, unit: products.unit,
          salePrice: sql<string>`coalesce(${retail}, ${products.salePrice}, 0)::text` })
          .from(products).where(eq(products.tenantId, tenant)).orderBy(asc(products.name)),
        tx.select({ code: uomCatalog.code, label: uomCatalog.label }).from(uomCatalog)
          .where(and(eq(uomCatalog.tenantId, tenant), eq(uomCatalog.active, true))).orderBy(asc(uomCatalog.label)),
        tx.select({ code: customerGroups.code, label: customerGroups.label }).from(customerGroups)
          .where(and(eq(customerGroups.tenantId, tenant), eq(customerGroups.active, true)))
          .orderBy(asc(customerGroups.sortOrder), asc(customerGroups.label))
      ])
      return { products: productRows, units, customerGroups: groups }
    },

    async basePrices(productIds) {
      const ids = uuids(productIds)
      if (!ids.length) return new Map()
      // The current retail price, as the product_catalog view picks it (R3).
      const current = (column: SQL) => sql`(select ${column} from public.product_prices pp where pp.product_id = ${products.id}
        and pp.price_list = 'retail' and pp.is_current order by pp.valid_from desc, pp.created_at desc limit 1)`
      const rows = await tx.select({
        id: products.id,
        amount: sql<string | null>`coalesce(${current(sql`pp.sale_price`)}, ${products.salePrice})::text`,
        currency: sql<string>`coalesce(${current(sql`pp.currency`)}, 'PEN')`
      }).from(products).where(and(eq(products.tenantId, tenant), inArray(products.id, ids)))
      return new Map(rows.map(({ id, ...price }) => [id, price]))
    },

    async rules(productIds, at) {
      const ids = uuids(productIds)
      if (!ids.length) return []
      const kinds = Object.keys(tables) as RuleKind[]
      const lists = await Promise.all(kinds.map((kind) => {
        const table: Table = tables[kind]
        const moment = at?.toISOString()
        const inForce = moment && and(eq(table.active, true), or(isNull(table.startsAt), lte(table.startsAt, moment)),
          or(isNull(table.endsAt), gte(table.endsAt, moment)))
        return select(kind, and(inArray(table.productId, ids), inForce || undefined))
      }))
      return lists.flat()
    },

    async findRule(kind, id) {
      if (!uuids([id]).length) return null
      return (await select(kind, eq(tables[kind].id, id)))[0] ?? null
    },

    async saveRule(rule) {
      const table: Table = tables[rule.kind]
      const values = toColumns(rule)
      if (rule.id) {
        await tx.update(table).set({ ...values, updatedAt: sql`now()` } as never).where(and(eq(table.tenantId, tenant), eq(table.id, rule.id)))
        return rule.id
      }
      const [row] = await tx.insert(table).values(values as never).returning({ id: table.id })
      return row!.id
    },

    async deleteRule(kind, id) {
      if (!uuids([id]).length) return false
      const table: Table = tables[kind]
      const rows = await tx.delete(table).where(and(eq(table.tenantId, tenant), eq(table.id, id))).returning({ id: table.id })
      return rows.length > 0
    },

    async customerGroupOf(customerId) {
      if (!uuids([customerId]).length) return null
      const [row] = await tx.select({ group: customers.customerGroup }).from(customers)
        .where(and(eq(customers.tenantId, tenant), eq(customers.id, customerId))).limit(1)
      return row?.group ?? null
    },

    async activeGroups() {
      const rows = await tx.select({ code: customerGroups.code }).from(customerGroups)
        .where(and(eq(customerGroups.tenantId, tenant), eq(customerGroups.active, true)))
      return rows.map((r) => r.code)
    },

    async defaultCustomerGroup() {
      const [row] = await tx.select({ group: tenantSettings.defaultCustomerGroup }).from(tenantSettings)
        .where(eq(tenantSettings.tenantId, tenant)).limit(1)
      return row?.group ?? 'minorista'
    },

    async currentRetailPrice(productId) {
      const [row] = await tx.select({ id: productPrices.id, amount: productPrices.salePrice }).from(productPrices)
        .where(and(eq(productPrices.tenantId, tenant), eq(productPrices.productId, productId),
          eq(productPrices.priceList, 'retail'), eq(productPrices.currency, 'PEN'), eq(productPrices.isCurrent, true)))
        .orderBy(desc(productPrices.validFrom), desc(productPrices.createdAt))
        .limit(1)
      return row ?? null
    },

    async replaceRetailPrice(productId, amount, previousId) {
      if (previousId) {
        await tx.update(productPrices).set({ isCurrent: false, validTo: sql`now()` }).where(eq(productPrices.id, previousId))
      }
      await tx.insert(productPrices).values({
        productId, priceList: 'retail', regularPrice: amount, salePrice: amount, currency: 'PEN',
        createdBy: sql`public.current_app_user()`
      })
    },

    async copySalePrice(productId, amount) {
      await tx.update(products).set({ salePrice: amount }).where(and(eq(products.tenantId, tenant), eq(products.id, productId)))
    }
  }
}
