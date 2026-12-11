// Public API of the context: the only file other code imports from it (arquitectura §4).
export { getCustomersPage } from './application/getPage'
export { saveCustomer } from './application/saveCustomer'
export { makeSupabaseCustomersRepository } from './infrastructure/supabaseCustomersRepository'
