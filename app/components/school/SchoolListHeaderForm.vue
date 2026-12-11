<script setup lang="ts">
// Selected list: create it when missing, or show its header (WhatsApp toggle, add item) above the items in the slot (F9-T7).
const { loading, listSectionId, listYear, currentList, createList, toggleListActive, openNewItem } =
  useSchoolListsContext();
</script>

<template>
  <div v-if="currentList">
    <!-- List found -->
    <!-- List Header -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
    >
      <div class="flex items-center gap-3">
        <span class="font-bold text-slate-700">Lista {{ listYear }}</span>
        <span
          class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold"
          :class="
            currentList.active
              ? 'bg-emerald-100 text-emerald-700'
              : 'bg-amber-100 text-amber-700'
          "
        >
          {{ currentList.active ? "🟢 Activa en WhatsApp" : "🔴 Inactiva" }}
        </span>
      </div>
      <div class="flex gap-2">
        <button
          class="ui-btn-secondary px-3 py-2 text-sm"
          @click="toggleListActive"
        >
          {{ currentList.active ? "Desactivar" : "Activar" }}
        </button>
        <button class="ui-btn px-3 py-2 text-sm" @click="openNewItem">
          + Agregar ítem
        </button>
      </div>
    </div>

    <slot />
  </div>

  <div
    v-else-if="listSectionId && !loading"
    class="rounded-xl border border-dashed border-slate-300 p-8 text-center"
  >
    <!-- No list found -->
    <p class="text-slate-500">No hay lista activa para esta combinación.</p>
    <button class="ui-btn mt-4" @click="createList">
      Crear lista para {{ listYear }}
    </button>
  </div>
</template>
