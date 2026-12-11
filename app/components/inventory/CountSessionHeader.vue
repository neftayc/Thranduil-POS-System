<script setup lang="ts">
const {
  canManage, session, sessionNotes, closedSummary, sessionSummary, exportingSession, closingSession,
  startSession, exportSessionReport, closeSession
} = useInventoryCountContext()
</script>

<template>
  <section class="ui-card">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 class="ui-heading">Sesión de conteo</h2>
        <p class="ui-subtitle">Motivo obligatorio por ajuste y reconteo cuando la diferencia es alta.</p>
      </div>

      <div class="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:gap-3">
        <button
          v-if="!session"
          class="ui-btn w-full sm:w-auto"
          @click="startSession"
        >
          Iniciar sesión
        </button>
        <button
          v-if="session"
          class="ui-btn-secondary w-full sm:w-auto"
          :disabled="exportingSession"
          @click="exportSessionReport"
        >
          {{ exportingSession ? 'Exportando...' : 'Exportar reporte' }}
        </button>
        <p v-if="session && !canManage" class="text-xs text-slate-500">
          Registra el conteo. Un encargado o el dueño aplica los ajustes y cierra la sesión.
        </p>
        <button
          v-if="session && canManage"
          class="ui-btn w-full sm:w-auto"
          :disabled="closingSession"
          @click="closeSession"
        >
          {{ closingSession ? 'Cerrando...' : 'Cerrar sesión' }}
        </button>
      </div>
    </div>

    <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <div class="ui-subcard p-3">
        <p class="text-xs text-slate-400">Estado</p>
        <p class="mt-1 font-semibold text-slate-800">
          {{ session ? `Abierta (${session.code})` : 'Sin sesión abierta' }}
        </p>
        <p v-if="session?.opened_at" class="mt-1 text-xs text-slate-400">
          Inicio: {{ formatDateTime(session.opened_at, { fields: DATE_FIELDS.numericDateTime }) }}
        </p>
      </div>

      <div class="ui-subcard p-3">
        <p class="text-xs text-slate-400">Productos ajustados</p>
        <p class="mt-1 font-semibold text-slate-800">{{ sessionSummary.adjustedItems }}</p>
        <p class="mt-1 text-xs text-slate-400">Unidades netas: {{ sessionSummary.netUnits }}</p>
      </div>

      <div class="ui-subcard p-3">
        <p class="text-xs text-slate-400">Impacto valorizado</p>
        <p class="mt-1 font-semibold" :class="sessionSummary.netValue < 0 ? 'text-rose-500' : 'text-emerald-500'">
          {{ formatMoney(sessionSummary.netValue) }}
        </p>
        <p class="mt-1 text-xs text-slate-400">Merma registrada: {{ sessionSummary.nonSellable }}</p>
      </div>
    </div>

    <div class="mt-4">
      <label class="ui-label">Notas de sesión</label>
      <textarea
        v-model="sessionNotes"
        class="ui-textarea"
        placeholder="Ejemplo: Conteo general febrero, incluye merma por productos dañados"
      ></textarea>
    </div>

    <div v-if="closedSummary" class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-600">
      Sesión {{ closedSummary.code }} cerrada ({{ formatDateTime(closedSummary.closedAt, { fields: DATE_FIELDS.numericDateTime }) }}). Productos ajustados: {{ closedSummary.adjustedItems }}.
    </div>
  </section>
</template>
