<script setup lang="ts">
const props = defineProps<{ items: CatalogRow[]; loading: boolean; reload: () => Promise<void> }>()
const message = defineModel<string>('message', { required: true })
const { loading: saving, run } = useAsyncAction(message)

const newCategory = reactive({
  label: '',
  sort_order: 100
})

const addCategory = async () => {
  const label = String(newCategory.label || '').trim()
  const code = normalizeCode(label)

  if (!label || !code) {
    message.value = 'Ingresa un nombre válido para la categoría.'
    return
  }

  await run(async () => {
    await $fetch('/api/maintenance/category', {
      method: 'POST',
      body: {
        code,
        label,
        sort_order: Number(newCategory.sort_order || 100)
      }
    })

    newCategory.label = ''
    newCategory.sort_order = 100
    await props.reload()
  }, { success: `Categoría creada: ${label}`, error: 'No se pudo crear la categoría.' })
}

const saveCategory = async (category: CatalogRow) => {
  if (!category.label.trim()) {
    message.value = 'El nombre de la categoría es obligatorio.'
    return
  }

  await run(() => $fetch(`/api/maintenance/category/${category.code}`, {
    method: 'PATCH',
    body: {
      label: category.label.trim(),
      active: category.active,
      sort_order: Number(category.sort_order || 100)
    }
  }), { success: `Categoría actualizada: ${category.label}`, error: 'No se pudo actualizar la categoría.' })
}
</script>

<template>
  <section class="ui-card card-hover space-y-5">
    <div class="grid gap-3 sm:grid-cols-[1fr_180px_auto]">
      <div>
        <label class="ui-label">Nueva categoría</label>
        <input
          v-model="newCategory.label"
          class="ui-input"
          type="text"
          placeholder="Ej: Higiene personal, Librería fina"
        />
      </div>
      <div>
        <label class="ui-label">Orden</label>
        <input
          v-model.number="newCategory.sort_order"
          class="ui-input"
          type="number"
          min="1"
          step="1"
        />
      </div>
      <div class="flex items-end">
        <button class="ui-btn w-full sm:w-auto" :disabled="saving" @click="addCategory">
          {{ saving ? 'Guardando...' : 'Agregar categoría' }}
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
          <tr v-for="category in items" :key="category.code">
            <td>
              <span class="inline-flex rounded-sm bg-slate-100 px-2 py-1 font-mono text-xs text-slate-500 border border-slate-200">{{ prettyCode(category.code) }}</span>
            </td>
            <td>
              <input v-model="category.label" class="ui-input w-56" type="text" />
            </td>
            <td>
              <input
                v-model.number="category.sort_order"
                class="ui-input w-24"
                type="number"
                min="1"
                step="1"
              />
            </td>
            <td>
              <label class="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  v-model="category.active"
                  type="checkbox"
                  class="h-4 w-4 rounded-sm border-slate-300"
                />
                {{ category.active ? 'Sí' : 'No' }}
              </label>
            </td>
            <td>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="saveCategory(category)">
                Guardar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="!items.length && !loading" class="ui-empty-state">
      No hay categorías configuradas.
    </p>
  </section>
</template>
