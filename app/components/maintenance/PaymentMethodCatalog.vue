<script setup lang="ts">
const props = defineProps<{ items: CatalogRow[]; loading: boolean; reload: () => Promise<void> }>()
const message = defineModel<string>('message', { required: true })
const { loading: saving, run } = useAsyncAction(message)

const newPaymentMethod = reactive({
  label: '',
  sort_order: 100
})

const addPaymentMethod = async () => {
  const label = String(newPaymentMethod.label || '').trim()
  const code = normalizeCode(label)

  if (!label || !code) {
    message.value = 'Ingresa un nombre válido para el método de pago.'
    return
  }

  await run(async () => {
    await $fetch('/api/maintenance/payment-method', {
      method: 'POST',
      body: {
        code,
        label,
        sort_order: Number(newPaymentMethod.sort_order || 100)
      }
    })

    newPaymentMethod.label = ''
    newPaymentMethod.sort_order = 100
    await props.reload()
  }, { success: `Método de pago creado: ${label}`, error: 'No se pudo crear el método de pago.' })
}

const savePaymentMethod = async (method: CatalogRow) => {
  if (!method.label.trim()) {
    message.value = 'El nombre del método de pago es obligatorio.'
    return
  }

  if (method.code === 'efectivo' && method.active === false) {
    message.value = 'Debes mantener activo al menos "efectivo".'
    return
  }

  await run(() => $fetch(`/api/maintenance/payment-method/${method.code}`, {
    method: 'PATCH',
    body: {
      label: method.label.trim(),
      active: method.active,
      sort_order: Number(method.sort_order || 100)
    }
  }), { success: `Método actualizado: ${method.label}`, error: 'No se pudo actualizar el método de pago.' })
}
</script>

<template>
  <section class="ui-card card-hover space-y-5">
    <div class="grid gap-3 sm:grid-cols-[1fr_180px_auto]">
      <div>
        <label class="ui-label">Nuevo método de pago</label>
        <input
          v-model="newPaymentMethod.label"
          class="ui-input"
          type="text"
          placeholder="Ej: Crédito, POS, depósito"
        />
      </div>
      <div>
        <label class="ui-label">Orden</label>
        <input
          v-model.number="newPaymentMethod.sort_order"
          class="ui-input"
          type="number"
          min="1"
          step="1"
        />
      </div>
      <div class="flex items-end">
        <button class="ui-btn w-full sm:w-auto" :disabled="saving" @click="addPaymentMethod">
          {{ saving ? 'Guardando...' : 'Agregar método' }}
        </button>
      </div>
    </div>

    <div class="ui-table-wrap">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Nombre visible</th>
            <th>Orden</th>
            <th>Activo</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="method in items" :key="method.code">
            <td>
              <span class="inline-flex rounded-sm bg-slate-100 px-2 py-1 font-mono text-xs text-slate-500 border border-slate-200">{{ prettyCode(method.code) }}</span>
            </td>
            <td>
              <input v-model="method.label" class="ui-input w-56" type="text" />
            </td>
            <td>
              <input
                v-model.number="method.sort_order"
                class="ui-input w-24"
                type="number"
                min="1"
                step="1"
              />
            </td>
            <td>
              <label class="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  v-model="method.active"
                  type="checkbox"
                  class="h-4 w-4 rounded-sm border-slate-300"
                  :disabled="method.code === 'efectivo'"
                />
                {{ method.active ? 'Sí' : 'No' }}
              </label>
            </td>
            <td>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="savePaymentMethod(method)">
                Guardar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="!items.length && !loading" class="ui-empty-state">
      No hay métodos de pago configurados.
    </p>
  </section>
</template>
