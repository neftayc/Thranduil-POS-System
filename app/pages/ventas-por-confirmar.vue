<script setup lang="ts">
definePageMeta({ permission: 'sales.approve' })

type Option = { product_id: string; name: string }
type CaseLine = {
  n: number; phrase: string; product_id: string | null; name: string | null; quantity: number; unit: string | null
  price_said: number | null; list_price: number | null; options: Option[]; reasons: number[]
}
type CaseReason = { code: string; label: string; message: string; line: number | null; options: Option[] }
type ReviewCase = {
  id: string; version: string; seller_id: string; seller_name: string | null; saved_at: string; expires_at: string
  dictation: string[]; reasons: CaseReason[]; lines: CaseLine[]; payment_method: string; payment_defaulted: boolean
  price_review: boolean; notes: string[]; expired: boolean
}
type EditLine = {
  key: number; phrase: string; product_id: string | null; name: string | null; quantity: number; unit: string | null
  price_unit: string; price_said: number | null; list_price: number | null; options: Option[]; reasons: number[]
  search: string; results: Array<{ id: string; name: string; sale_price: number | null; unit: string | null }>
  resolved: boolean; editing: boolean
}
type Checked = { name: string; qty: number; unit_name: string; price_unit: number; list_price?: number; total: number; below_cost: boolean; unit_cost: number | null } | null
type Preview = {
  ok: boolean; errors: Array<{ line: number | null; message: string }>; lines: Checked[]; total: number; dry_run: boolean
  changes: Array<{ line: number; message: string }>; changes_token: string | null
}
type Edit = {
  lines: EditLine[]; payment_method: string; note: string; preview: Preview | null; previewKey: string
  busy: boolean; message: string; error: boolean; done: boolean; acceptChanges: boolean
  outcome: 'approved' | 'annulled' | null; showNote: boolean
}

const cases = ref<ReviewCase[]>([])
const paymentMethods = ref<Array<{ code: string; label: string }>>([])
const dryRun = ref(false)
const loading = ref(false)
const filter = ref<'pending' | 'expired' | 'all'>('pending')
const listMessage = ref('')
const edits = reactive<Record<string, Edit>>({})
let lineKey = 0

const money = (value: number | null | undefined) => (value === null || value === undefined ? '—' : formatMoney(value))
const hoursLeft = (iso: string) => {
  const hours = (new Date(iso).getTime() - Date.now()) / 3_600_000
  return hours < 1 ? `vence en ${Math.max(0, Math.round(hours * 60))} min` : `vence en ${Math.round(hours)} h`
}
const errorText = (err: any, fallback: string) => err?.data?.statusMessage || err?.statusMessage || err?.message || fallback

const toEdit = (c: ReviewCase): Edit => ({
  lines: c.lines.map(l => ({
    key: ++lineKey, phrase: l.phrase, product_id: l.product_id, name: l.name, quantity: l.quantity, unit: l.unit,
    // Option A: a dictated price ≠ list is approved at that price (both prices are kept).
    price_unit: l.price_said !== null ? String(l.price_said) : '',
    price_said: l.price_said, list_price: l.list_price, options: l.options, reasons: l.reasons, search: '', results: [],
    resolved: false, editing: false
  })),
  payment_method: c.payment_method || 'efectivo', note: '', preview: null, previewKey: '', busy: false, message: '', error: false, done: false, acceptChanges: false,
  outcome: null, showNote: false
})

const load = async () => {
  loading.value = true
  listMessage.value = ''
  try {
    const data = await $fetch<{ dry_run: boolean; cases: ReviewCase[]; payment_methods: Array<{ code: string; label: string }> }>('/api/agent/review', { query: { filter: filter.value } })
    dryRun.value = data.dry_run
    paymentMethods.value = data.payment_methods || []
    cases.value = data.cases || []
    for (const id of Object.keys(edits)) if (!cases.value.some(c => c.id === id)) delete edits[id]
    for (const c of cases.value) if (!edits[c.id]) edits[c.id] = toEdit(c)
    if (!cases.value.some(c => c.id === selectedId.value)) selectedId.value = cases.value[0]?.id ?? null
  } catch (err: any) {
    listMessage.value = errorText(err, 'No se pudieron cargar las ventas por confirmar.')
  } finally {
    loading.value = false
  }
}

