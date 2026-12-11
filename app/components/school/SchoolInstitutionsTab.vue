<script setup lang="ts">
// First tab of the school lists screen: institutions and their edit modal (F9-T7).
const { institutions, loading, showInstModal, instForm, isEditingInst, openNewInst, editInst, saveInst } =
  useSchoolListsContext();
</script>

<template>
  <section class="ui-card card-hover">
    <div class="flex items-center justify-between gap-3">
      <h3 class="text-base font-bold text-slate-700">
        Instituciones registradas
      </h3>
      <button class="ui-btn" @click="openNewInst">+ Nueva institución</button>
    </div>

    <div class="ui-table-wrap mt-5">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Alias WhatsApp</th>
            <th>Estado</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="inst in institutions" :key="inst.id">
            <td class="font-semibold text-slate-800">{{ inst.name }}</td>
            <td class="text-slate-500">{{ inst.short_name || "-" }}</td>
            <td>
              <span
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold"
                :class="
                  inst.active
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                "
              >
                {{ inst.active ? "Activo" : "Inactivo" }}
              </span>
            </td>
            <td>
              <button
                class="ui-btn-secondary px-3 py-2"
                @click="editInst(inst)"
              >
                Editar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!institutions.length && !loading" class="ui-empty-state mt-4">
      No hay instituciones registradas.
    </p>

    <Teleport to="body">
      <!-- Institution Modal -->
      <div
        v-if="showInstModal"
        class="fixed inset-0 z-1000 flex items-center justify-center p-4"
      >
        <button
          class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
          @click="showInstModal = false"
        />
        <section
          class="relative w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl"
        >
          <h3 class="ui-heading">
            {{ isEditingInst ? "Editar institución" : "Nueva institución" }}
          </h3>
          <div class="mt-4 space-y-3">
            <div>
              <label class="ui-label">Nombre completo</label>
              <input
                v-model="instForm.name"
                type="text"
                class="ui-input"
                placeholder="Ej: Colegio Los Pinos"
              />
            </div>
            <div>
              <label class="ui-label"
                >Alias para WhatsApp
                <span class="text-slate-400">(opcional, más corto)</span></label
              >
              <input
                v-model="instForm.short_name"
                type="text"
                class="ui-input"
                placeholder="Ej: Los Pinos"
              />
            </div>
            <div class="flex items-center gap-2">
              <input
                id="instActive"
                v-model="instForm.active"
                type="checkbox"
                class="h-4 w-4 rounded-sm border-slate-300 text-indigo-600"
              />
              <label for="instActive" class="text-sm font-medium text-slate-700"
                >Activa (visible en WhatsApp)</label
              >
            </div>
          </div>
          <div class="mt-5 flex justify-end gap-3">
            <button class="ui-btn-secondary" @click="showInstModal = false">
              Cancelar
            </button>
            <button
              class="ui-btn"
              :disabled="loading || !instForm.name"
              @click="saveInst"
            >
              {{ loading ? "Guardando..." : "Guardar" }}
            </button>
          </div>
        </section>
      </div>
    </Teleport>
  </section>
</template>
