// Role and manage flag of the signed-in user, read from the Pinia session store (already loaded by the global
// middleware). Only hides actions the server would refuse (F0-T9); the server and the database still authorize.
export const useSessionRole = () => {
  const session = useSessionStore()
  const role = computed(() => session.role)

  // owner or manager: products.edit, purchases.register, inventory.apply, suppliers.edit (§10.1).
  const canManage = computed(() => session.can('products.edit'))

  return { role, canManage }
}
