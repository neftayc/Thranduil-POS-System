import { computed, inject, provide, ref, type InjectionKey } from 'vue'

import { DRAFT_STORAGE_KEY } from '~/composables/sales/model'

// Útiles (papelería vertical, F9-T3): the stock of the school lists and the order built from a list, a photo or a
// typed list, shared by the page and its components (components/utiles). Sending the order to the POS writes the
// POS draft (localStorage), which pages/sales restores: there is no cart store yet.

export type ExtractedItem = { qty: number; item: string; raw: string; marcado?: string }
export type ProductOption = { product_id: string; sku: string | null; name: string; unit: string; sale_price: number; stock_on_hand: number }
export type MatchedItem = {
  requested_item: string
  requested_qty: number
  raw: string
  best_match: ProductOption | null
  alternatives: ProductOption[]
  stock_status: 'ok' | 'low' | 'no_match'
}
export type OrderLine = { matched: MatchedItem; qty: number; selected: ProductOption | null }
export type Variant = 'default' | 'economic' | 'premium'
export type BoxType = 'bolsa' | 'caja' | 'sin_empaque'

// Rows of /api/school/all-lists-stock and /api/school/stock-analysis (layers/verticals/papeleria).
export type ListStock = {
  id: string; institution_name: string; grade_name: string; section_name: string; year: number; badge?: string
  price_min: number; price_max: number; coverage_pct: number; completable_sets: number; total_price: number; realizable_value: number
}
type LinkedProduct = { id: string; sku: string; name: string; brand?: string; sale_price: number; stock_on_hand: number; unit: string }
export type VariantLine = { linked_product: LinkedProduct | null; subtotal: number; match_status: 'no_match' | 'ok' | 'low' | 'out_of_stock' }
type VariantMetrics = { total_price: number; completable_sets: number; realizable_value: number; coverage_pct: number }
export type ListAnalysis = {
  list: { id: string; institution_name?: string; grade_name?: string; section_name?: string; year: number; notes: string | null }
  metrics: Record<Variant, VariantMetrics> & { total_items: number }
  items: { id: string; description: string; qty: number; notes: string | null; variants: Record<Variant, VariantLine> }[]
}

const errorText = (err: unknown, fallback: string) => {
  const e = err as { data?: { statusMessage?: string }; message?: string }
  return e?.data?.statusMessage || e?.message || fallback
}

