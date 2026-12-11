<script setup lang="ts">
// Institution → grade → section → year picker of the lists tab (F9-T7).
const {
  institutions,
  loading,
  listInstitutionId,
  listGrades,
  listGradeId,
  listSections,
  listSectionId,
  listYear,
  loadList,
} = useSchoolListsContext();
</script>

<template>
  <div class="space-y-5">
    <!-- Filters -->
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label class="ui-label">Institución</label>
        <select v-model="listInstitutionId" class="ui-select">
          <option value="">Selecciona...</option>
          <option
            v-for="inst in institutions"
            :key="inst.id"
            :value="inst.id"
          >
            {{ inst.name }}
          </option>
        </select>
      </div>
      <div>
        <label class="ui-label">Grado</label>
        <select
          v-model="listGradeId"
          class="ui-select"
          :disabled="!listInstitutionId"
        >
          <option value="">Selecciona...</option>
          <option v-for="g in listGrades" :key="g.id" :value="g.id">
            {{ g.name }}
          </option>
        </select>
      </div>
      <div>
        <label class="ui-label">Sección</label>
        <select
          v-model="listSectionId"
          class="ui-select"
          :disabled="!listGradeId"
        >
          <option value="">Selecciona...</option>
          <option v-for="s in listSections" :key="s.id" :value="s.id">
            {{ s.name }}
          </option>
        </select>
      </div>
      <div>
        <label class="ui-label">Año</label>
        <input
          v-model.number="listYear"
          type="number"
          class="ui-input"
          min="2024"
          max="2030"
        />
      </div>
    </div>

    <div class="flex gap-3">
      <button
        class="ui-btn"
        :disabled="!listSectionId || loading"
        @click="loadList"
      >
        Cargar lista
      </button>
    </div>
  </div>
</template>
