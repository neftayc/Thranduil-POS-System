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
  '/': 'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z',
  '/inventory': 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m-8-14l8 4m-8-4v10l8 4m0-10V3',
  '/sales': 'M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z',
  '/utiles': 'M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9zM9 9h6',
  '/stock-ai': 'M9 17v-6m3 6V7m3 10V4m-7 16h8a2 2 0 002-2V6a2 2 0 00-2-2h-8a2 2 0 00-2 2v12a2 2 0 002 2z',
  '/combos': 'M3 7h18M5 7l1 12h12l1-12M9 11h6M10 15h4M9 7V5a3 3 0 016 0v2',
  '/customers': 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z',
  '/school-lists': 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  '/product-profitability': 'M3 3v18h18M7 15l3-3 3 2 4-5',
  '/financial-summary': 'M4 19h16M6 16V8m4 8V5m4 11v-6m4 6V9',
  '/executive-profitability': 'M4 19h16M6 17V9m4 8V7m4 10V5m4 12v-6',
}
const DEFAULT_NAV_ICON =
  'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'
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
        <svg
          class="h-4 w-4"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            :d="sidebarCollapsed ? 'M9 5l7 7-7 7' : 'M15 19l-7-7 7-7'"
          />
        </svg>
      </button>

      <div
        class="h-24 flex items-center"
        :class="sidebarCollapsed ? 'justify-center px-3' : 'px-8'"
      >
        <div class="flex items-center gap-3">
          <div
            class="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-lg shadow-indigo-900/50"
          >
            <svg
              class="h-6 w-6 text-white"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2.5"
                d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
              />
            </svg>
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
          <svg
            class="h-5 w-5 shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              :d="navIcon(item.to)"
            />
          </svg>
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
            <svg
              class="h-5 w-5 shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                :d="navIcon(item.to)"
              />
            </svg>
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
          <svg
            class="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 15.5A3.5 3.5 0 1012 8.5a3.5 3.5 0 000 7z"
            />
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06A1.7 1.7 0 0015 19.4a1.7 1.7 0 00-1 .6 1.7 1.7 0 00-.4 1.06V21a2 2 0 11-4 0v-.09a1.7 1.7 0 00-.4-1.06 1.7 1.7 0 00-1-.6 1.7 1.7 0 00-1.87.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.7 1.7 0 004.6 15a1.7 1.7 0 00-.6-1 1.7 1.7 0 00-1.06-.4H2.9a2 2 0 110-4h.09a1.7 1.7 0 001.06-.4 1.7 1.7 0 00.6-1 1.7 1.7 0 00-.34-1.87l-.06-.06a2 2 0 112.83-2.83l.06.06A1.7 1.7 0 009 4.6c.37 0 .73-.13 1-.37A1.7 1.7 0 0010.4 3.2V3.1a2 2 0 114 0v.09c0 .4.14.78.4 1.06.27.24.63.37 1 .37a1.7 1.7 0 001.87-.34l.06-.06a2 2 0 112.83 2.83l-.06.06A1.7 1.7 0 0019.4 9c0 .37.13.73.37 1 .28.26.66.4 1.06.4h.09a2 2 0 110 4h-.09c-.4 0-.78.14-1.06.4-.24.27-.37.63-.37 1z"
            />
          </svg>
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
              <svg
                class="h-5 w-5 shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  :d="navIcon(item.to)"
                />
              </svg>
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
                <svg
                  class="h-5 w-5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    :d="navIcon(item.to)"
                  />
                </svg>
                <span class="truncate">{{ item.label }}</span>
              </NuxtLink>
            </nav>
          </template>
        </aside>
      </div>
    </transition>
  </div>
</template>
