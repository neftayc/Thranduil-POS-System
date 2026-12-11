<script setup lang="ts">
const { message, saving, units, customerGroups, presentationRules, createRule, updateRule, removeRule } = usePricingRulesContext()

const newPresentation = reactive({
  unit_name: '',
  customer_group: '',
  price_uom: 0,
  priority: 100,
  active: true
})

const addPresentationRule = async () => {
  if (!newPresentation.unit_name) {
    message.value = 'Selecciona unidad para la regla por presentación.'
    return
  }
  await createRule('presentation', {
    unit_name: newPresentation.unit_name,
    customer_group: newPresentation.customer_group || null,
    price_uom: Number(newPresentation.price_uom || 0),
    priority: Number(newPresentation.priority || 100),
    active: newPresentation.active
  }, () => {
    newPresentation.unit_name = ''
    newPresentation.customer_group = ''
    newPresentation.price_uom = 0
    newPresentation.priority = 100
    newPresentation.active = true
  }, { success: 'Regla por presentación creada.', error: 'No se pudo crear regla por presentación.' })
}

const savePresentationRule = (rule: any) =>
  updateRule('presentation', rule.id, {
    unit_name: rule.unit_name,
    customer_group: rule.customer_group || null,
    price_uom: Number(rule.price_uom || 0),
    priority: Number(rule.priority || 100),
    active: rule.active
  }, { success: 'Regla por presentación actualizada.', error: 'No se pudo actualizar regla por presentación.' })

const removePresentationRule = (id: string) =>
  removeRule('presentation', id, { success: 'Regla por presentación eliminada.', error: 'No se pudo eliminar regla por presentación.' })
</script>

<template>
  <section class="ui-card card-hover space-y-4">
    <h3 class="ui-heading">Precio Por Presentación</h3>
    <div class="grid gap-3 lg:grid-cols-[1fr_1fr_180px_130px_auto]">
      <select v-model="newPresentation.unit_name" class="ui-select">
        <option value="">Unidad</option>
        <option v-for="unit in units" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
      </select>
      <select v-model="newPresentation.customer_group" class="ui-select">
        <option value="">Todos los clientes</option>
        <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
      </select>
      <input v-model.number="newPresentation.price_uom" class="ui-input" type="number" min="0" step="0.01" placeholder="Precio" />
      <input v-model.number="newPresentation.priority" class="ui-input" type="number" min="1" step="1" placeholder="Prioridad" />
      <button class="ui-btn" :disabled="saving" @click="addPresentationRule">Agregar</button>
    </div>

    <div class="ui-table-wrap">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Unidad</th>
            <th>Cliente</th>
            <th>Precio</th>
            <th>Prioridad</th>
            <th>Activo</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="rule in presentationRules" :key="rule.id">
            <td>
              <select v-model="rule.unit_name" class="ui-select w-44">
                <option v-for="unit in units" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
              </select>
            </td>
            <td>
              <select v-model="rule.customer_group" class="ui-select w-44">
                <option :value="null">Todos</option>
                <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
              </select>
            </td>
            <td><input v-model.number="rule.price_uom" class="ui-input w-28" type="number" min="0" step="0.01" /></td>
            <td><input v-model.number="rule.priority" class="ui-input w-24" type="number" min="1" step="1" /></td>
            <td><input v-model="rule.active" type="checkbox" class="h-4 w-4 rounded-sm border-slate-300" /></td>
            <td class="flex gap-2">
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="savePresentationRule(rule)">Guardar</button>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="removePresentationRule(rule.id)">Eliminar</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
