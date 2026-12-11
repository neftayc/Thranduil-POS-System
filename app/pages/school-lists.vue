<script setup lang="ts">
definePageMeta({ permission: 'school_lists.edit' })

// School lists page: the tabs live in components/school and share their state through useSchoolLists (F9-T7).
const { message, loadInstitutions } = provideSchoolLists();
const activeTab = ref<"institutions" | "grades" | "lists">("institutions");

onMounted(loadInstitutions);
</script>

<template>
  <div class="space-y-6">
    <!-- Tabs -->
    <section class="ui-card card-hover">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 class="ui-heading">Listas Escolares</h2>
          <p class="ui-subtitle">
            Gestiona colegios, grados, secciones y listas de útiles para
            WhatsApp.
          </p>
        </div>
      </div>

      <div
        v-if="message"
        class="mt-4"
        :class="
          message.toLowerCase().includes('error')
            ? 'ui-alert-error'
            : 'ui-alert'
        "
      >
        {{ message }}
      </div>

      <!-- Tab Nav -->
      <div class="mt-5 flex gap-1 rounded-xl bg-slate-100 p-1">
        <button
          v-for="tab in [
            { id: 'institutions', label: '🏫 Instituciones' },
            { id: 'grades', label: '📚 Grados & Secciones' },
            { id: 'lists', label: '📋 Listas de Útiles' },
          ]"
          :key="tab.id"
          class="flex-1 rounded-lg py-2 text-sm font-semibold transition"
          :class="
            activeTab === tab.id
              ? 'bg-white text-indigo-700 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          "
          @click="activeTab = tab.id as any"
        >
          {{ tab.label }}
        </button>
      </div>
    </section>

    <SchoolInstitutionsTab v-if="activeTab === 'institutions'" />

    <SchoolGradesTab v-if="activeTab === 'grades'" />

    <section v-if="activeTab === 'lists'" class="ui-card card-hover space-y-5">
      <SchoolHierarchyPicker />
      <SchoolListHeaderForm>
        <SchoolListItemsEditor />
      </SchoolListHeaderForm>
    </section>
  </div>
</template>
