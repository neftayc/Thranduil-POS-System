<script setup lang="ts">
// Side panel to pick the interface theme (saved per browser).
const open = defineModel<boolean>('open', { default: false })

const { themes, activeTheme, setTheme } = useTheme()

const themeCardClass = (themeId: string) =>
  activeTheme.value === themeId
    ? 'border-indigo-500 bg-indigo-50/70 shadow-md shadow-indigo-500/10'
    : 'border-gray-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30'
</script>

<template>
  <transition
    enter-active-class="transition duration-200"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div v-if="open" class="fixed inset-0 z-60">
      <button
        class="absolute inset-0 bg-slate-900/55"
        aria-label="Cerrar ajustes"
        @click="open = false"
      />

      <aside
        class="absolute inset-y-0 right-0 w-full max-w-xl overflow-y-auto border-l border-gray-200 bg-white p-5 shadow-2xl"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <p
              class="text-xs font-bold uppercase tracking-[0.16em] text-slate-500"
            >
              Preferencias
            </p>
            <h3 class="mt-1 text-xl font-display text-slate-800">
              Temas de interfaz
            </h3>
            <p class="mt-2 text-sm text-slate-500">
              Aplica una direccion visual distinta para toda la aplicacion.
            </p>
          </div>
          <button
            class="ui-btn-secondary px-3 py-2"
            @click="open = false"
          >
            Cerrar
          </button>
        </div>

        <div class="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            v-for="theme in themes"
            :key="theme.id"
            class="rounded-2xl border p-4 text-left transition"
            :class="themeCardClass(theme.id)"
            @click="setTheme(theme.id)"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <p class="text-sm font-semibold text-slate-800">
                  {{ theme.name }}
                </p>
                <p class="mt-1 text-xs text-slate-500">
                  {{ theme.description }}
                </p>
              </div>
              <span
                class="rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide"
                :class="
                  activeTheme === theme.id
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                    : 'border-gray-200 text-slate-500'
                "
              >
                {{ activeTheme === theme.id ? "Activo" : "Aplicar" }}
              </span>
            </div>

            <div class="mt-3 flex items-center gap-2">
              <span
                v-for="(swatch, idx) in theme.swatches"
                :key="`${theme.id}-${idx}`"
                class="h-6 w-6 rounded-full border border-white/20"
                :style="{ backgroundColor: swatch }"
              />
            </div>
          </button>
        </div>

        <div
          class="mt-5 rounded-xl border border-gray-200 bg-slate-50 p-3 text-xs text-slate-500"
        >
          El tema seleccionado se guarda localmente para este navegador.
        </div>
      </aside>
    </div>
  </transition>
</template>
