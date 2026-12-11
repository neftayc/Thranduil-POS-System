import type { BusinessTemplate } from '../domain/businessTemplates'

export type NewTenant = { slug: string; name: string; businessType: string; ownerId: string }

export type TenantRepository = {
  /** Creates the business with its owner, settings, main location and document series; returns its id. */
  create(input: NewTenant): Promise<string>
  /** Loads the template's catalogs and modules into the new business, acting as its owner. */
  applyTemplate(tenantId: string, ownerId: string, template: BusinessTemplate): Promise<void>
}
