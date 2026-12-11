<script setup lang="ts">
const {
  HIGH_DIFF_THRESHOLD, CUSTOM_REASON, REASON_PRESETS, normalizeUnits, canManage, products, query, onlyLowStock, onlyChanges,
  message, loading, saving, session, summary, filteredProducts, getDraft, markTouched, syncReason, sanitizeDraftUnits,
  applyDamagedChange, systemStock, finalSellableStock, stockDelta, requiresReconfirm, hasRowChanges, applyAdjustment, applySelectedAdjustments,
  resetAllDrafts
} = useInventoryCountContext()
</script>

<template>
  <section class="ui-card">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 class="ui-heading">Conteo físico y ajuste de inventario</h2>
        <p class="ui-subtitle">
          Cuando la diferencia sea mayor o igual a {{ HIGH_DIFF_THRESHOLD }}, marca “Reconfirmado” antes de aplicar.
        </p>
      </div>

      <div class="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:gap-3">
        <button class="ui-btn-secondary w-full sm:w-auto" @click="resetAllDrafts">Reiniciar cambios</button>
        <button v-if="canManage" class="ui-btn w-full sm:w-auto" :disabled="saving || !summary.changedRows || !session" @click="applySelectedAdjustments">
          {{ saving ? 'Aplicando...' : `Aplicar ajustes (${summary.changedRows})` }}
        </button>
      </div>
    </div>

    <div class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <input
        v-model="query"
        type="text"
        class="ui-input sm:col-span-2 lg:col-span-1"
        placeholder="Buscar por código, nombre o marca"
      />

      <label class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
        <input v-model="onlyLowStock" type="checkbox" class="h-4 w-4 rounded-sm border-slate-300" />
        Solo stock bajo
      </label>

      <label class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
        <input v-model="onlyChanges" type="checkbox" class="h-4 w-4 rounded-sm border-slate-300" />
        Solo cambios
      </label>
    </div>

    <div class="mt-4 flex flex-wrap items-center gap-2 text-xs">
      <span class="inventory-chip">
        Mostrando {{ filteredProducts.length }} de {{ products.length }}
      </span>
      <span class="inventory-chip inventory-chip-pending">
        Pendientes: {{ summary.changedRows }}
      </span>
      <span class="inventory-chip" :class="session ? 'inventory-chip-session-open' : 'inventory-chip-session-closed'">
        {{ session ? `Sesion: ${session.code}` : 'Sin sesion abierta' }}
      </span>
    </div>

    <div v-if="summary.needsReconfirm > 0" class="ui-alert-error mt-4">
      Hay {{ summary.needsReconfirm }} productos con diferencia alta sin reconfirmar.
    </div>

    <div v-if="!session" class="ui-alert mt-4">
      Inicia una sesión de conteo para habilitar la edición de inventario.
    </div>

    <div v-if="message" class="ui-alert mt-4">{{ message }}</div>

    <div class="mt-5 grid gap-3 md:grid-cols-2 xl:hidden">
      <InventoryCountCard v-for="product in filteredProducts" :key="`card-${product.id}`" :product="product" />
    </div>

    <div class="ui-table-wrap mt-5 hidden xl:block">
      <table class="ui-table min-w-[1440px]">
        <thead class="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:whitespace-nowrap">
          <tr>
            <th>Código</th>
            <th>Producto</th>
            <th>Marca</th>
            <th>Stock sistema</th>
            <th>Contado</th>
            <th>No vendible</th>
            <th>Stock final</th>
            <th>Ajuste</th>
            <th>Motivo</th>
            <th>Reconfirmado</th>
            <th>Activo</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="product in filteredProducts" :key="product.id">
            <td>{{ product.sku || '-' }}</td>
            <td class="min-w-[260px]">
              <p class="font-semibold text-slate-800">{{ product.name }}</p>
              <p class="text-xs text-slate-400">Unidad: {{ product.unit || 'unidad' }}</p>
            </td>
            <td>{{ product.brand || '-' }}</td>
            <td>
              <span class="ui-pill" :class="systemStock(product) <= normalizeUnits(product.min_stock) ? 'ui-pill-low' : ''">
                {{ systemStock(product) }}
              </span>
            </td>
            <td>
              <input
                v-model.number="getDraft(product).counted"
                type="number"
                min="0"
                step="1"
                class="ui-input w-24"
                inputmode="numeric"
                :disabled="!session"
                @input="sanitizeDraftUnits(product, 'counted')"
                @change="sanitizeDraftUnits(product, 'counted')"
              />
            </td>
            <td>
              <input
                v-model.number="getDraft(product).damaged"
                type="number"
                min="0"
                step="1"
                class="ui-input w-24"
                inputmode="numeric"
                :disabled="!session"
                @input="applyDamagedChange(product)"
                @change="applyDamagedChange(product)"
              />
            </td>
            <td class="font-semibold">{{ finalSellableStock(product) }}</td>
            <td>
              <span
                class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold"
                :class="stockDelta(product) < 0 ? 'bg-rose-100 text-rose-500' : stockDelta(product) > 0 ? 'bg-emerald-100 text-emerald-500' : 'bg-slate-100 text-slate-600'"
              >
                {{ stockDelta(product) > 0 ? '+' : '' }}{{ stockDelta(product) }}
              </span>
            </td>
            <td>
              <div class="space-y-2">
                <select
                  v-model="getDraft(product).reasonSelection"
                  class="ui-select w-52"
                  :disabled="!session"
                  @change="syncReason(product)"
                >
                  <option value="">Seleccionar</option>
                  <option v-for="reason in REASON_PRESETS" :key="reason" :value="reason">{{ reason }}</option>
                  <option :value="CUSTOM_REASON">Otro motivo</option>
                </select>
                <input
                  v-if="getDraft(product).reasonSelection === CUSTOM_REASON"
                  v-model="getDraft(product).customReason"
                  type="text"
                  class="ui-input w-52"
                  placeholder="Escribe motivo"
                  :disabled="!session"
                  @input="syncReason(product)"
                />
              </div>
            </td>
            <td>
              <label class="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  v-model="getDraft(product).reconfirm"
                  type="checkbox"
                  class="h-4 w-4 rounded-sm border-slate-300"
                  :disabled="!session || !requiresReconfirm(product)"
                  @change="markTouched(product)"
                />
                {{ requiresReconfirm(product) ? 'Sí' : '-' }}
              </label>
            </td>
            <td>
              <label class="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  v-model="getDraft(product).deactivate"
                  type="checkbox"
                  class="h-4 w-4 rounded-sm border-slate-300"
                  :disabled="!session"
                  @change="markTouched(product)"
                />
                No vender
              </label>
            </td>
            <td>
              <button
                v-if="canManage"
                class="ui-btn-secondary px-3 py-2"
                :disabled="saving || !session || !hasRowChanges(product)"
                @click="applyAdjustment(product)"
              >
                Aplicar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="!filteredProducts.length && !loading" class="ui-empty-state mt-4">
      No hay productos para el filtro aplicado.
    </p>
  </section>
</template>

<style scoped>
.inventory-chip {
  border: 1px solid #e2e8f0;
  border-radius: 9999px;
  background: #f8fafc;
  color: #475569;
  display: inline-flex;
  align-items: center;
  font-weight: 600;
  line-height: 1;
  padding: 0.45rem 0.7rem;
}

.inventory-chip-pending {
  border-color: #c7d2fe;
  background: #eef2ff;
  color: #4338ca;
}

.inventory-chip-session-open {
  border-color: #a7f3d0;
  background: #ecfdf5;
  color: #047857;
}

.inventory-chip-session-closed {
  border-color: #fecaca;
  background: #fff1f2;
  color: #be123c;
}
</style>
