import { computed, reactive, ref, watch, type Ref } from "vue";

import type { Grade, Institution, Section } from "./types";

// Institutions, grades and sections of the school lists screen (first two tabs), with their edit modals (F9-T7).
export const useSchoolHierarchy = ({ message, loading }: { message: Ref<string>; loading: Ref<boolean> }) => {
  const institutions = ref<Institution[]>([]);
  const showInstModal = ref(false);
  const instForm = reactive({ id: "", name: "", short_name: "", active: true });
  const isEditingInst = computed(() => Boolean(instForm.id));

  const loadInstitutions = async () => {
    loading.value = true;
    try {
      const data = await $fetch<Institution[]>("/api/school/institutions");
      institutions.value = data || [];
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error cargando instituciones";
    } finally {
      loading.value = false;
    }
  };

  const openNewInst = () => {
    Object.assign(instForm, { id: "", name: "", short_name: "", active: true });
    message.value = "";
    showInstModal.value = true;
  };

  const editInst = (inst: Institution) => {
    Object.assign(instForm, {
      id: inst.id,
      name: inst.name,
      short_name: inst.short_name || "",
      active: inst.active,
    });
    message.value = "";
    showInstModal.value = true;
  };

  const saveInst = async () => {
    loading.value = true;
    message.value = "";
    try {
      await $fetch("/api/school/institutions", {
        method: "POST",
        body: {
          id: instForm.id || undefined,
          name: instForm.name,
          short_name: instForm.short_name || null,
          active: instForm.active,
        },
      });
      showInstModal.value = false;
      await loadInstitutions();
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error guardando";
    } finally {
      loading.value = false;
    }
  };

  // ──────────────────────────────────────────────
  // Tab 2: Grades & Sections
  // ──────────────────────────────────────────────
  const selectedInstitutionId = ref("");
  const grades = ref<Grade[]>([]);
  const sections = ref<{ [gradeId: string]: Section[] }>({});
  const expandedGrade = ref("");

  const showGradeModal = ref(false);
  const gradeForm = reactive({
    id: "",
    name: "",
    level: "primaria",
    sort_order: 0,
    active: true,
  });
  const isEditingGrade = computed(() => Boolean(gradeForm.id));

  const showSectionModal = ref(false);
  const sectionForm = reactive({ id: "", grade_id: "", name: "", active: true });

  const loadGrades = async () => {
    if (!selectedInstitutionId.value) return;
    loading.value = true;
    try {
      const data = await $fetch<Grade[]>(
        `/api/school/grades?institution_id=${selectedInstitutionId.value}`,
      );
      grades.value = data || [];
      sections.value = {};
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error cargando grados";
    } finally {
      loading.value = false;
    }
  };

  const loadSections = async (gradeId: string) => {
    try {
      const data = await $fetch<Section[]>(
        `/api/school/sections?grade_id=${gradeId}`,
      );
      sections.value = { ...sections.value, [gradeId]: data || [] };
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error cargando secciones";
    }
  };

  const toggleGrade = async (gradeId: string) => {
    if (expandedGrade.value === gradeId) {
      expandedGrade.value = "";
      return;
    }
    expandedGrade.value = gradeId;
    if (!sections.value[gradeId]) await loadSections(gradeId);
  };

  const openNewGrade = () => {
    Object.assign(gradeForm, {
      id: "",
      name: "",
      level: "primaria",
      sort_order: grades.value.length,
      active: true,
    });
    message.value = "";
    showGradeModal.value = true;
  };

  const editGrade = (g: Grade) => {
    Object.assign(gradeForm, {
      id: g.id,
      name: g.name,
      level: g.level,
      sort_order: g.sort_order,
      active: g.active,
    });
    message.value = "";
    showGradeModal.value = true;
  };

  const saveGrade = async () => {
    loading.value = true;
    message.value = "";
    try {
      await $fetch("/api/school/grades", {
        method: "POST",
        body: {
          id: gradeForm.id || undefined,
          institution_id: selectedInstitutionId.value,
          name: gradeForm.name,
          level: gradeForm.level,
          sort_order: gradeForm.sort_order,
          active: gradeForm.active,
        },
      });
      showGradeModal.value = false;
      await loadGrades();
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error guardando";
    } finally {
      loading.value = false;
    }
  };

  const openNewSection = (gradeId: string) => {
    Object.assign(sectionForm, {
      id: "",
      grade_id: gradeId,
      name: "",
      active: true,
    });
    message.value = "";
    showSectionModal.value = true;
  };

  const editSection = (s: Section) => {
    Object.assign(sectionForm, {
      id: s.id,
      grade_id: s.grade_id,
      name: s.name,
      active: s.active,
    });
    message.value = "";
    showSectionModal.value = true;
  };

  const saveSection = async () => {
    loading.value = true;
    message.value = "";
    try {
      await $fetch("/api/school/sections", {
        method: "POST",
        body: {
          id: sectionForm.id || undefined,
          grade_id: sectionForm.grade_id,
          name: sectionForm.name,
          active: sectionForm.active,
        },
      });
      showSectionModal.value = false;
      await loadSections(sectionForm.grade_id);
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error guardando";
    } finally {
      loading.value = false;
    }
  };

  watch(selectedInstitutionId, loadGrades);

  return {
    institutions,
    showInstModal,
    instForm,
    isEditingInst,
    loadInstitutions,
    openNewInst,
    editInst,
    saveInst,
    selectedInstitutionId,
    grades,
    sections,
    expandedGrade,
    showGradeModal,
    gradeForm,
    isEditingGrade,
    showSectionModal,
    sectionForm,
    loadGrades,
    toggleGrade,
    openNewGrade,
    editGrade,
    saveGrade,
    openNewSection,
    editSection,
    saveSection,
  };
};
