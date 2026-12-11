<script setup lang="ts">
// Top bar: page title, sales shortcuts and the user menu.
const emit = defineEmits<{ 'open-menu': []; 'open-settings': [] }>()

const route = useRoute()
const navItems = useNavItems()

const activeNavItem = computed(() => navItems.value.find((item) => item.to === route.path))
const isSalesPage = computed(() => route.path === '/sales')
const headerTitle = computed(() =>
  isSalesPage.value ? 'Punto de Venta 🛒' : activeNavItem.value?.label || 'Dashboard',
)
const headerSubtitle = computed(() =>
  isSalesPage.value
    ? 'Crea nuevas órdenes y gestiona cobros.'
    : activeNavItem.value?.hint || 'Panel principal de operacion diaria',
)

const todayLabel = computed(() =>
  new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: '2-digit', month: 'short' }).format(new Date()),
)

const salesView = computed(() => {
  const raw = String(route.query.view || '').toLowerCase().trim()
  if (raw === 'checkout' || raw === 'pedidos') return 'checkout'
  if (raw === 'history' || raw === 'historial') return 'history'
  if (raw === 'reports' || raw === 'reportes') return 'reports'
  return 'pos'
})
const salesPrimaryCtaLabel = computed(() =>
  isSalesPage.value && salesView.value !== 'pos' ? 'Regresar a venta actual' : 'Nueva Venta',
)
const salesPrimaryCtaTo = { path: '/sales', query: { view: 'pos' } }
</script>

<template>
  <header class="ui-topbar relative z-10">
    <div class="min-w-0">
      <p
        v-if="!isSalesPage"
        class="text-[11px] font-extrabold uppercase tracking-widest text-slate-500"
      >
        {{ todayLabel }}
      </p>
      <h1 class="mt-0.5 truncate text-2xl font-black text-slate-800">
        {{ headerTitle }}
      </h1>
      <p class="truncate text-sm font-medium text-slate-500">
        {{ headerSubtitle }}
      </p>
    </div>

    <div class="flex items-center gap-3">
      <button
        class="ui-btn-secondary xl:hidden"
        @click="emit('open-menu')"
      >
        Menu
      </button>

      <div v-if="!isSalesPage" class="relative hidden md:block">
        <input
          type="text"
          placeholder="Buscar general..."
          class="ui-input w-64 pl-10"
        />
        <svg
          class="absolute left-3 top-3 h-5 w-5 text-gray-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
      </div>

      <NuxtLink
        v-if="isSalesPage"
        :to="{ path: '/sales', query: { view: 'history' } }"
        class="hidden h-12 px-7 ui-btn-secondary md:inline-flex"
      >
        Ver historial de ventas
      </NuxtLink>

      <NuxtLink
        v-if="isSalesPage"
        :to="{ path: '/sales', query: { view: 'checkout' } }"
        class="relative hidden h-12 w-12 items-center justify-center rounded-xl border border-gray-200 bg-white text-slate-400 shadow-xs transition-all hover:border-indigo-200 hover:text-indigo-600 md:inline-flex"
        title="Ver pedidos"
      >
        <svg
          class="h-6 w-6"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        <span
          class="absolute top-3 right-3 h-2 w-2 rounded-full border border-white bg-rose-500"
        />
      </NuxtLink>

      <button
        v-else
        class="relative hidden h-12 w-12 items-center justify-center rounded-xl border border-gray-200 bg-white text-slate-400 shadow-xs transition-all hover:border-indigo-200 hover:text-indigo-600 md:inline-flex"
      >
        <svg
          class="h-6 w-6"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        <span
          class="absolute top-3 right-3 h-2 w-2 rounded-full border border-white bg-rose-500"
        />
      </button>

      <NuxtLink
        :to="salesPrimaryCtaTo"
        class="hidden h-12 ui-btn sm:inline-flex"
      >
        <span class="text-lg leading-none">+</span>
        <span>{{ salesPrimaryCtaLabel }}</span>
      </NuxtLink>


      <LayoutUserMenu v-if="!isSalesPage" @open-settings="emit('open-settings')" />
    </div>
  </header>
</template>
