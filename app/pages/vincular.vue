<script setup lang="ts">
// Full-screen page without the app shell.
definePageMeta({ layout: 'blank' })
// Seller identification for Claude (Yachay connector). Public page: the seller signs in
// here with HIS/HER own POS user, never in the chat.
useHead({ title: 'Vincular Claude · THRANDUIL' })

// The link from Claude carries the code (/vincular#ABC-DEFG). A link sent by someone else could too
// (device-flow phishing): the page shows the code and its time to compare, and nothing is linked until
// the seller gives the match number to their own chat.
const route = useRoute()
const codeFromLink = () => /^#[A-Za-z0-9]{3}-?[A-Za-z0-9]{4}$/.test(route.hash) ? route.hash.slice(1).toUpperCase() : ''
const code = ref(codeFromLink())
watch(() => route.hash, () => { code.value = codeFromLink() || code.value })
const email = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')
const done = ref<{ name: string; role: string; expires_at: string; match_code: string } | null>(null)

// Show WHEN this code was requested, so a seller can spot a code that is not theirs.
const requestedAt = ref('')
const lookupError = ref('')
const limaTime = (iso: string) => formatDateTime(iso, { fields: { hour: '2-digit', minute: '2-digit' } })
let lookupTimer: ReturnType<typeof setTimeout> | undefined
watch(code, (value) => {
  requestedAt.value = ''
  lookupError.value = ''
  if (lookupTimer) clearTimeout(lookupTimer)
  if (value.replace(/[^A-Za-z0-9]/g, '').length !== 7) return
  lookupTimer = setTimeout(async () => {
    try {
      const res = await $fetch<{ requested_at: string; expires_at: string }>('/api/agent/identification/lookup', { method: 'POST', body: { user_code: value } })
      requestedAt.value = `Solicitado a las ${limaTime(res.requested_at)} · vence a las ${limaTime(res.expires_at)}`
    } catch (err: any) {
      lookupError.value = err?.data?.statusMessage || 'No se pudo consultar el código.'
    }
  }, 300)
}, { immediate: true })

const roleLabel: Record<string, string> = { owner: 'propietario', manager: 'gerente', cashier: 'cajero' }

const approve = async () => {
  error.value = ''
  loading.value = true
  try {
    const res = await $fetch<{ seller: { name: string; role: string }; expires_at: string; match_code: string }>('/api/agent/identification/approve', {
      method: 'POST',
      body: { user_code: code.value, email: email.value, password: password.value }
    })
    done.value = { ...res.seller, expires_at: res.expires_at, match_code: res.match_code }
  } catch (err: any) {
    error.value = err?.data?.statusMessage || 'No se pudo completar la vinculación.'
  } finally {
    password.value = ''
    loading.value = false
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-md px-4 py-8">
    <section class="ui-card p-6 sm:p-8">
      <BrandLogo subtitle="Control comercial" />
      <template v-if="!done">
        <p class="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Vincular Claude</p>
        <h2 class="mt-2 text-2xl font-display text-slate-800">Aprobar código de venta por voz</h2>
        <p class="mt-2 text-sm text-slate-500">
          Claude (conector Yachay) pide registrar ventas <strong>a tu nombre</strong> hasta el final de la jornada.
          Aprueba solo si TÚ acabas de pedirlo y el código coincide con el que ves en Claude.
        </p>
        <p class="ui-alert mt-3 text-sm" role="note">Solo aprueba un código que tú mismo pediste en Claude en este momento.</p>

        <form class="mt-5 space-y-4" @submit.prevent="approve">
          <div>
            <label class="ui-label" for="code">Código que muestra Claude</label>
            <input id="code" v-model="code" class="ui-input font-mono uppercase tracking-widest" autocomplete="one-time-code" placeholder="ABC-DEFG" required />
            <p v-if="requestedAt" class="mt-2 text-sm text-slate-600">{{ requestedAt }}. Si no lo pediste tú hace un momento, no lo apruebes.</p>
            <p v-else-if="lookupError" class="mt-2 text-sm text-red-600">{{ lookupError }}</p>
          </div>
          <div>
            <label class="ui-label" for="email">Tu correo del POS</label>
            <input id="email" v-model="email" type="email" class="ui-input" autocomplete="username" required />
          </div>
          <div>
            <label class="ui-label" for="password">Tu contraseña del POS</label>
            <input id="password" v-model="password" type="password" class="ui-input" autocomplete="current-password" required />
          </div>
          <button class="ui-btn w-full" type="submit" :disabled="loading">
            {{ loading ? 'Comprobando...' : 'Aprobar y vincular' }}
          </button>
        </form>
        <p class="mt-4 text-xs text-slate-400">Nunca escribas tu contraseña en el chat de Claude. Si no reconoces este código, cierra esta página.</p>
        <div v-if="error" class="ui-alert-error mt-4" role="alert">{{ error }}</div>
      </template>
      <template v-else>
        <h2 class="mt-6 text-2xl font-display text-slate-800">Último paso, {{ done.name }}</h2>
        <p class="mt-2 text-sm text-slate-500">Escribe este número en el chat de Claude para terminar la vinculación:</p>
        <p class="mt-4 text-center font-mono text-5xl font-bold tracking-[0.4em] text-slate-800" aria-label="Número para Claude">{{ done.match_code }}</p>
        <p class="mt-4 text-sm text-slate-500">
          Tienes 5 minutos. Claude quedará vinculado como {{ roleLabel[done.role] || done.role }} hasta
          {{ formatDateTime(done.expires_at, { fields: DATE_FIELDS.numericDateTime }) }}.
        </p>
        <p class="ui-alert mt-3 text-sm" role="note">Este número es solo para TU chat de Claude. Si alguien te lo pide por mensaje o llamada, no se lo des: quiere vender a tu nombre.</p>
        <p class="mt-4 text-xs text-slate-400">El propietario o el gerente pueden revocar esta vinculación en Usuarios.</p>
      </template>
    </section>
  </div>
</template>
