<script setup lang="ts">
import { BOX_COLORS, BOX_TYPES, COVER_COLORS, useSchoolOrder } from '~/composables/utiles/useSchoolOrder'

// Step 3: notebook cover, packaging and the student's name.
const { coverColor, boxType, boxColor, studentName, addStudentName, step } = useSchoolOrder()

const chipClass = (active: boolean) =>
  active ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600 hover:border-indigo-200'
</script>

<template>
  <div class="space-y-4">
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
      <h3 class="font-extrabold text-slate-800 text-lg">Personalizar presentación</h3>

      <div>
        <p class="mb-3 text-sm font-bold text-slate-700">Color de forro de cuadernos</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="c in COVER_COLORS"
            :key="c.id"
            class="flex items-center gap-2 rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition-all"
            :class="chipClass(coverColor === c.id)"
            @click="coverColor = c.id"
          >
            <span class="h-4 w-4 rounded-full border border-white shadow-xs shrink-0" :style="{ backgroundColor: c.hex }" />
            {{ c.label }}
          </button>
        </div>
      </div>

      <div>
        <p class="mb-3 text-sm font-bold text-slate-700">Tipo de empaque</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="t in BOX_TYPES"
            :key="t.id"
            class="rounded-xl border-2 px-4 py-3 text-left transition-all"
            :class="boxType === t.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:border-indigo-200'"
            @click="boxType = t.id"
          >
            <p class="text-sm font-bold text-slate-800">{{ t.label }}</p>
            <p class="text-xs text-slate-500">{{ t.desc }}</p>
          </button>
        </div>
      </div>

      <div v-if="boxType !== 'sin_empaque'">
        <p class="mb-3 text-sm font-bold text-slate-700">Color de {{ boxType === 'caja' ? 'caja' : 'bolsa' }}</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="c in BOX_COLORS"
            :key="c.id"
            class="flex items-center gap-2 rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition-all"
            :class="chipClass(boxColor === c.id)"
            @click="boxColor = c.id"
          >
            <span class="h-4 w-4 rounded-full border border-slate-200 shadow-xs shrink-0" :style="{ backgroundColor: c.hex }" />
            {{ c.label }}
          </button>
        </div>
      </div>

      <div>
        <div class="flex items-center gap-3 mb-3">
          <USwitch v-model="addStudentName" />
          <p class="text-sm font-bold text-slate-700">Agregar nombre del alumno</p>
        </div>
        <input v-if="addStudentName" v-model="studentName" type="text" placeholder="Ej: María González – 3° Primaria" class="ui-input w-full max-w-md">
      </div>
    </div>

    <div class="flex justify-between">
      <button class="ui-btn-secondary" @click="step = 2">← Volver</button>
      <button class="ui-btn h-11! px-8!" @click="step = 4">Ver vista previa →</button>
    </div>
  </div>
</template>