const payload = (c: ReviewCase) => {
  const e = edits[c.id]
  return {
    version: c.version,
    payment_method: e.payment_method,
    accept_changes: e.acceptChanges && e.preview?.changes_token ? e.preview.changes_token : undefined,
    note: e.note,
    lines: e.lines.map(l => ({
      product_id: l.product_id, quantity: Number(l.quantity), unit: l.unit || null,
      price_unit: String(l.price_unit).trim() === '' ? null : Number(l.price_unit)
    }))
  }
}
const keyOf = (c: ReviewCase) => JSON.stringify({ ...payload(c), accept_changes: undefined })
const previewFresh = (c: ReviewCase) => {
  const e = edits[c.id]
  return Boolean(e.preview?.ok && e.previewKey === keyOf(c) && (!e.preview.changes.length || e.acceptChanges))
}

const verify = async (c: ReviewCase) => {
  const e = edits[c.id]
  // The preview is only valid for what was sent: an edit made meanwhile must be verified again.
  const key = keyOf(c)
  e.busy = true
  e.message = ''
  try {
    e.preview = await $fetch<Preview>(`/api/agent/review/${c.id}/preview`, { method: 'POST', body: payload(c) })
    e.previewKey = key
    e.acceptChanges = false
    e.error = !e.preview.ok
    e.message = e.preview.ok ? `Todo verificado. Total ${money(e.preview.total)}.` : 'Corrige lo indicado antes de aprobar.'
  } catch (err: any) {
    e.error = true
    e.message = errorText(err, 'No se pudo verificar.')
  } finally {
    e.busy = false
    if (keyOf(c) !== key) autoVerify(c)
  }
}

const approve = async (c: ReviewCase) => {
  const e = edits[c.id]
  if (!previewFresh(c)) return verify(c)
  if (!confirm(`${dryRun.value ? 'SIMULACIÓN: no se registrará nada. ' : ''}¿Registrar esta venta por ${money(e.preview!.total)}?`)) return
  e.busy = true
  e.message = ''
  try {
    const res = await $fetch<{ message: string }>(`/api/agent/review/${c.id}/approve`, { method: 'POST', body: payload(c) })
    e.done = true
    e.outcome = 'approved'
    e.error = false
    e.message = res.message
  } catch (err: any) {
    e.error = true
    const errors = err?.data?.data?.errors as Array<{ message: string }> | undefined
    e.message = errors?.length ? errors.map(x => x.message).join(' ') : errorText(err, 'No se pudo aprobar.')
  } finally {
    e.busy = false
  }
}

const annul = async (c: ReviewCase) => {
  const e = edits[c.id]
  if (!confirm('¿Anular esta venta por confirmar? No se registrará y se liberará su reserva de stock.')) return
  e.busy = true
  e.message = ''
  try {
    const res = await $fetch<{ message: string }>(`/api/agent/review/${c.id}/annul`, { method: 'POST', body: { version: c.version, note: e.note } })
    e.done = true
    e.outcome = 'annulled'
    e.error = false
    e.message = res.message
  } catch (err: any) {
    e.error = true
    e.message = errorText(err, 'No se pudo anular.')
  } finally {
    e.busy = false
  }
}

const choose = (line: EditLine, option: { product_id: string; name: string }) => {
  line.product_id = option.product_id
  line.name = option.name
  line.search = ''
  line.results = []
  line.resolved = true
  line.editing = false
}
const searchProducts = async (line: EditLine) => {
  const q = line.search.trim()
  if (q.length < 2) { line.results = []; return }
  try {
    line.results = (await $fetch<any[]>('/api/products/search', { query: { q } })).slice(0, 8)
  } catch {
    line.results = []
  }
}
const addLine = (c: ReviewCase) => {
  edits[c.id].lines.push({
    key: ++lineKey, phrase: '(línea agregada en revisión)', product_id: null, name: null, quantity: 1, unit: null,
    price_unit: '', price_said: null, list_price: null, options: [], reasons: [], search: '', results: [],
    resolved: false, editing: true
  })
}
const removeLine = (c: ReviewCase, key: number) => {
  edits[c.id].lines = edits[c.id].lines.filter(l => l.key !== key)
}
const generalReasons = (c: ReviewCase) => c.reasons.filter(r => r.line === null)

