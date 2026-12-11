<script setup lang="ts">
definePageMeta({ permission: 'settings.manage' })

const { loading, message, run } = useAsyncAction()
const activeTab = ref<'units' | 'payments' | 'customer_groups' | 'categories'>('units')

const units = ref<Array<Omit<CatalogRow, 'sort_order'>>>([])
const paymentMethods = ref<CatalogRow[]>([])
const customerGroups = ref<CatalogRow[]>([])
const categories = ref<CatalogRow[]>([])

const loadData = async () => {
  await run(async () => {
    const data = await $fetch<{
      units: any[]
      paymentMethods: any[]
      customerGroups: any[]
      categories: any[]
    }>('/api/maintenance')

    units.value = (data.units || []).map((item) => ({
      code: String(item.code || ''),
      label: String(item.label || ''),
      active: item.active !== false
    }))

    paymentMethods.value = (data.paymentMethods || []).map((item) => ({
      code: String(item.code || ''),
      label: String(item.label || ''),
      active: item.active !== false,
      sort_order: Number(item.sort_order || 100)
    }))

    customerGroups.value = (data.customerGroups || []).map((item) => ({
      code: String(item.code || ''),
      label: String(item.label || ''),
      active: item.active !== false,
      sort_order: Number(item.sort_order || 100)
    }))

    categories.value = (data.categories || []).map((item) => ({
      code: String(item.code || ''),
      label: String(item.name || item.label || ''),
      active: item.active !== false,
      sort_order: Number(item.sort_order || 100)
    }))
  }, { error: 'No se pudieron cargar las variables globales.' })
}

onMounted(loadData)
</script>

<template>
  <div class="space-y-6">
    <section class="ui-card card-hover">
      <h2 class="ui-heading">Mantenimiento</h2>
      <p class="ui-subtitle">Administra variables globales del sistema: unidades, categorías, métodos de pago y catálogos de operación.</p>

      <div class="mt-5 flex flex-wrap gap-2">
        <button
          class="rounded-xl px-4 py-2 text-sm font-bold transition-all"
          :class="activeTab === 'units' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'border border-gray-200 bg-white text-slate-600 shadow-xs hover:bg-gray-50'"
          @click="activeTab = 'units'"
        >
          Unidades globales
        </button>
        <button
          class="rounded-xl px-4 py-2 text-sm font-bold transition-all"
          :class="activeTab === 'customer_groups' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'border border-gray-200 bg-white text-slate-600 shadow-xs hover:bg-gray-50'"
          @click="activeTab = 'customer_groups'"
        >
          Tipos de cliente
        </button>
        <button
          class="rounded-xl px-4 py-2 text-sm font-bold transition-all"
          :class="activeTab === 'payments' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'border border-gray-200 bg-white text-slate-600 shadow-xs hover:bg-gray-50'"
          @click="activeTab = 'payments'"
        >
          Métodos de pago
        </button>
        <button
          class="rounded-xl px-4 py-2 text-sm font-bold transition-all"
          :class="activeTab === 'categories' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'border border-gray-200 bg-white text-slate-600 shadow-xs hover:bg-gray-50'"
          @click="activeTab = 'categories'"
        >
          Categorías de producto
        </button>
      </div>

      <div
        v-if="message"
        class="mt-4"
        :class="message.toLowerCase().includes('no se') ? 'ui-alert-error' : 'ui-alert'"
      >
        {{ message }}
      </div>
    </section>

    <MaintenanceUnitCatalog v-if="activeTab === 'units'" v-model:message="message" :items="units" :loading="loading" :reload="loadData" />
    <MaintenancePaymentMethodCatalog v-if="activeTab === 'payments'" v-model:message="message" :items="paymentMethods" :loading="loading" :reload="loadData" />
    <MaintenanceCustomerGroupCatalog v-if="activeTab === 'customer_groups'" v-model:message="message" :items="customerGroups" :loading="loading" :reload="loadData" />
    <MaintenanceCategoryCatalog v-if="activeTab === 'categories'" v-model:message="message" :items="categories" :loading="loading" :reload="loadData" />
  </div>
</template>
