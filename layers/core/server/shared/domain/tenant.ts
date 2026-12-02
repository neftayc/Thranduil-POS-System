// D47: id of the default business. Until Phase 2 (multi-tenant) every request belongs to it; Phase 2 creates
// the papelería with this exact id.
export const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001' as const

export type TenantId = string
