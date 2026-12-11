<script setup lang="ts">
const { form, unitLabel, conversionOptions, addConversionRow, removeConversionRow } =
  useProductsContext();
</script>

<template>
  <div class="ui-subcard">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="text-sm font-semibold text-slate-800">
          Presentaciones y conversiones
        </p>
        <p class="text-xs text-slate-400">
          Unidad base:
          <span class="font-semibold text-indigo-600">{{
            unitLabel(form.unit || "unidad")
          }}</span>
        </p>
      </div>
      <button
        type="button"
        class="ui-btn-secondary px-3 py-2"
        @click="addConversionRow"
      >
        Añadir presentación
      </button>
    </div>

    <div v-if="form.unit_conversions.length" class="mt-4 space-y-3">
      <div
        v-for="(row, index) in form.unit_conversions"
        :key="index"
        class="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1fr_180px_auto]"
      >
        <div>
          <label class="ui-label">Unidad comercial</label>
          <select v-model="row.unit_name" class="ui-select">
            <option value="">Seleccionar</option>
            <option
              v-for="option in conversionOptions(row.unit_name)"
              :key="option.code"
              :value="option.code"
            >
              {{ option.label }}
            </option>
          </select>
        </div>
        <div>
          <label class="ui-label">Factor a base</label>
          <input
            v-model.number="row.factor_to_base"
            class="ui-input"
            type="number"
            min="0.0001"
            step="0.0001"
          />
        </div>
        <div class="flex items-end">
          <button
            type="button"
            class="ui-btn-secondary w-full px-3 py-2"
            @click="removeConversionRow(index)"
          >
            Quitar
          </button>
        </div>
      </div>
    </div>

    <p v-else class="mt-4 text-xs text-slate-400">
      Sin presentaciones adicionales. Ejemplo sugerido:
      <code>caja = 12</code>.
    </p>
  </div>
</template>