const selectedId = ref<string | null>(null)
const selected = computed(() => cases.value.find(c => c.id === selectedId.value) ?? null)
// A line still needs the reviewer: no product, or a doubt of the agent not answered yet.
const isPending = (l: EditLine) => !l.product_id || (l.reasons.length > 0 && !l.resolved)
const pendingCount = (c: ReviewCase) => edits[c.id]?.lines.filter(isPending).length ?? 0
// The agent's first question without its «Artículo N («…»):» prefix (the phrase is already on the note);
// several reasons of one line often repeat the same question.
const questionOf = (c: ReviewCase, l: EditLine) => {
  const first = l.reasons.map(ri => c.reasons[ri]?.message.replace(/^Artículo \d+ \(«.*?»\):\s*/, '')).find(Boolean)
  if (!first) return l.product_id ? '¿Es este el producto?' : '¿Qué producto es?'
  return first.replace(/^¿?\s*([a-záéíóúñ])/, (m, ch: string) => m.slice(0, -1) + ch.toUpperCase())
}
const priceOf = (l: EditLine) => (String(l.price_unit).trim() === '' ? l.list_price : Number(l.price_unit))
const checkedLine = (c: ReviewCase, index: number) => (previewFresh(c) ? edits[c.id].preview!.lines[index] : null)
// Shown while the server has not verified the sale; the amount that counts comes from the preview.
const draftTotal = (c: ReviewCase) =>
  edits[c.id].lines.filter(l => !isPending(l)).reduce((sum, l) => sum + (priceOf(l) ?? 0) * Number(l.quantity || 0), 0)

// The server verifies on its own once every doubt is answered: no separate «Verificar» step.
const autoVerify = useDebounceFn((c: ReviewCase) => {
  const e = edits[c.id]
  if (e && !e.done && !e.busy && !pendingCount(c) && e.lines.length && e.previewKey !== keyOf(c)) verify(c)
}, 600)
watch(() => selected.value && !pendingCount(selected.value) && keyOf(selected.value), () => {
  if (selected.value) autoVerify(selected.value)
})

onMounted(load)
</script>

