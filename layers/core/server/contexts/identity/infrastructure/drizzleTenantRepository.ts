import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { TenantRepository } from '../application/tenantPorts'

export const makeDrizzleTenantRepository = (tx: Tx): TenantRepository => ({
  async create({ slug, name, businessType, ownerId }) {
    const rows = await tx.execute(sql`select public.create_tenant(${slug}, ${name}, ${businessType}, ${ownerId}) as id`)
    return String((rows as unknown as Array<{ id: string }>)[0]!.id)
  },

  async applyTemplate(tenantId, ownerId, t) {
    // From here on the transaction acts as the new business's owner, so RLS lets these rows in.
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true), set_config('app.user_id', ${ownerId}, true)`)
    const rows = (list: readonly { code: string; label: string }[]) =>
      sql.join(list.map((x, i) => sql`(${tenantId}, ${x.code}, ${x.label}, ${(i + 1) * 10})`), sql`, `)
    if (t.units.length) {
      await tx.execute(sql`insert into public.uom_catalog (tenant_id, code, label)
        values ${sql.join(t.units.map(u => sql`(${tenantId}, ${u.code}, ${u.label})`), sql`, `)}`)
    }
    if (t.categories.length) await tx.execute(sql`insert into public.product_categories (tenant_id, code, name, sort_order) values ${rows(t.categories)}`)
    if (t.paymentMethods.length) await tx.execute(sql`insert into public.payment_method_catalog (tenant_id, code, label, sort_order) values ${rows(t.paymentMethods)}`)
    if (t.customerGroups.length) await tx.execute(sql`insert into public.customer_groups (tenant_id, code, label, sort_order) values ${rows(t.customerGroups)}`)
    if (t.modules.length) {
      await tx.execute(sql`insert into public.tenant_modules (tenant_id, module_id, enabled)
        values ${sql.join(t.modules.map(m => sql`(${tenantId}, ${m}, true)`), sql`, `)}`)
    }
  }
})
