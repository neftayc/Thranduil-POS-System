<script setup lang="ts">
const { message, saving, customerGroups, wholesaleTiers, createRule, updateRule, removeRule } = usePricingRulesContext()

const newWholesale = reactive({
  customer_group: '',
  min_qty_base: 1,
  unit_price_base: 0,
  priority: 100,
  active: true
})

const addWholesaleTier = async () => {
  if (Number(newWholesale.min_qty_base || 0) <= 0) {
    message.value = 'La cantidad mínima debe ser mayor a 0.'
    return
  }
  await createRule('wholesale', {
    customer_group: newWholesale.customer_group || null,
    min_qty_base: Number(newWholesale.min_qty_base || 0),
    unit_price_base: Number(newWholesale.unit_price_base || 0),
    priority: Number(newWholesale.priority || 100),
    active: newWholesale.active
  }, () => {
    newWholesale.customer_group = ''
    newWholesale.min_qty_base = 1
    newWholesale.unit_price_base = 0
    newWholesale.priority = 100
    newWholesale.active = true
  }, { success: 'Escala mayorista creada.', error: 'No se pudo crear escala mayorista.' })
}

const saveWholesaleTier = (rule: any) =>
  updateRule('wholesale', rule.id, {
    customer_group: rule.customer_group || null,
    min_qty_base: Number(rule.min_qty_base || 0),
    unit_price_base: Number(rule.unit_price_base || 0),
    priority: Number(rule.priority || 100),
    active: rule.active
  }, { success: 'Escala mayorista actualizada.', error: 'No se pudo actualizar escala mayorista.' })

const removeWholesaleTier = (id: string) =>
  removeRule('wholesale', id, { success: 'Escala mayorista eliminada.', error: 'No se pudo eliminar escala mayorista.' })
</script>

<template>
  <section class="ui-card card-hover space-y-4">
    <h3 class="ui-heading">Escala Mayorista</h3>
    <div class="grid gap-3 lg:grid-cols-[1fr_180px_180px_130px_auto]">
      <select v-model="newWholesale.customer_group" class="ui-select">
        <option value="">Todos los clientes</option>
        <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
      </select>
      <input v-model.number="newWholesale.min_qty_base" class="ui-input" type="number" min="1" step="1" placeholder="Min base" />
      <input v-model.number="newWholesale.unit_price_base" class="ui-input" type="number" min="0" step="0.01" placeholder="Precio base" />
      <input v-model.number="newWholesale.priority" class="ui-input" type="number" min="1" step="1" placeholder="Prioridad" />
      <button class="ui-btn" :disabled="saving" @click="addWholesaleTier">Agregar</button>
    </div>

    <div class="ui-table-wrap">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Min base</th>
            <th>Precio base</th>
            <th>Prioridad</th>
            <th>Activo</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="rule in wholesaleTiers" :key="rule.id">
            <td>
              <select v-model="rule.customer_group" class="ui-select w-44">
                <option :value="null">Todos</option>
                <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
              </select>
            </td>
            <td><input v-model.number="rule.min_qty_base" class="ui-input w-24" type="number" min="1" step="1" /></td>
            <td><input v-model.number="rule.unit_price_base" class="ui-input w-28" type="number" min="0" step="0.01" /></td>
            <td><input v-model.number="rule.priority" class="ui-input w-24" type="number" min="1" step="1" /></td>
            <td><input v-model="rule.active" type="checkbox" class="h-4 w-4 rounded-sm border-slate-300" /></td>
            <td class="flex gap-2">
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="saveWholesaleTier(rule)">Guardar</button>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="removeWholesaleTier(rule.id)">Eliminar</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
