<script setup lang="ts">
// Account menu: user and role, visual preferences, business switch and sign-out.
const emit = defineEmits<{ 'open-settings': [] }>()

const route = useRoute()
const session = useSessionStore()
const modules = useModulesStore()

const accountMenuOpen = ref(false)
const accountMenuRef = ref<HTMLElement | null>(null)

const userEmail = computed(() => session.user?.email || '')
const userInitials = computed(() => {
  if (!userEmail.value) return 'SN'
  const username = userEmail.value.split('@')[0] || ''
  return username.slice(0, 2).toUpperCase() || 'US'
})
const roleLabel = computed(() => {
  if (!session.role) return 'Sin rol'
  if (session.role === 'owner') return 'Propietario'
  if (session.role === 'manager') return 'Encargado'
  return 'Cajero'
})

const toggleAccountMenu = () => {
  accountMenuOpen.value = !accountMenuOpen.value
}

const openSettings = () => {
  accountMenuOpen.value = false
  emit('open-settings')
}

const signOut = async () => {
  accountMenuOpen.value = false
  // The server clears the cookies even if Supabase does not confirm the revocation.
  try {
    const res = await $fetch<{ revoked?: boolean }>('/api/auth/sign-out', { method: 'POST' })
    if (res?.revoked === false) {
      window.alert('Cerraste sesión en este equipo, pero no se pudo confirmar el cierre en el servidor.')
    }
  } catch {
    window.alert('No se pudo contactar al servidor. Vuelve a intentar cerrar sesión.')
    return
  }
  session.reset()
  modules.reset()
  announceSessionChange()
  await navigateTo('/login')
}

const handleDocumentClick = (event: MouseEvent) => {
  const target = event.target as Node | null
  if (target && accountMenuRef.value && !accountMenuRef.value.contains(target)) {
    accountMenuOpen.value = false
  }
}

watch(
  () => route.fullPath,
  () => {
    accountMenuOpen.value = false
  },
)

onMounted(() => document.addEventListener('click', handleDocumentClick))
onBeforeUnmount(() => document.removeEventListener('click', handleDocumentClick))
</script>

<template>
  <div ref="accountMenuRef" class="relative">
    <button class="ui-account-trigger" @click.stop="toggleAccountMenu">
      <span class="ui-user-avatar">{{ userInitials }}</span>
      <span
        class="hidden max-w-[220px] truncate text-sm font-bold text-slate-600 lg:block"
      >
        {{ userEmail || "Sin sesion" }}
      </span>
    </button>

    <transition
      enter-active-class="transition duration-150"
      enter-from-class="opacity-0 -translate-y-1"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-100"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 -translate-y-1"
    >
      <div v-if="accountMenuOpen" class="ui-account-menu">
        <p class="truncate text-sm font-bold text-slate-800">
          {{ userEmail || "Sin sesion" }}
        </p>
        <p class="mt-0.5 text-xs font-medium text-slate-500">
          {{ roleLabel }}
        </p>
        <div class="mt-3 space-y-1.5 border-t border-gray-100 pt-3">
          <button class="ui-account-menu-item" @click="openSettings">
            Preferencias visuales
          </button>
          <NuxtLink
            v-if="session.tenants.length > 1"
            to="/seleccionar-negocio"
            class="ui-account-menu-item block"
          >
            Cambiar negocio
          </NuxtLink>
          <button
            class="ui-account-menu-item text-rose-500 hover:text-rose-600"
            @click="signOut"
          >
            Cerrar sesion
          </button>
        </div>
      </div>
    </transition>
  </div>
</template>
