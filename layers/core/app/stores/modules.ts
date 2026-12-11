import { defineStore } from 'pinia'
import { ref } from 'vue'

import type { Permission } from '../../server/shared/domain/permissions'

declare const $fetch: <T>(url: string) => Promise<T>

export type ModuleMenuEntry = { to: string; label: string; hint: string; group: 'operation' | 'management'; order: number; permission?: Permission }
export type TenantModule = { id: string; name: string; kind: string; dependsOn: string[]; active: boolean; menu: ModuleMenuEntry[]; pages: string[] }

const owns = (prefixes: readonly string[], path: string) => prefixes.some(p => path === p || path.startsWith(`${p}/`))

// Modules of the selected business (F8-T1). Loaded once per business; `reset` on sign-out or business change.
export const useModulesStore = defineStore('modules', () => {
  const modules = ref<TenantModule[]>([])
  const loadedFor = ref('')

  const load = async (tenantId: string) => {
    if (loadedFor.value === tenantId) return
    modules.value = await $fetch<TenantModule[]>('/api/modules')
    loadedFor.value = tenantId
  }

  const isEnabled = (moduleId: string): boolean => modules.value.some(m => m.id === moduleId && m.active)
  /** False when the page belongs to a module that is off for the business. */
  const isPageEnabled = (path: string): boolean => !modules.value.some(m => !m.active && owns(m.pages, path))

  const reset = () => {
    modules.value = []
    loadedFor.value = ''
  }

  return { modules, load, isEnabled, isPageEnabled, reset }
})
