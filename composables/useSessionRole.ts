// Role of the signed-in user, read from /api/auth/me when the page mounts.
// Only hides actions the server would refuse (F0-T9); the server and the database still authorize.
// F1-T16 replaces it with the Pinia session store and permissions.
export const useSessionRole = () => {
  const role = ref('')

  onMounted(async () => {
    try {
      const me = await $fetch<{ role: string }>('/api/auth/me')
      role.value = String(me?.role || '')
    } catch {
      role.value = ''
    }
  })

  // owner or manager: products.edit, purchases.register, inventory.apply, suppliers.edit (§10.1).
  const canManage = computed(() => role.value === 'owner' || role.value === 'manager')

  return { role, canManage }
}
