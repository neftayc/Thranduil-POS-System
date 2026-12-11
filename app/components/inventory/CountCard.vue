<script setup lang="ts">
defineProps<{ product: any }>()

const {
  CUSTOM_REASON, REASON_PRESETS, normalizeUnits, canManage, saving, session, getDraft, markTouched, syncReason,
  sanitizeDraftUnits, applyDamagedChange, systemStock, finalSellableStock, stockDelta, requiresReconfirm, hasRowChanges,
  applyAdjustment
} = useInventoryCountContext()
</script>

<template>
  <article class="inventory-mobile-card space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-xs">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ product.sku || '-' }}</p>
        <p class="text-sm font-semibold leading-snug text-slate-800">{{ product.name }}</p>
        <p class="text-xs text-slate-400">Marca: {{ product.brand || '-' }}</p>
        <p class="text-xs text-slate-400">Unidad: {{ product.unit || 'unidad' }}</p>
      </div>
      <div class="flex shrink-0 flex-col items-end gap-2">
        <span class="ui-pill" :class="systemStock(product) <= normalizeUnits(product.min_stock) ? 'ui-pill-low' : ''">
          Stock: {{ systemStock(product) }}
        </span>
        <span
          v-if="hasRowChanges(product)"
          class="inline-flex rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-600"
        >
          Cambio pendiente
        </span>
      </div>
    </div>

    <div class="grid gap-2 sm:grid-cols-2">
      <label class="text-xs text-slate-400">
        Contado
        <input
          v-model.number="getDraft(product).counted"
          type="number"
          min="0"
          step="1"
          class="ui-input mt-1 w-full"
          inputmode="numeric"
          :disabled="!session"
          @input="sanitizeDraftUnits(product, 'counted')"
          @change="sanitizeDraftUnits(product, 'counted')"
        />
      </label>
      <label class="text-xs text-slate-400">
        No vendible
        <input
          v-model.number="getDraft(product).damaged"
          type="number"
          min="0"
          step="1"
          class="ui-input mt-1 w-full"
          inputmode="numeric"
          :disabled="!session"
          @input="applyDamagedChange(product)"
          @change="applyDamagedChange(product)"
        />
      </label>
    </div>

    <div class="grid gap-2 sm:grid-cols-3">
      <div class="rounded-xl border border-gray-100 bg-white px-3 py-2">
        <p class="text-xs uppercase tracking-wide text-slate-500">Stock sistema</p>
        <p class="mt-1 text-sm font-semibold text-slate-800">{{ systemStock(product) }}</p>
      </div>
      <div class="rounded-xl border border-gray-100 bg-white px-3 py-2">
        <p class="text-xs uppercase tracking-wide text-slate-500">Stock final</p>
        <p class="mt-1 text-sm font-semibold text-slate-800">{{ finalSellableStock(product) }}</p>
      </div>
      <div class="rounded-xl border border-gray-100 bg-white px-3 py-2">
        <p class="text-xs uppercase tracking-wide text-slate-500">Ajuste</p>
        <p class="mt-1 text-sm font-semibold">
          <span
            class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold"
            :class="stockDelta(product) < 0 ? 'bg-rose-100 text-rose-500' : stockDelta(product) > 0 ? 'bg-emerald-100 text-emerald-500' : 'bg-slate-100 text-slate-600'"
          >
            {{ stockDelta(product) > 0 ? '+' : '' }}{{ stockDelta(product) }}
          </span>
        </p>
      </div>
      <div class="rounded-xl border border-gray-100 bg-white px-3 py-2">
        <p class="text-xs uppercase tracking-wide text-slate-500">Stock mínimo</p>
        <p class="mt-1 text-sm font-semibold text-slate-800">{{ normalizeUnits(product.min_stock) }}</p>
      </div>
    </div>

    <div
      v-if="requiresReconfirm(product) && !getDraft(product).reconfirm"
      class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600"
    >
      Diferencia alta: marca reconfirmado antes de aplicar.
    </div>

    <div class="space-y-2">
      <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Motivo</p>
      <select
        v-model="getDraft(product).reasonSelection"
        class="ui-select w-full"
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
        class="ui-input w-full"
        placeholder="Escribe motivo"
        :disabled="!session"
        @input="syncReason(product)"
      />
    </div>

    <div class="grid gap-2 sm:grid-cols-2">
      <label class="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-slate-600">
        <input
          v-model="getDraft(product).reconfirm"
          type="checkbox"
          class="h-4 w-4 rounded-sm border-slate-300"
          :disabled="!session || !requiresReconfirm(product)"
          @change="markTouched(product)"
        />
        {{ requiresReconfirm(product) ? 'Reconfirmado' : 'No aplica reconteo' }}
      </label>
      <label class="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-slate-600">
        <input
          v-model="getDraft(product).deactivate"
          type="checkbox"
          class="h-4 w-4 rounded-sm border-slate-300"
          :disabled="!session"
          @change="markTouched(product)"
        />
        No vender
      </label>
    </div>

    <button
      v-if="canManage"
      class="ui-btn-secondary w-full"
      :disabled="saving || !session || !hasRowChanges(product)"
      @click="applyAdjustment(product)"
    >
      Aplicar ajuste
    </button>
  </article>
</template>

<style scoped>
.inventory-mobile-card {
  border-color: #e2e8f0;
}
</style>