<template>
  <div class="notebook">
    <header class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 class="hand text-3xl text-blue-700">Ventas por confirmar</h2>
        <p class="text-sm text-slate-500">Lo que dictaron al agente de voz y quedó con dudas. Su stock queda apartado.</p>
      </div>
      <div class="flex items-center gap-2">
        <span v-if="dryRun" class="hand rounded-md border-2 border-dashed border-amber-600 px-3 py-0.5 text-amber-700">Simulación</span>
        <select v-model="filter" class="ui-select w-36" @change="load">
          <option value="pending">Pendientes</option>
          <option value="expired">Vencidas</option>
          <option value="all">Todas</option>
        </select>
        <button class="ui-btn-secondary" :disabled="loading" @click="load">{{ loading ? 'Cargando…' : 'Actualizar' }}</button>
      </div>
    </header>

    <div v-if="listMessage" class="ui-alert-error mb-4">{{ listMessage }}</div>
    <p v-if="!loading && !cases.length && !listMessage" class="sheet hand px-6 py-10 text-center text-xl text-slate-500">
      {{ filter === 'expired' ? 'No hay ventas vencidas.' : filter === 'all' ? 'No hay ventas por confirmar ni vencidas.' : 'Nada por confirmar. ¡Todo al día!' }}
    </p>

    <div v-else-if="cases.length" class="grid gap-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
      <nav class="space-y-2" aria-label="Ventas por confirmar">
        <button
          v-for="c in cases" :key="c.id"
          class="tab w-full text-left"
          :class="{ 'tab-active': c.id === selectedId, 'opacity-60': c.expired || edits[c.id]?.done }"
          @click="selectedId = c.id"
        >
          <span class="flex justify-between gap-2">
            <b class="truncate">{{ c.seller_name || 'Vendedor ' + c.seller_id.slice(0, 8) }}</b>
            <span class="shrink-0 text-xs text-slate-500">{{ formatDateTime(c.saved_at) }}</span>
          </span>
          <span class="text-xs" :class="edits[c.id]?.outcome === 'approved' ? 'text-green-700' : c.expired || edits[c.id]?.outcome ? 'text-red-700' : 'text-amber-700'">
            <template v-if="edits[c.id]?.outcome === 'approved'">✓ aprobada</template>
            <template v-else-if="edits[c.id]?.outcome === 'annulled'">anulada</template>
            <template v-else-if="c.expired">venció</template>
            <template v-else-if="pendingCount(c)">✎ {{ pendingCount(c) }} {{ pendingCount(c) === 1 ? 'duda' : 'dudas' }}</template>
            <template v-else>lista para aprobar</template>
          </span>
        </button>
      </nav>

      <article v-if="selected" :key="selected.id" class="sheet relative">
        <div class="sheet-margin pb-4">
          <div class="px-4 pt-4">
            <h3 class="hand text-xl">{{ selected.seller_name || 'Vendedor' }} · {{ formatDateTime(selected.saved_at) }}</h3>
            <p class="text-xs text-slate-500">
              🎙 <span v-for="(m, i) in selected.dictation" :key="i">«{{ m }}» </span>
              · <template v-if="selected.expired"><span class="text-red-700">venció: ya no tiene stock apartado; se vuelve a revisar al aprobar</span></template>
              <template v-else>stock apartado, {{ hoursLeft(selected.expires_at) }}</template>
            </p>
            <p v-for="(r, i) in generalReasons(selected)" :key="i" class="mt-1 text-xs text-amber-700">{{ r.message }}</p>
          </div>

          <template v-if="!edits[selected.id].done">
            <div class="mt-3 grid grid-cols-[1.5rem_minmax(0,1fr)_3.5rem_5rem_1.5rem] gap-x-2 px-4 text-xs text-slate-500">
              <span /><span>Producto</span><span>Cant.</span><span class="text-right">Total</span><span />
            </div>
            <div
              v-for="(line, index) in edits[selected.id].lines" :key="line.key"
              class="grid grid-cols-[1.5rem_minmax(0,1fr)_3.5rem_5rem_1.5rem] items-start gap-x-2 px-4 py-2"
            >
              <span :class="isPending(line) ? 'text-amber-700' : 'text-green-600'" class="font-bold">{{ isPending(line) ? '?' : '✓' }}</span>

              <div class="min-w-0">
                <div v-if="isPending(line) || line.editing" class="postit">
                  <p class="hand text-base">{{ line.editing && !isPending(line) ? 'Cambiar producto' : questionOf(selected, line) }}</p>
                  <p class="text-xs text-stone-600">dijo «{{ line.phrase }}»</p>
                  <div class="mt-1 flex flex-wrap gap-1.5">
                    <button
                      v-for="o in line.options" :key="o.product_id"
                      class="opt" :class="{ 'opt-on': o.product_id === line.product_id && line.resolved }"
                      @click="choose(line, o)"
                    >{{ o.name }}</button>
                    <button v-if="line.product_id && !line.options.some(o => o.product_id === line.product_id)" class="opt" @click="choose(line, { product_id: line.product_id, name: line.name || '' })">
                      Sí, {{ line.name }}
                    </button>
                  </div>
                  <input v-model="line.search" class="ui-input mt-2 bg-white" type="text" placeholder="🔍 Buscar otro producto…" @input="searchProducts(line)" >
                  <div v-if="line.results.length" class="mt-1 rounded-sm border border-stone-300 bg-white">
                    <button
                      v-for="p in line.results" :key="p.id"
                      class="block w-full px-3 py-1 text-left text-sm hover:bg-blue-50"
                      @click="choose(line, { product_id: p.id, name: p.name })"
                    >
                      {{ p.name }} <span class="text-slate-400">· {{ money(p.sale_price) }} / {{ p.unit || 'unidad' }}</span>
                    </button>
                  </div>
                  <div v-if="line.editing" class="mt-2 grid grid-cols-2 gap-2">
                    <label class="text-xs text-stone-600">Presentación
                      <input v-model="line.unit" class="ui-input bg-white" type="text" placeholder="unidad" >
                    </label>
                    <label class="text-xs text-stone-600">Precio c/u
                      <input v-model="line.price_unit" class="ui-input bg-white" type="number" min="0" step="0.01" :placeholder="line.list_price !== null ? 'lista ' + money(line.list_price) : 'de lista'" >
                    </label>
                  </div>
                  <button v-if="line.editing && !isPending(line)" class="mt-2 text-xs text-blue-700 underline" @click="line.editing = false">Listo</button>
                </div>
                <template v-else>
                  <p class="truncate">{{ line.name }}</p>
                  <p class="text-xs text-slate-500">
                    {{ money(priceOf(line)) }} c/u<template v-if="line.unit"> · {{ line.unit }}</template>
                    <template v-if="line.price_said !== null && line.list_price !== null && line.price_said !== line.list_price"> · dictado {{ money(line.price_said) }}, lista {{ money(line.list_price) }}</template>
                    · <button class="text-blue-700 underline" @click="line.editing = true">cambiar</button>
                  </p>
                  <p v-if="checkedLine(selected, index)?.below_cost" class="text-xs font-semibold text-red-600">
                    Bajo el costo ({{ money(checkedLine(selected, index)!.unit_cost) }})
                  </p>
                </template>
              </div>

              <input v-model.number="line.quantity" class="qty" type="number" min="0" step="any" :aria-label="`Cantidad de la línea ${index + 1}`" >
              <span class="text-right" :class="{ 'text-slate-400': isPending(line) }">
                {{ isPending(line) ? '—' : money(checkedLine(selected, index)?.total ?? (priceOf(line) ?? 0) * Number(line.quantity || 0)) }}
              </span>
              <button class="text-slate-400 hover:text-red-600" :aria-label="`Quitar la línea ${index + 1}`" @click="removeLine(selected, line.key)">✕</button>
            </div>
            <button class="px-4 pl-12 text-sm text-blue-700" @click="addLine(selected)">+ agregar producto</button>

            <div class="mx-4 mt-3 border-t-2 border-dashed border-slate-300" />
            <div class="flex flex-wrap items-center justify-between gap-3 px-4 pt-3">
              <div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="m in paymentMethods" :key="m.code"
                    class="opt" :class="{ 'opt-on': edits[selected.id].payment_method === m.code }"
                    @click="edits[selected.id].payment_method = m.code"
                  >{{ m.label }}</button>
                </div>
                <p v-if="selected.payment_defaulted" class="mt-1 text-xs text-slate-500">No dijo forma de pago: efectivo.</p>
              </div>
              <div class="text-right">
                <p class="text-xs text-slate-500">
                  <template v-if="pendingCount(selected)">Total · falta {{ pendingCount(selected) }} {{ pendingCount(selected) === 1 ? 'duda' : 'dudas' }}</template>
                  <template v-else-if="edits[selected.id].busy">Verificando…</template>
                  <template v-else-if="previewFresh(selected)">Total verificado</template>
                  <template v-else>Total</template>
                </p>
                <p class="hand text-3xl">{{ money(previewFresh(selected) ? edits[selected.id].preview!.total : draftTotal(selected)) }}</p>
              </div>
            </div>

            <ul v-if="edits[selected.id].preview && !edits[selected.id].preview!.ok" class="ui-alert-error mx-4 mt-3 list-disc pl-8">
              <li v-for="(err, i) in edits[selected.id].preview!.errors" :key="i">{{ err.message }}</li>
            </ul>
            <div v-if="edits[selected.id].preview?.ok && edits[selected.id].preview!.changes.length" class="ui-alert mx-4 mt-3">
              <p class="font-semibold">Cambió desde el dictado:</p>
              <p v-for="(ch, i) in edits[selected.id].preview!.changes" :key="i">{{ ch.message }}</p>
              <label class="mt-2 flex items-center gap-2">
                <input v-model="edits[selected.id].acceptChanges" type="checkbox" >
                Acepto estos cambios y quiero registrar la venta con los datos actuales.
              </label>
            </div>

            <div class="mt-4 flex flex-wrap items-center justify-end gap-3 px-4">
              <button v-if="!edits[selected.id].showNote" class="mr-auto text-xs text-slate-500 underline" @click="edits[selected.id].showNote = true">agregar nota</button>
              <input v-else v-model="edits[selected.id].note" class="ui-input mr-auto max-w-xs" type="text" placeholder="Nota para el registro de la revisión" >
              <button class="ui-btn-secondary" :disabled="edits[selected.id].busy" @click="annul(selected)">Anular</button>
              <button class="ui-btn" :disabled="edits[selected.id].busy || pendingCount(selected) > 0 || !previewFresh(selected)" @click="approve(selected)">
                <template v-if="pendingCount(selected)">Resuelve {{ pendingCount(selected) }} {{ pendingCount(selected) === 1 ? 'duda' : 'dudas' }}</template>
                <template v-else>{{ dryRun ? 'Aprobar (simulación)' : 'Aprobar' }}<template v-if="previewFresh(selected)"> · {{ money(edits[selected.id].preview!.total) }}</template></template>
              </button>
            </div>
          </template>

          <div v-if="edits[selected.id].message && (edits[selected.id].error || edits[selected.id].done)" class="mx-4 mt-4" :class="edits[selected.id].error ? 'ui-alert-error' : 'ui-alert'">
            {{ edits[selected.id].message }}
          </div>
        </div>
        <span v-if="edits[selected.id].outcome" class="stamp hand" :class="edits[selected.id].outcome === 'annulled' && 'stamp-annulled'">
          {{ edits[selected.id].outcome === 'approved' ? (dryRun ? 'Aprobado (simulación)' : 'Aprobado') : 'Anulada' }}
        </span>
      </article>
    </div>
  </div>
