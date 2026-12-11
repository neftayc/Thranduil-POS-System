<script setup lang="ts">
const { saving, customerGroups, customerGroupPrices, createRule, updateRule, removeRule } = usePricingRulesContext()

const newCustomerGroupPrice = reactive({
  customer_group: '',
  unit_price_base: 0,
  priority: 100,
  active: true
})

const addCustomerGroupPrice = () =>
  createRule('customer-group-price', {
    customer_group: newCustomerGroupPrice.customer_group || null,
    unit_price_base: Number(newCustomerGroupPrice.unit_price_base || 0),
    priority: Number(newCustomerGroupPrice.priority || 100),
    active: newCustomerGroupPrice.active
  }, () => {
    newCustomerGroupPrice.customer_group = ''
    newCustomerGroupPrice.unit_price_base = 0
    newCustomerGroupPrice.priority = 100
    newCustomerGroupPrice.active = true
  }, { success: 'Precio por tipo de cliente creado.', error: 'No se pudo crear precio por tipo de cliente.' })

const saveCustomerGroupPrice = (rule: any) =>
  updateRule('customer-group-price', rule.id, {
    customer_group: rule.customer_group || null,
    unit_price_base: Number(rule.unit_price_base || 0),
    priority: Number(rule.priority || 100),
    active: rule.active
  }, { success: 'Precio por tipo de cliente actualizado.', error: 'No se pudo actualizar precio por tipo de cliente.' })

const removeCustomerGroupPrice = (id: string) =>
  removeRule('customer-group-price', id, {
    success: 'Precio por tipo de cliente eliminado.',
    error: 'No se pudo eliminar precio por tipo de cliente.'
  })
</script>

<template>
  <section class="ui-card card-hover space-y-4">
    <h3 class="ui-heading">Precio Por Tipo de Cliente</h3>
    <div class="grid gap-3 lg:grid-cols-[1fr_180px_130px_auto]">
      <select v-model="newCustomerGroupPrice.customer_group" class="ui-select">
        <option value="">Todos los clientes</option>
        <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
      </select>
      <input v-model.number="newCustomerGroupPrice.unit_price_base" class="ui-input" type="number" min="0" step="0.01" placeholder="Precio base" />
      <input v-model.number="newCustomerGroupPrice.priority" class="ui-input" type="number" min="1" step="1" placeholder="Prioridad" />
      <button class="ui-btn" :disabled="saving" @click="addCustomerGroupPrice">Agregar</button>
    </div>

    <div class="ui-table-wrap">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Precio base</th>
            <th>Prioridad</th>
            <th>Activo</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="rule in customerGroupPrices" :key="rule.id">
            <td>
              <select v-model="rule.customer_group" class="ui-select w-44">
                <option :value="null">Todos</option>
                <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
              </select>
            </td>
            <td><input v-model.number="rule.unit_price_base" class="ui-input w-28" type="number" min="0" step="0.01" /></td>
            <td><input v-model.number="rule.priority" class="ui-input w-24" type="number" min="1" step="1" /></td>
            <td><input v-model="rule.active" type="checkbox" class="h-4 w-4 rounded-sm border-slate-300" /></td>
            <td class="flex gap-2">
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="saveCustomerGroupPrice(rule)">Guardar</button>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="removeCustomerGroupPrice(rule.id)">Eliminar</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
