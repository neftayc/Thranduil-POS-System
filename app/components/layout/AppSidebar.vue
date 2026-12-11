<script setup lang="ts">
// Desktop sidebar and mobile drawer with the menu of the business's active modules.
const mobileOpen = defineModel<boolean>('mobileOpen', { default: false })
const emit = defineEmits<{ 'open-settings': [] }>()

const route = useRoute()
const navItems = useNavItems()

const brandName = 'THRANDUIL'
const SIDEBAR_STORAGE_KEY = 'thranduil_sidebar_collapsed_v1'
const sidebarCollapsed = ref(false)

const operationItems = computed(() => navItems.value.filter((item) => item.group === 'operacion'))
const managementItems = computed(() => navItems.value.filter((item) => item.group === 'gestion'))

const navItemClass = (to: string) =>
  route.path === to
    ? 'ui-nav-link sidebar-item-active flex items-center gap-3'
    : 'ui-nav-link sidebar-item-inactive flex items-center gap-3'

const desktopNavItemClass = (to: string) => [navItemClass(to), sidebarCollapsed.value ? 'justify-center px-0!' : '']

const NAV_ICONS: Record<string, string> = {
  '/': 'i-lucide-layout-grid',
  '/inventory': 'i-lucide-package',
  '/sales': 'i-lucide-calculator',
  '/utiles': 'i-lucide-shopping-bag',
  '/stock-ai': 'i-lucide-chart-column-big',
  '/combos': 'i-lucide-shopping-basket',
  '/customers': 'i-lucide-users',
  '/school-lists': 'i-lucide-book-open',
  '/product-profitability': 'i-lucide-chart-line',
  '/financial-summary': 'i-lucide-chart-column',
  '/executive-profitability': 'i-lucide-chart-column-increasing',
}
const DEFAULT_NAV_ICON = 'i-lucide-file-chart-column'
const navIcon = (to: string) => NAV_ICONS[to] ?? DEFAULT_NAV_ICON

const toggleSidebar = () => {
  sidebarCollapsed.value = !sidebarCollapsed.value
}

const openSettings = () => emit('open-settings')

watch(sidebarCollapsed, (collapsed) => {
  if (!import.meta.client) return
  localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '1' : '0')
})

onMounted(() => {
  sidebarCollapsed.value = localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1'
})
</script>

<template>
  <div class="contents">
    <aside
      class="relative hidden shrink-0 border-r border-slate-800 bg-slate-900 shadow-xl transition-all duration-300 xl:flex xl:flex-col"
      :class="sidebarCollapsed ? 'w-24' : 'w-72'"
    >
      <button
        class="absolute -right-3 top-7 z-20 hidden h-7 w-7 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300 shadow-lg transition hover:border-indigo-400 hover:text-white xl:inline-flex"
        :title="sidebarCollapsed ? 'Expandir menu' : 'Minimizar menu'"
        @click="toggleSidebar"
      >
        <UIcon :name="sidebarCollapsed ? 'i-lucide-chevron-right' : 'i-lucide-chevron-left'" class="h-4 w-4" />
      </button>

      <div
        class="h-24 flex items-center"
        :class="sidebarCollapsed ? 'justify-center px-3' : 'px-8'"
      >
        <div class="flex items-center gap-3">
          <div
            class="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-lg shadow-indigo-900/50"
          >
            <UIcon name="i-lucide-pencil" class="h-6 w-6 text-white" />
          </div>
          <div v-if="!sidebarCollapsed">
            <span
              class="block leading-none text-lg font-extrabold tracking-tight text-white"
              >{{ brandName }}</span
            >
            <span
              class="text-xs font-bold uppercase tracking-widest text-indigo-400"
              >Manager</span
            >
          </div>
        </div>
      </div>

      <nav
        class="flex-1 py-4 space-y-2"
        :class="[
          sidebarCollapsed ? 'px-2 overflow-y-hidden' : 'px-6 overflow-y-auto',
        ]"
      >
        <p
          v-if="!sidebarCollapsed"
          class="px-2 pb-2 text-[11px] font-extrabold uppercase tracking-widest text-slate-500"
        >
          Principal
        </p>
        <NuxtLink
          v-for="item in operationItems"
          :key="item.to"
          :to="item.to"
          :class="desktopNavItemClass(item.to)"
          :title="sidebarCollapsed ? item.label : undefined"
        >
          <UIcon :name="navIcon(item.to)" class="h-5 w-5 shrink-0" />
          <span v-if="!sidebarCollapsed" class="truncate">{{
            item.label
          }}</span>
        </NuxtLink>

        <template v-if="managementItems.length">
          <p
            v-if="!sidebarCollapsed"
            class="px-2 pt-6 pb-2 text-[11px] font-extrabold uppercase tracking-widest text-slate-500"
          >
            Gestion
          </p>
          <NuxtLink
            v-for="item in managementItems"
            :key="item.to"
            :to="item.to"
            :class="desktopNavItemClass(item.to)"
            :title="sidebarCollapsed ? item.label : undefined"
          >
            <UIcon :name="navIcon(item.to)" class="h-5 w-5 shrink-0" />
            <span v-if="!sidebarCollapsed" class="truncate">{{
              item.label
            }}</span>
          </NuxtLink>
        </template>
      </nav>

      <div class="p-6" :class="sidebarCollapsed ? 'flex justify-center' : ''">
        <button
          v-if="!sidebarCollapsed"
          class="w-full ui-btn-secondary justify-center!"
          @click="openSettings"
        >
          Ajustes visuales
        </button>
        <button
          v-else
          class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:border-indigo-400 hover:text-white"
          title="Ajustes visuales"
          @click="openSettings"
        >
          <UIcon name="i-lucide-settings" class="h-5 w-5" />
        </button>
      </div>
    </aside>
    <transition
      enter-active-class="transition duration-200"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="mobileOpen" class="fixed inset-0 z-50 xl:hidden">
        <button
          class="absolute inset-0 bg-slate-900/70"
          aria-label="Cerrar menu"
          @click="mobileOpen = false"
        />
        <aside
          class="absolute inset-y-0 left-0 w-[86%] max-w-sm overflow-y-auto border-r border-slate-800 bg-slate-900 p-6"
        >
          <div class="h-16 flex items-center">
            <div>
              <p class="text-lg font-extrabold text-white">{{ brandName }}</p>
              <p
                class="text-xs font-bold uppercase tracking-widest text-indigo-400"
              >
                Manager
              </p>
            </div>
          </div>

          <p
            class="mt-4 px-2 pb-2 text-[11px] font-extrabold uppercase tracking-widest text-slate-500"
          >
            Principal
          </p>
          <nav class="space-y-2">
            <NuxtLink
              v-for="item in operationItems"
              :key="item.to"
              :to="item.to"
              :class="navItemClass(item.to)"
            >
              <UIcon :name="navIcon(item.to)" class="h-5 w-5 shrink-0" />
              <span class="truncate">{{ item.label }}</span>
            </NuxtLink>
          </nav>

          <template v-if="managementItems.length">
            <p
              class="mt-6 px-2 pb-2 text-[11px] font-extrabold uppercase tracking-widest text-slate-500"
            >
              Gestion
            </p>
            <nav class="space-y-2">
              <NuxtLink
                v-for="item in managementItems"
                :key="item.to"
                :to="item.to"
                :class="navItemClass(item.to)"
              >
                <UIcon :name="navIcon(item.to)" class="h-5 w-5 shrink-0" />
                <span class="truncate">{{ item.label }}</span>
              </NuxtLink>
            </nav>
          </template>
        </aside>
      </div>
    </transition>
  </div>
</template>
