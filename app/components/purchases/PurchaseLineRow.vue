<script setup lang="ts">
const props = defineProps<{ index: number }>();
const { items, products, getUomOptions, onSelectProduct, onChangeUnit, removeLine } = usePurchasesContext();
const item = computed(() => items.value[props.index]);
</script>

<template>
  <tr>
    <td>
      <select
        v-model="item.product_id"
        class="ui-select w-full"
        @change="onSelectProduct(item)"
      >
        <option value="">Buscar producto...</option>
        <option
          v-for="product in products"
          :key="product.id"
          :value="product.id"
        >
          {{ product.name }}
        </option>
      </select>
    </td>
    <td>
      <input
        v-model.number="item.qty"
        class="ui-input w-full px-3 py-1 text-center font-mono"
        type="number"
        step="0.01"
        min="0"
      />
    </td>
    <td>
      <select
        v-model="item.unit_name"
        class="ui-select w-full"
        :disabled="!item.product_id"
        @change="onChangeUnit(item)"
      >
        <option value="">Seleccionar</option>
        <option
          v-for="option in getUomOptions(item.product_id)"
          :key="`${item.product_id}-${option.unit_name}`"
          :value="option.unit_name"
        >
          {{ option.label }}{{ option.configured ? "" : " (sin factor)" }}
        </option>
      </select>
    </td>
    <td>
      <div class="relative">
        <span class="absolute left-3 top-1.5 text-slate-500 text-xs"
          >S/</span
        >
        <input
          v-model.number="item.cost_unit"
          class="ui-input w-full pl-8 pr-3 py-1 text-right font-mono"
          type="number"
          step="0.0001"
          min="0"
        />
      </div>
    </td>
    <td class="text-right font-mono font-semibold text-indigo-600">
      {{ formatMoney((
          Number(item.qty || 0) * Number(item.cost_unit || 0)
        )) }}
    </td>
    <td class="text-center">
      <button
        class="text-slate-500 hover:text-rose-600 transition-colors p-1"
        @click="removeLine(index)"
        title="Quitar línea"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
    </td>
  </tr>
</template>
