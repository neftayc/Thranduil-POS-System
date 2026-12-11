<script setup lang="ts">
const props = defineProps<{ items: CatalogRow[]; loading: boolean; reload: () => Promise<void> }>()
const message = defineModel<string>('message', { required: true })
const { loading: saving, run } = useAsyncAction(message)

const newCustomerGroup = reactive({
  label: '',
  sort_order: 100
})

const addCustomerGroup = async () => {
  const label = String(newCustomerGroup.label || '').trim()
  const code = normalizeCode(label)

  if (!label || !code) {
    message.value = 'Ingresa un nombre válido para el tipo de cliente.'
    return
  }

  await run(async () => {
    await $fetch('/api/maintenance/customer-group', {
      method: 'POST',
      body: {
        code,
        label,
        sort_order: Number(newCustomerGroup.sort_order || 100)
      }
    })

    newCustomerGroup.label = ''
    newCustomerGroup.sort_order = 100
    await props.reload()
  }, { success: `Tipo de cliente creado: ${label}`, error: 'No se pudo crear el tipo de cliente.' })
}

const saveCustomerGroup = async (group: CatalogRow) => {
  if (!group.label.trim()) {
    message.value = 'El nombre del tipo de cliente es obligatorio.'
    return
  }

  if (group.code === 'minorista' && group.active === false) {
    message.value = 'Debes mantener activo al menos "minorista".'
    return
  }

  await run(() => $fetch(`/api/maintenance/customer-group/${group.code}`, {
    method: 'PATCH',
    body: {
      label: group.label.trim(),
      active: group.active,
      sort_order: Number(group.sort_order || 100)
    }
  }), { success: `Tipo de cliente actualizado: ${group.label}`, error: 'No se pudo actualizar el tipo de cliente.' })
}
</script>

<template>
  <section class="ui-card card-hover space-y-5">
    <div class="grid gap-3 sm:grid-cols-[1fr_180px_auto]">
      <div>
        <label class="ui-label">Nuevo tipo de cliente</label>
        <input
          v-model="newCustomerGroup.label"
          class="ui-input"
          type="text"
          placeholder="Ej: Distribuidor, Colegio"
        />
      </div>
      <div>
        <label class="ui-label">Orden</label>
        <input
          v-model.number="newCustomerGroup.sort_order"
          class="ui-input"
          type="number"
          min="1"
          step="1"
        />
      </div>
      <div class="flex items-end">
        <button class="ui-btn w-full sm:w-auto" :disabled="saving" @click="addCustomerGroup">
          {{ saving ? 'Guardando...' : 'Agregar tipo' }}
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
          <tr v-for="group in items" :key="group.code">
            <td>
              <span class="inline-flex rounded-sm bg-slate-100 px-2 py-1 font-mono text-xs text-slate-500 border border-slate-200">{{ prettyCode(group.code) }}</span>
            </td>
            <td>
              <input v-model="group.label" class="ui-input w-56" type="text" />
            </td>
            <td>
              <input
                v-model.number="group.sort_order"
                class="ui-input w-24"
                type="number"
                min="1"
                step="1"
              />
            </td>
            <td>
              <label class="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  v-model="group.active"
                  type="checkbox"
                  class="h-4 w-4 rounded-sm border-slate-300"
                  :disabled="group.code === 'minorista'"
                />
                {{ group.active ? 'Sí' : 'No' }}
              </label>
            </td>
            <td>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="saveCustomerGroup(group)">
                Guardar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="!items.length && !loading" class="ui-empty-state">
      No hay tipos de cliente configurados.
    </p>
  </section>
</template>
