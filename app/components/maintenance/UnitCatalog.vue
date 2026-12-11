<script setup lang="ts">
const props = defineProps<{ items: Omit<CatalogRow, 'sort_order'>[]; loading: boolean; reload: () => Promise<void> }>()
const message = defineModel<string>('message', { required: true })
const { loading: saving, run } = useAsyncAction(message)

const newUnit = reactive({
  label: ''
})

const addUnit = async () => {
  const label = String(newUnit.label || '').trim()
  const code = normalizeCode(label)

  if (!label || !code) {
    message.value = 'Ingresa un nombre válido para la unidad.'
    return
  }

  await run(async () => {
    await $fetch('/api/maintenance/unit', {
      method: 'POST',
      body: { code, label }
    })

    newUnit.label = ''
    await props.reload()
  }, { success: `Unidad creada: ${label}`, error: 'No se pudo crear la unidad.' })
}

const saveUnit = async (unit: Omit<CatalogRow, 'sort_order'>) => {
  if (!unit.label.trim()) {
    message.value = 'El nombre de la unidad es obligatorio.'
    return
  }

  if (unit.code === 'unidad' && unit.active === false) {
    message.value = 'La unidad base "unidad" no se puede desactivar.'
    return
  }

  await run(() => $fetch(`/api/maintenance/unit/${unit.code}`, {
    method: 'PATCH',
    body: {
      label: unit.label.trim(),
      active: unit.active
    }
  }), { success: `Unidad actualizada: ${unit.label}`, error: 'No se pudo actualizar la unidad.' })
}
</script>

<template>
  <section class="ui-card card-hover space-y-5">
    <div class="grid gap-3 sm:grid-cols-[1fr_auto]">
      <div>
        <label class="ui-label">Nueva unidad</label>
        <input
          v-model="newUnit.label"
          class="ui-input"
          type="text"
          placeholder="Ej: Rollo, paquete, estuche"
        />
      </div>
      <div class="flex items-end">
        <button class="ui-btn w-full sm:w-auto" :disabled="saving" @click="addUnit">
          {{ saving ? 'Guardando...' : 'Agregar unidad' }}
        </button>
      </div>
    </div>

    <div class="ui-table-wrap">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Nombre visible</th>
            <th>Activo</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="unit in items" :key="unit.code">
            <td>
              <span class="inline-flex rounded-sm bg-slate-100 px-2 py-1 font-mono text-xs text-slate-500 border border-slate-200">{{ prettyCode(unit.code) }}</span>
            </td>
            <td>
              <input v-model="unit.label" class="ui-input w-56" type="text" />
            </td>
            <td>
              <label class="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  v-model="unit.active"
                  type="checkbox"
                  class="h-4 w-4 rounded-sm border-slate-300"
                  :disabled="unit.code === 'unidad'"
                />
                {{ unit.active ? 'Sí' : 'No' }}
              </label>
            </td>
            <td>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="saveUnit(unit)">
                Guardar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="!items.length && !loading" class="ui-empty-state">
      No hay unidades configuradas.
    </p>
  </section>
</template>
