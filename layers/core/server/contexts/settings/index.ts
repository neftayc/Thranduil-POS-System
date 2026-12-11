// Public API of the context: the only file other code imports from it (arquitectura §4).
export { createCategory, updateCategory } from './application/categories'
export { createCustomerGroup, updateCustomerGroup } from './application/customerGroups'
export { getMaintenanceData } from './application/getAll'
export { createPaymentMethod, updatePaymentMethod } from './application/paymentMethods'
export { createUnit, updateUnit } from './application/units'
export { makeSupabaseMaintenanceRepository } from './infrastructure/supabaseMaintenanceRepository'
