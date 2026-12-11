<script setup lang="ts">
// Second tab of the school lists screen: grades and sections of an institution, with their edit modals (F9-T7).
const {
  institutions,
  loading,
  selectedInstitutionId,
  grades,
  sections,
  expandedGrade,
  showGradeModal,
  gradeForm,
  isEditingGrade,
  showSectionModal,
  sectionForm,
  toggleGrade,
  openNewGrade,
  editGrade,
  saveGrade,
  openNewSection,
  editSection,
  saveSection,
} = useSchoolListsContext();

const levelLabel = (level: string) =>
  ({ inicial: "Inicial", primaria: "Primaria", secundaria: "Secundaria" })[
    level
  ] || level;
</script>

<template>
  <section class="ui-card card-hover space-y-5">
    <div class="flex flex-wrap items-end gap-4">
      <div class="flex-1 min-w-[200px]">
        <label class="ui-label">Institución</label>
        <select v-model="selectedInstitutionId" class="ui-select">
          <option value="">Selecciona una institución...</option>
          <option
            v-for="inst in institutions"
            :key="inst.id"
            :value="inst.id"
          >
            {{ inst.name }}
          </option>
        </select>
      </div>
      <button
        v-if="selectedInstitutionId"
        class="ui-btn"
        @click="openNewGrade"
      >
        + Nuevo grado
      </button>
    </div>

    <div v-if="selectedInstitutionId">
      <div
        v-for="grade in grades"
        :key="grade.id"
        class="mb-3 rounded-xl border border-slate-200"
      >
        <!-- Grade Header -->
        <div
          class="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 cursor-pointer"
          @click="toggleGrade(grade.id)"
        >
          <div class="flex items-center gap-3">
            <span class="text-sm font-black text-indigo-600">{{
              levelLabel(grade.level)
            }}</span>
            <span class="font-semibold text-slate-800">{{ grade.name }}</span>
            <span class="text-xs text-slate-400"
              >(orden: {{ grade.sort_order }})</span
            >
            <span
              class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold"
              :class="
                grade.active
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              "
            >
              {{ grade.active ? "Activo" : "Inactivo" }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <button
              class="ui-btn-secondary px-2 py-1 text-xs"
              @click.stop="editGrade(grade)"
            >
              Editar
            </button>
            <button
              class="ui-btn px-2 py-1 text-xs"
              @click.stop="openNewSection(grade.id)"
            >
              + Sección
            </button>
            <svg
              class="h-4 w-4 text-slate-400 transition-transform"
              :class="expandedGrade === grade.id ? 'rotate-180' : ''"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </div>
        </div>

        <!-- Sections -->
        <div v-if="expandedGrade === grade.id" class="px-4 py-3">
          <div v-if="sections[grade.id]?.length" class="flex flex-wrap gap-2">
            <div
              v-for="sec in sections[grade.id]"
              :key="sec.id"
              class="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <span class="font-bold text-slate-700"
                >Sección {{ sec.name }}</span
              >
              <span
                class="inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold"
                :class="
                  sec.active
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                "
              >
                {{ sec.active ? "✓" : "✗" }}
              </span>
              <button
                class="text-xs text-slate-400 hover:text-indigo-600"
                @click="editSection(sec)"
              >
                Editar
              </button>
            </div>
          </div>
          <p v-else class="text-sm text-slate-400">
            No hay secciones. Añade una con el botón "Sección".
          </p>
        </div>
      </div>
      <p v-if="!grades.length && !loading" class="ui-empty-state">
        No hay grados para esta institución.
      </p>
    </div>
    <p v-else class="ui-empty-state">
      Selecciona una institución para ver y gestionar sus grados.
    </p>

    <Teleport to="body">
      <!-- Grade Modal -->
      <div
        v-if="showGradeModal"
        class="fixed inset-0 z-1000 flex items-center justify-center p-4"
      >
        <button
          class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
          @click="showGradeModal = false"
        />
        <section
          class="relative w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl"
        >
          <h3 class="ui-heading">
            {{ isEditingGrade ? "Editar grado" : "Nuevo grado" }}
          </h3>
          <div class="mt-4 space-y-3">
            <div>
              <label class="ui-label">Nivel</label>
              <select v-model="gradeForm.level" class="ui-select">
                <option value="inicial">Inicial</option>
                <option value="primaria">Primaria</option>
                <option value="secundaria">Secundaria</option>
              </select>
            </div>
            <div>
              <label class="ui-label">Nombre</label>
              <input
                v-model="gradeForm.name"
                type="text"
                class="ui-input"
                placeholder="Ej: 1er Grado, 3 Años"
              />
            </div>
            <div>
              <label class="ui-label">Orden de visualización</label>
              <input
                v-model.number="gradeForm.sort_order"
                type="number"
                class="ui-input"
                min="0"
              />
            </div>
            <div class="flex items-center gap-2">
              <input
                id="gradeActive"
                v-model="gradeForm.active"
                type="checkbox"
                class="h-4 w-4 rounded-sm border-slate-300 text-indigo-600"
              />
              <label for="gradeActive" class="text-sm font-medium text-slate-700"
                >Activo</label
              >
            </div>
          </div>
          <div class="mt-5 flex justify-end gap-3">
            <button class="ui-btn-secondary" @click="showGradeModal = false">
              Cancelar
            </button>
            <button
              class="ui-btn"
              :disabled="loading || !gradeForm.name"
              @click="saveGrade"
            >
              {{ loading ? "Guardando..." : "Guardar" }}
            </button>
          </div>
        </section>
      </div>

      <!-- Section Modal -->
      <div
        v-if="showSectionModal"
        class="fixed inset-0 z-1000 flex items-center justify-center p-4"
      >
        <button
          class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
          @click="showSectionModal = false"
        />
        <section
          class="relative w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl"
        >
          <h3 class="ui-heading">
            {{ sectionForm.id ? "Editar sección" : "Nueva sección" }}
          </h3>
          <div class="mt-4 space-y-3">
            <div>
              <label class="ui-label">Nombre de sección</label>
              <input
                v-model="sectionForm.name"
                type="text"
                class="ui-input"
                placeholder="Ej: A, B, Única"
              />
            </div>
            <div class="flex items-center gap-2">
              <input
                id="secActive"
                v-model="sectionForm.active"
                type="checkbox"
                class="h-4 w-4 rounded-sm border-slate-300 text-indigo-600"
              />
              <label for="secActive" class="text-sm font-medium text-slate-700"
                >Activa</label
              >
            </div>
          </div>
          <div class="mt-5 flex justify-end gap-3">
            <button class="ui-btn-secondary" @click="showSectionModal = false">
              Cancelar
            </button>
            <button
              class="ui-btn"
              :disabled="loading || !sectionForm.name"
              @click="saveSection"
            >
              {{ loading ? "Guardando..." : "Guardar" }}
            </button>
          </div>
        </section>
      </div>
    </Teleport>
  </section>
</template>
