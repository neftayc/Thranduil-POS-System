<script setup lang="ts">
const { message, saving, units, customerGroups, promotions, createRule, updateRule, removeRule } = usePricingRulesContext()

const toIsoOrNull = (value: string) => {
  const raw = String(value || '').trim()
  if (!raw) return null
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

const newPromotion = reactive({
  name: '',
  unit_name: '',
  customer_group: '',
  promo_type: 'percent',
  promo_value: 10,
  min_qty_base: 1,
  starts_at: '',
  ends_at: '',
  priority: 100,
  active: true
})

const addPromotion = async () => {
  if (!newPromotion.name.trim()) {
    message.value = 'Ingresa nombre de promoción.'
    return
  }
  if (!newPromotion.starts_at) {
    message.value = 'Define fecha/hora de inicio para promoción.'
    return
  }
  await createRule('promotion', {
    name: newPromotion.name.trim(),
    unit_name: newPromotion.unit_name || null,
    customer_group: newPromotion.customer_group || null,
    promo_type: newPromotion.promo_type,
    promo_value: Number(newPromotion.promo_value || 0),
    min_qty_base: Number(newPromotion.min_qty_base || 1),
    starts_at: toIsoOrNull(newPromotion.starts_at),
    ends_at: toIsoOrNull(newPromotion.ends_at),
    priority: Number(newPromotion.priority || 100),
    active: newPromotion.active
  }, () => {
    newPromotion.name = ''
    newPromotion.unit_name = ''
    newPromotion.customer_group = ''
    newPromotion.promo_type = 'percent'
    newPromotion.promo_value = 10
    newPromotion.min_qty_base = 1
    newPromotion.starts_at = ''
    newPromotion.ends_at = ''
    newPromotion.priority = 100
    newPromotion.active = true
  }, { success: 'Promoción creada.', error: 'No se pudo crear promoción.' })
}

const savePromotion = (rule: any) =>
  updateRule('promotion', rule.id, {
    name: String(rule.name || '').trim(),
    unit_name: rule.unit_name || null,
    customer_group: rule.customer_group || null,
    promo_type: rule.promo_type,
    promo_value: Number(rule.promo_value || 0),
    min_qty_base: Number(rule.min_qty_base || 1),
    starts_at: toIsoOrNull(rule.starts_at_input),
    ends_at: toIsoOrNull(rule.ends_at_input),
    priority: Number(rule.priority || 100),
    active: rule.active
  }, { success: 'Promoción actualizada.', error: 'No se pudo actualizar promoción.' }, true)

const removePromotion = (id: string) =>
  removeRule('promotion', id, { success: 'Promoción eliminada.', error: 'No se pudo eliminar promoción.' })
</script>

<template>
  <section class="ui-card card-hover space-y-4">
    <h3 class="ui-heading">Promociones Temporales</h3>
    <div class="grid gap-3 lg:grid-cols-6">
      <input v-model="newPromotion.name" class="ui-input" type="text" placeholder="Nombre promo" />
      <select v-model="newPromotion.promo_type" class="ui-select">
        <option value="percent">% descuento</option>
        <option value="fixed_price_uom">Precio fijo por unidad comercial</option>
      </select>
      <input v-model.number="newPromotion.promo_value" class="ui-input" type="number" min="0.01" step="0.01" placeholder="Valor" />
      <select v-model="newPromotion.unit_name" class="ui-select">
        <option value="">Todas las unidades</option>
        <option v-for="unit in units" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
      </select>
      <select v-model="newPromotion.customer_group" class="ui-select">
        <option value="">Todos los clientes</option>
        <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
      </select>
      <input v-model.number="newPromotion.min_qty_base" class="ui-input" type="number" min="1" step="1" placeholder="Min base" />
    </div>
    <div class="grid gap-3 lg:grid-cols-[1fr_1fr_160px_140px_auto]">
      <input v-model="newPromotion.starts_at" class="ui-input" type="datetime-local" />
      <input v-model="newPromotion.ends_at" class="ui-input" type="datetime-local" />
      <input v-model.number="newPromotion.priority" class="ui-input" type="number" min="1" step="1" placeholder="Prioridad" />
      <label class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
        <input v-model="newPromotion.active" type="checkbox" class="h-4 w-4 rounded-sm border-slate-300" />
        Activa
      </label>
      <button class="ui-btn" :disabled="saving" @click="addPromotion">Agregar</button>
    </div>

    <div class="ui-table-wrap">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Tipo</th>
            <th>Valor</th>
            <th>Unidad</th>
            <th>Cliente</th>
            <th>Min base</th>
            <th>Inicio</th>
            <th>Fin</th>
            <th>Activo</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="rule in promotions" :key="rule.id">
            <td><input v-model="rule.name" class="ui-input w-44" type="text" /></td>
            <td>
              <select v-model="rule.promo_type" class="ui-select w-40">
                <option value="percent">% descuento</option>
                <option value="fixed_price_uom">Precio fijo UOM</option>
              </select>
            </td>
            <td><input v-model.number="rule.promo_value" class="ui-input w-24" type="number" min="0.01" step="0.01" /></td>
            <td>
              <select v-model="rule.unit_name" class="ui-select w-36">
                <option :value="null">Todas</option>
                <option v-for="unit in units" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
              </select>
            </td>
            <td>
              <select v-model="rule.customer_group" class="ui-select w-40">
                <option :value="null">Todos</option>
                <option v-for="group in customerGroups" :key="group.code" :value="group.code">{{ group.label }}</option>
              </select>
            </td>
            <td><input v-model.number="rule.min_qty_base" class="ui-input w-20" type="number" min="1" step="1" /></td>
            <td><input v-model="rule.starts_at_input" class="ui-input w-44" type="datetime-local" /></td>
            <td><input v-model="rule.ends_at_input" class="ui-input w-44" type="datetime-local" /></td>
            <td><input v-model="rule.active" type="checkbox" class="h-4 w-4 rounded-sm border-slate-300" /></td>
            <td class="flex gap-2">
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="savePromotion(rule)">Guardar</button>
              <button class="ui-btn-secondary px-3 py-2" :disabled="saving" @click="removePromotion(rule.id)">Eliminar</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
