<script setup lang="ts">
// App shell: sidebar, top bar and the page area.
const route = useRoute()

const mobileMenuOpen = ref(false)
const settingsOpen = ref(false)
const isSalesPage = computed(() => route.path === '/sales')

const openSettings = () => {
  mobileMenuOpen.value = false
  settingsOpen.value = true
}

watch(
  () => route.fullPath,
  () => {
    mobileMenuOpen.value = false
    settingsOpen.value = false
  },
)
</script>

<template>
  <div class="flex h-screen overflow-hidden bg-slate-50 text-slate-800">
    <LayoutAppSidebar v-model:mobile-open="mobileMenuOpen" @open-settings="openSettings" />

    <section class="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-slate-50">
      <div
        class="pointer-events-none absolute top-0 left-0 h-64 w-full bg-linear-to-b from-white to-transparent"
      />

      <LayoutAppHeader @open-menu="mobileMenuOpen = true" @open-settings="openSettings" />

      <main
        class="relative z-10 flex-1"
        :class="isSalesPage ? 'overflow-hidden p-3 sm:p-4 lg:p-5' : 'overflow-y-auto p-4 sm:p-6 lg:p-8'"
      >
        <div
          class="mx-auto w-full"
          :class="isSalesPage ? 'h-full min-h-0 max-w-[1860px]' : 'max-w-[1600px]'"
        >
          <slot />
        </div>
      </main>
    </section>

    <LayoutThemeSettings v-model:open="settingsOpen" />
  </div>
</template>
