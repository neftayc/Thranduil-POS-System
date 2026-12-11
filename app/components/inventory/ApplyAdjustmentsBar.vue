<script setup lang="ts">
const { saving, session, summary, applySelectedAdjustments, resetAllDrafts, canManage } = useInventoryCountContext()
</script>

<template>
  <div v-if="session" class="inventory-mobile-sticky xl:hidden">
    <div class="inventory-mobile-sticky-inner">
      <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Ajustes pendientes: {{ summary.changedRows }}
      </p>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <button class="ui-btn-secondary w-full py-2.5!" @click="resetAllDrafts">Reiniciar</button>
        <button
          v-if="canManage"
          class="ui-btn w-full py-2.5!"
          :disabled="saving || !summary.changedRows"
          @click="applySelectedAdjustments"
        >
          {{ saving ? 'Aplicando...' : `Aplicar (${summary.changedRows})` }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.inventory-mobile-sticky {
  bottom: 0;
  left: 0;
  padding: 0.75rem;
  position: fixed;
  right: 0;
  z-index: 30;
}

.inventory-mobile-sticky-inner {
  backdrop-filter: blur(8px);
  background: rgba(248, 250, 252, 0.95);
  border: 1px solid #e2e8f0;
  border-radius: 1rem;
  margin: 0 auto;
  max-width: 900px;
  padding: 0.75rem;
}

@supports (padding: max(0px)) {
  .inventory-mobile-sticky {
    padding-bottom: max(0.75rem, env(safe-area-inset-bottom));
  }
}
</style>
