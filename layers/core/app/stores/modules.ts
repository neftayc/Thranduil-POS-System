import { defineStore } from 'pinia'
import { ref } from 'vue'

// Enabled optional modules of the business (arquitectura §13). Empty until Phase 8: no module exists yet and
// nothing reads this store. Phase 8 fills `enabled` from the tenant's module list (a `modules` field in
// /api/auth/me or its own endpoint) and menu items will declare the module they belong to.
export const useModulesStore = defineStore('modules', () => {
  const enabled = ref<readonly string[]>([])

  const isEnabled = (moduleId: string): boolean => enabled.value.includes(moduleId)

  return { enabled, isEnabled }
})
