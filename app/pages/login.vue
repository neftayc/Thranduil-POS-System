<script setup lang="ts">
// Full-screen page without the app shell.
definePageMeta({ layout: 'blank' })
const brandName = 'THRANDUIL'

const email = ref('')
const password = ref('')
const message = ref('')
const loading = ref(false)
const recovering = ref(false)
const failed = ref(false)

const query = useRoute().query
if (query.enlace === 'invalido') {
  message.value = 'El enlace venció o ya se usó. Pide uno nuevo con «¿Olvidaste tu contraseña?».'
  failed.value = true
} else if (query.clave === 'actualizada') {
  message.value = 'Contraseña guardada. Ingresa con tu nueva contraseña.'
}

const recover = async () => {
  message.value = ''
  failed.value = false
  loading.value = true
  try {
    await $fetch('/api/auth/recover', { method: 'POST', body: { email: email.value } })
    message.value = 'Si el correo tiene cuenta, te enviamos un enlace para crear una contraseña nueva.'
  } catch (err: any) {
    message.value = err?.data?.statusMessage || 'No se pudo enviar el correo.'
    failed.value = true
  } finally {
    loading.value = false
  }
}

const submit = async () => {
  message.value = ''
  failed.value = false
  loading.value = true
  try {
    await $fetch('/api/auth/sign-in', {
      method: 'POST',
      body: {
        email: email.value,
        password: password.value
      }
    })

    announceSessionChange()
    await navigateTo('/')
  } catch (err: any) {
    message.value = err?.data?.statusMessage || err?.message || 'Error al iniciar sesion.'
    failed.value = true
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="mx-auto grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-[1.15fr_1fr]">
    <section class="hidden overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 p-8 lg:flex lg:flex-col">
      <div class="relative z-10 space-y-5">
        <BrandLogo :light="true" subtitle="Control comercial" />
        <p class="max-w-xl text-sm leading-relaxed text-slate-300">
          Gestiona inventario, ventas, compras, clientes y proveedores desde una sola interfaz profesional.
        </p>
      </div>

      <div class="relative z-10 mt-8 grid gap-3 text-sm text-slate-200">
        <div class="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3">
          Seguimiento de stock, costo y margen por producto.
        </div>
        <div class="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3">
          Flujo de caja diario con historial y trazabilidad.
        </div>
        <div class="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3">
          Operacion multiusuario con permisos por rol.
        </div>
      </div>

      <div class="relative z-10 mt-auto rounded-2xl bg-indigo-600 p-4 text-white shadow-lg shadow-indigo-500/30">
        <p class="text-xs uppercase tracking-[0.16em] text-white/80">{{ brandName }}</p>
        <p class="mt-1 text-sm text-white">Sistema de operacion comercial.</p>
      </div>
    </section>

    <section class="ui-card mx-auto w-full max-w-xl p-6 sm:p-8">
      <p class="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Acceso seguro</p>
      <h2 class="mt-2 text-3xl font-display text-slate-800">Ingresar al sistema</h2>
      <p class="mt-2 text-sm text-slate-400">Solo personal autorizado de {{ brandName }}.</p>

      <div class="mt-4">
        <label class="ui-label">Correo</label>
        <input v-model="email" type="email" class="ui-input" placeholder="correo@tienda.com" />
      </div>

      <div v-if="!recovering" class="mt-4">
        <label class="ui-label">Contrasena</label>
        <input v-model="password" type="password" class="ui-input" placeholder="********" />
      </div>

      <div class="mt-6 grid gap-3">
        <button v-if="recovering" class="ui-btn" :disabled="loading || !email" @click="recover">
          {{ loading ? 'Enviando...' : 'Enviar enlace' }}
        </button>
        <button v-else class="ui-btn" :disabled="loading" @click="submit">
          {{ loading ? 'Procesando...' : 'Ingresar' }}
        </button>
        <button class="text-sm text-indigo-600" type="button" @click="recovering = !recovering; message = ''">
          {{ recovering ? 'Volver a ingresar' : '¿Olvidaste tu contraseña?' }}
        </button>
      </div>
      <p class="mt-3 text-xs text-slate-400">¿No tienes cuenta? Pídela al dueño del negocio.</p>

      <div
        v-if="message"
        class="mt-4"
        :class="failed ? 'ui-alert-error' : 'ui-alert'"
      >
        {{ message }}
      </div>
    </section>
  </div>
</template>
