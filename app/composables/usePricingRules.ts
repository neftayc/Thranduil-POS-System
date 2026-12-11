import { computed, inject, provide, ref, type InjectionKey } from 'vue'

// State of the price rules screen (catalogs, selected product and its four kinds of rule), shared with its components (F9-T10).
type RulePath = 'presentation' | 'wholesale' | 'promotion' | 'customer-group-price'
type Messages = { success?: string; error: string }

const toLocalInput = (value: string | null) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const normalizeRuleDates = (rows: any[]) =>
  rows.map((row) => ({
    ...row,
    starts_at_input: toLocalInput(row.starts_at),
    ends_at_input: toLocalInput(row.ends_at)
  }))

export const usePricingRules = () => {
  const load = useAsyncAction()
  const message = load.message
  const save = useAsyncAction(message)
  const saving = save.loading

  const products = ref<any[]>([])
  const units = ref<Array<{ code: string; label: string }>>([])
  const customerGroups = ref<Array<{ code: string; label: string }>>([])
  const selectedProductId = ref('')

  const presentationRules = ref<any[]>([])
  const wholesaleTiers = ref<any[]>([])
  const promotions = ref<any[]>([])
  const customerGroupPrices = ref<any[]>([])

  const selectedProduct = computed(() =>
    products.value.find((product) => product.id === selectedProductId.value)
  )

  const loadRules = async () => {
    if (!selectedProductId.value) {
      presentationRules.value = []
      wholesaleTiers.value = []
      promotions.value = []
      customerGroupPrices.value = []
      return
    }

    await load.run(async () => {
      const productId = selectedProductId.value
      const data = await $fetch<{
        presentationRules: any[]
        wholesaleTiers: any[]
        promotions: any[]
        customerGroupPrices: any[]
      }>(`/api/pricing/rules?product_id=${encodeURIComponent(productId)}`)

      presentationRules.value = normalizeRuleDates(data.presentationRules || [])
      wholesaleTiers.value = normalizeRuleDates(data.wholesaleTiers || [])
      promotions.value = normalizeRuleDates(data.promotions || [])
      customerGroupPrices.value = normalizeRuleDates(data.customerGroupPrices || [])
    }, { error: 'No se pudieron cargar reglas de venta.' })
  }

  const loadCatalogs = () =>
    load.run(async () => {
      const data = await $fetch<{ products: any[]; units: any[]; customerGroups: any[] }>('/api/pricing/catalogs')

      products.value = data.products || []
      units.value = data.units || []
      customerGroups.value = data.customerGroups || []

      if (!selectedProductId.value && products.value.length) {
        selectedProductId.value = products.value[0].id
      }

      await loadRules()
    }, { error: 'No se pudieron cargar datos de configuración.' })

  // Creates a rule of the selected product; `created` resets the editor's form before the reload.
  const createRule = async (path: RulePath, body: Record<string, unknown>, created: () => void, messages: Messages) => {
    if (!selectedProductId.value) return
    await save.run(async () => {
      await $fetch(`/api/pricing/${path}`, { method: 'POST', body: { product_id: selectedProductId.value, ...body } })
      created()
      await loadRules()
    }, messages)
  }

  // Only the promotion reloads after saving (its dates come back normalized).
  const updateRule = (path: RulePath, id: string, body: Record<string, unknown>, messages: Messages, reload = false) =>
    save.run(async () => {
      await $fetch(`/api/pricing/${path}/${id}`, { method: 'PATCH', body })
      if (reload) await loadRules()
    }, messages)

  const removeRule = (path: RulePath, id: string, messages: Messages) =>
    save.run(async () => {
      await $fetch(`/api/pricing/${path}/${id}`, { method: 'DELETE' })
      await loadRules()
    }, messages)

  return {
    message,
    saving,
    products,
    units,
    customerGroups,
    selectedProductId,
    selectedProduct,
    presentationRules,
    wholesaleTiers,
    promotions,
    customerGroupPrices,
    loadRules,
    loadCatalogs,
    createRule,
    updateRule,
    removeRule
  }
}

export type PricingRulesScreen = ReturnType<typeof usePricingRules>

const PRICING_KEY: InjectionKey<PricingRulesScreen> = Symbol('pricing-rules')

export const providePricingRules = () => {
  const screen = usePricingRules()
  provide(PRICING_KEY, screen)
  return screen
}

export const usePricingRulesContext = () => {
  const screen = inject(PRICING_KEY)
  if (!screen) throw new Error('usePricingRulesContext() needs providePricingRules() in the pricing page')
  return screen
}
