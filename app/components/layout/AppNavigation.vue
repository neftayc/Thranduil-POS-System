<script setup lang="ts">
import type { ModuleMenuGroup, ModuleMenuItem } from '../../../layers/core/server/shared/modules/defineModule'

const { collapsed = false } = defineProps<{ collapsed?: boolean }>()
const route = useRoute()
const modules = useModulesStore()
const navItems = useNavItems()

type MenuSection = { id: ModuleMenuGroup; items: ModuleMenuItem[] }

const sections = {
  reports: { label: 'Reportes', icon: 'i-lucide-chart-column' },
  maintenance: { label: 'Mantenimiento', icon: 'i-lucide-settings' },
  stationery: { label: 'Papelería', icon: 'i-lucide-book-open' },
} satisfies Record<ModuleMenuGroup, { label: string; icon: string }>

const entries = computed(() => {
  const menu: (ModuleMenuItem | MenuSection)[] = []
  const groups = new Map<ModuleMenuGroup, MenuSection>()
  const hasStationery = modules.isEnabled('papeleria')

  for (const item of navItems.value) {
    if (!item.group) {
      menu.push(item)
      continue
    }

    if (item.group === 'stationery' && !hasStationery) continue
    let section = groups.get(item.group)
    if (!section) {
      section = { id: item.group, items: [] }
      groups.set(item.group, section)
      menu.push(section)
    }
    section.items.push(item)
  }

  return menu
})

const icons: Record<string, string> = {
  '/': 'i-lucide-layout-grid',
  '/sales': 'i-lucide-calculator',
  '/purchases': 'i-lucide-truck',
  '/inventory': 'i-lucide-package',
  '/ventas-por-confirmar': 'i-lucide-list-checks',
  '/products': 'i-lucide-tags',
  '/product-profitability': 'i-lucide-chart-line',
  '/financial-summary': 'i-lucide-chart-column',
  '/executive-profitability': 'i-lucide-chart-column-increasing',
  '/customers': 'i-lucide-contact',
  '/suppliers': 'i-lucide-handshake',
  '/pricing': 'i-lucide-percent',
  '/maintenance': 'i-lucide-sliders-horizontal',
  '/users': 'i-lucide-users',
  '/utiles': 'i-lucide-shopping-bag',
  '/school-lists': 'i-lucide-list',
  '/stock-ai': 'i-lucide-chart-column-big',
  '/combos': 'i-lucide-shopping-basket',
}

const rowClass = (active: boolean) => [
  'ui-nav-link flex items-center gap-3',
  active ? 'sidebar-item-active' : 'sidebar-item-inactive',
  collapsed ? 'justify-center px-0!' : '',
]
</script>

<template>
  <nav aria-label="Menú principal">
    <ul class="space-y-2">
      <li v-for="entry in entries" :key="'items' in entry ? entry.id : entry.to">
        <details
          v-if="'items' in entry"
          class="group/section"
          :open="entry.items.some(item => item.to === route.path)"
        >
          <summary
            class="cursor-pointer list-none [&::-webkit-details-marker]:hidden"
            :class="rowClass(false)"
            :title="collapsed ? sections[entry.id].label : undefined"
          >
            <UIcon :name="sections[entry.id].icon" class="size-5 shrink-0" />
            <span :class="collapsed ? 'sr-only' : 'truncate'">{{ sections[entry.id].label }}</span>
            <UIcon
              v-if="!collapsed"
              name="i-lucide-chevron-down"
              class="ml-auto size-4 shrink-0 transition-transform group-open/section:rotate-180"
            />
          </summary>
          <ul class="mt-1 space-y-1" :class="collapsed ? '' : 'ml-5 border-l border-slate-700 pl-2'">
            <li v-for="item in entry.items" :key="item.to">
              <NuxtLink :to="item.to" :class="rowClass(route.path === item.to)" :title="collapsed ? item.label : undefined">
                <UIcon :name="icons[item.to] ?? 'i-lucide-file'" class="size-5 shrink-0" />
                <span :class="collapsed ? 'sr-only' : 'min-w-0'">{{ item.label }}</span>
              </NuxtLink>
            </li>
          </ul>
        </details>
        <NuxtLink v-else :to="entry.to" :class="rowClass(route.path === entry.to)" :title="collapsed ? entry.label : undefined">
          <UIcon :name="icons[entry.to] ?? 'i-lucide-file'" class="size-5 shrink-0" />
          <span :class="collapsed ? 'sr-only' : 'min-w-0'">{{ entry.label }}</span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