</template>

<style scoped>
.notebook { --ink: #1e293b; color: var(--ink); }
.hand { font-family: 'Caveat', 'Marker Felt', 'Chalkboard SE', cursive; font-weight: 700; }
.sheet {
  background-color: #fff;
  background-image: linear-gradient(#e6eef8 1px, transparent 1px), linear-gradient(90deg, #e6eef8 1px, transparent 1px);
  background-size: 20px 20px;
  border-radius: 4px;
  box-shadow: 0 1px 0 #d6d0c4, 0 8px 18px rgb(0 0 0 / 0.07);
}
.sheet-margin { margin-left: 2.25rem; border-left: 2px solid #f2a7a7; }
.tab { display: block; padding: 0.6rem 0.75rem; border-radius: 4px; background: #fff; border-left: 5px solid #cbd5e1; box-shadow: 0 1px 3px rgb(0 0 0 / 0.08); }
.tab-active { border-left-color: #1d4ed8; background: #eff6ff; }
.postit { background: #fef08a; padding: 0.6rem 0.75rem; border-radius: 2px; box-shadow: 2px 3px 6px rgb(0 0 0 / 0.12); transform: rotate(-0.4deg); }
.opt { font-size: 0.8rem; padding: 0.2rem 0.7rem; border: 1.5px solid #334155; border-radius: 999px; background: #fff; }
.opt-on { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
.qty { width: 100%; padding: 0.15rem 0.25rem; border: 0; border-bottom: 1.5px solid #94a3b8; background: transparent; text-align: center; }
.qty:focus { outline: none; border-bottom-color: #1d4ed8; }
.stamp {
  position: absolute; right: 1.25rem; top: 1rem; transform: rotate(-12deg);
  color: #16a34a; border: 3px solid #16a34a; border-radius: 8px; padding: 0.1rem 0.8rem; font-size: 1.6rem;
  animation: stamp 0.35s ease-out;
}
.stamp-annulled { color: #b91c1c; border-color: #b91c1c; }
@keyframes stamp { from { transform: rotate(-12deg) scale(1.8); opacity: 0; } to { transform: rotate(-12deg) scale(1); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .stamp { animation: none; } }
</style>