const createSchoolOrder = () => {
  const step = ref<0 | 1 | 2 | 3 | 4>(0)
  const loading = ref(false)
  const error = ref('')

  // Step 0: stock of the active lists and the selected one.
  const tab = ref<'global' | 'detail'>('global')
  const variant = ref<Variant>('default')
  const allLists = ref<ListStock[]>([])
  const analysis = ref<ListAnalysis | null>(null)
  const dashLoading = ref(false)

  const loadDashboard = async () => {
    dashLoading.value = true
    try {
      allLists.value = await $fetch<ListStock[]>('/api/school/all-lists-stock')
    } catch (err) {
      error.value = 'Error cargando dashboard: ' + errorText(err, '')
    } finally {
      dashLoading.value = false
    }
  }

  const viewList = async (listId: string) => {
    dashLoading.value = true
    error.value = ''
    try {
      analysis.value = await $fetch<ListAnalysis>('/api/school/stock-analysis', { query: { list_id: listId } })
      tab.value = 'detail'
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      error.value = 'Error cargando detalle: ' + errorText(err, '')
    } finally {
      dashLoading.value = false
    }
  }

  // Steps 1–2: the order lines.
  const orderLines = ref<OrderLine[]>([])
  const pendingExtraction = ref<ExtractedItem[]>([])

  const orderList = () => {
    if (!analysis.value) return
    orderLines.value = analysis.value.items.map((item) => {
      const line = item.variants?.[variant.value] || item.variants?.default || { match_status: 'no_match', linked_product: null }
      const product = line.linked_product
        ? { product_id: line.linked_product.id, sku: line.linked_product.sku, name: line.linked_product.name, unit: line.linked_product.unit, sale_price: line.linked_product.sale_price, stock_on_hand: line.linked_product.stock_on_hand }
        : null
      return {
        matched: {
          requested_item: item.description, requested_qty: item.qty, raw: item.description, best_match: product,
          alternatives: product ? [product] : [], stock_status: line.match_status === 'ok' || line.match_status === 'low' ? line.match_status : 'no_match'
        },
        qty: item.qty,
        selected: product
      }
    })
    step.value = 2
  }

  const matchItems = async (items: ExtractedItem[]) => {
    error.value = ''
    loading.value = true
    try {
      const res = await $fetch<{ matched: MatchedItem[] }>('/api/utiles/match', { method: 'POST', body: { items } })
      orderLines.value = (res.matched || []).map((m) => ({ matched: m, qty: m.requested_qty, selected: m.best_match }))
      step.value = 2
    } catch (err) {
      error.value = errorText(err, 'Error al buscar los ítems en el stock.')
    } finally {
      loading.value = false
    }
  }

  /** Lines read from a photo or typed: when only some are marked by hand, the seller chooses which ones to quote. */
  const takeItems = async (items: ExtractedItem[]) => {
    if (!items.length) {
      error.value = 'No se encontraron ítems en la lista. Intenta con otra imagen o escribe la lista manualmente.'
      return
    }
    const marked = items.filter((item) => !!item.marcado).length
    if (marked > 0 && marked < items.length) pendingExtraction.value = items
    else await matchItems(items)
  }

  const chooseMarked = async (onlyMarked: boolean | null) => {
    const items = pendingExtraction.value
    pendingExtraction.value = []
    if (onlyMarked !== null) await matchItems(onlyMarked ? items.filter((item) => !!item.marcado) : items)
  }

  const validLines = computed(() => orderLines.value.filter((l) => l.selected))
  const orderTotal = computed(() => orderLines.value.reduce((sum, line) => sum + (line.selected?.sale_price ?? 0) * line.qty, 0))

  // Steps 3–4: presentation of the order.
  const coverColor = ref('')
  const boxType = ref<BoxType>('bolsa')
  const boxColor = ref('azul')
  const studentName = ref('')
  const addStudentName = ref(false)

  const resetAll = () => {
    step.value = 0
    orderLines.value = []
    pendingExtraction.value = []
    coverColor.value = ''
    boxType.value = 'bolsa'
    boxColor.value = 'azul'
    studentName.value = ''
    addStudentName.value = false
    error.value = ''
  }

  const sendToCart = async () => {
    const items = validLines.value.map(({ selected, qty }) => ({
      product_id: selected!.product_id, name: selected!.name, sku: selected!.sku, unit_name: selected!.unit, factor_to_base: 1, qty,
      auto_price_unit: selected!.sale_price, price_unit: selected!.sale_price, pricing_source: 'utiles', pricing_detail: {},
      manual_discount_pct: 0, manual_discount_amount: 0, manual_discount_reason: '', manual_price_override: null
    }))
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ customer_id: null, payment_method: 'efectivo', items }))
    await navigateTo({ path: '/sales', query: { view: 'pos' } })
  }

  return {
    step, loading, error, tab, variant, allLists, analysis, dashLoading, loadDashboard, viewList,
    orderLines, pendingExtraction, orderList, takeItems, chooseMarked, validLines, orderTotal,
    coverColor, boxType, boxColor, studentName, addStudentName, resetAll, sendToCart
  }
}

export type SchoolOrder = ReturnType<typeof createSchoolOrder>
const KEY: InjectionKey<SchoolOrder> = Symbol('school-order')

export const provideSchoolOrder = () => {
  const order = createSchoolOrder()
  provide(KEY, order)
  return order
}

export const useSchoolOrder = () => {
  const order = inject(KEY)
  if (!order) throw new Error('useSchoolOrder fuera de pages/utiles')
  return order
}

export const COVER_COLORS = [
  { id: '', label: 'Sin forro', hex: '#E2E8F0' },
  { id: 'celeste', label: 'Celeste', hex: '#7DD3FC' },
  { id: 'azul', label: 'Azul', hex: '#3B82F6' },
  { id: 'rojo', label: 'Rojo', hex: '#EF4444' },
  { id: 'verde', label: 'Verde', hex: '#22C55E' },
  { id: 'amarillo', label: 'Amarillo', hex: '#EAB308' },
  { id: 'naranja', label: 'Naranja', hex: '#F97316' },
  { id: 'rosado', label: 'Rosado', hex: '#EC4899' },
  { id: 'morado', label: 'Morado', hex: '#8B5CF6' },
  { id: 'blanco', label: 'Blanco', hex: '#F8FAFC' },
  { id: 'negro', label: 'Negro', hex: '#1E293B' }
]
export const BOX_COLORS = COVER_COLORS.filter((c) => c.id)
export const BOX_TYPES: { id: BoxType; label: string; desc: string }[] = [
  { id: 'bolsa', label: '🛍️ Bolsa', desc: 'Bolsa resistente' },
  { id: 'caja', label: '📦 Caja', desc: 'Caja decorada' },
  { id: 'sin_empaque', label: '📋 Sin empaque', desc: 'Solo el pedido' }
]
