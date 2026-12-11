import { computed, inject, provide, reactive, ref, watch, type InjectionKey } from "vue";

import { useSchoolHierarchy } from "./schoolLists/hierarchy";
import type { Grade, ItemBrand, ListItem, SchoolList, Section } from "./schoolLists/types";

// State of the school lists screen (hierarchy tabs, list picker, items and brand variants), shared with its components (F9-T7).
export const useSchoolLists = () => {
  const message = ref("");
  const loading = ref(false);
  const hierarchy = useSchoolHierarchy({ message, loading });

  const listInstitutionId = ref("");
  const listGrades = ref<Grade[]>([]);
  const listGradeId = ref("");
  const listSections = ref<Section[]>([]);
  const listSectionId = ref("");
  const listYear = ref(new Date().getFullYear());

  const currentList = ref<SchoolList | null>(null);
  const listItems = ref<ListItem[]>([]);
  const itemBrands = ref<{ [itemId: string]: ItemBrand[] }>({});

  // Item form
  const showItemModal = ref(false);
  const itemForm = reactive({
    id: "",
    item_description: "",
    qty: 1,
    notes: "",
    sort_order: 0,
  });
  const isEditingItem = computed(() => Boolean(itemForm.id));

  // Product search inside item modal for auto-brand
  const itemDescSearch = ref("");
  const itemDescResults = ref<any[]>([]);
  const itemSearchLoading = ref(false);
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  // Products queued to become brand variants when the item is saved.
  // brandId: id de la fila en school_list_item_brands (solo si ya existe en DB)
  const pendingProducts = ref<
    { id: string; name: string; brand: string | null; brandId?: string }[]
  >([]);
  // Snapshot de marcas al abrir el modal de edición (para calcular diff al guardar)
  let originalBrands: ItemBrand[] = [];

  const loadListGrades = async () => {
    if (!listInstitutionId.value) return;
    listGradeId.value = "";
    listSectionId.value = "";
    currentList.value = null;
    listItems.value = [];
    const data = await $fetch<Grade[]>(
      `/api/school/grades?institution_id=${listInstitutionId.value}`,
    );
    listGrades.value = data || [];
  };

  const loadListSections = async () => {
    if (!listGradeId.value) return;
    listSectionId.value = "";
    currentList.value = null;
    listItems.value = [];
    const data = await $fetch<Section[]>(
      `/api/school/sections?grade_id=${listGradeId.value}`,
    );
    listSections.value = data || [];
  };

  const loadList = async () => {
    if (!listInstitutionId.value || !listGradeId.value || !listSectionId.value)
      return;
    loading.value = true;
    message.value = "";
    try {
      const data = await $fetch<{ list: SchoolList | null; items: ListItem[] }>(
        "/api/school/lists",
        {
          query: {
            institution_id: listInstitutionId.value,
            grade_id: listGradeId.value,
            section_id: listSectionId.value,
            year: listYear.value,
          },
        },
      );
      currentList.value = data.list;
      listItems.value = data.items || [];
      itemBrands.value = {};
      for (const item of listItems.value) {
        await loadItemBrands(item.id);
      }
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error cargando lista";
    } finally {
      loading.value = false;
    }
  };

  const createList = async () => {
    loading.value = true;
    message.value = "";
    try {
      const data = await $fetch<SchoolList>("/api/school/lists", {
        method: "POST",
        body: {
          institution_id: listInstitutionId.value,
          grade_id: listGradeId.value,
          section_id: listSectionId.value,
          year: listYear.value,
        },
      });
      currentList.value = data;
      listItems.value = [];
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error creando lista";
    } finally {
      loading.value = false;
    }
  };

  const toggleListActive = async () => {
    if (!currentList.value) return;
    loading.value = true;
    try {
      const updated = await $fetch<SchoolList>("/api/school/lists", {
        method: "PATCH",
        body: { id: currentList.value.id, active: !currentList.value.active },
      });
      currentList.value = updated;
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error actualizando";
    } finally {
      loading.value = false;
    }
  };

  const loadItemBrands = async (itemId: string) => {
    const data = await $fetch<ItemBrand[]>(
      `/api/school/item-brands?item_id=${itemId}`,
    );
    itemBrands.value = { ...itemBrands.value, [itemId]: data || [] };
  };

  const openNewItem = () => {
    Object.assign(itemForm, {
      id: "",
      item_description: "",
      qty: 1,
      notes: "",
      sort_order: listItems.value.length
        ? Math.max(...listItems.value.map((i) => i.sort_order)) + 1
        : 0,
    });
    itemDescSearch.value = "";
    itemDescResults.value = [];
    pendingProducts.value = [];
    message.value = "";
    showItemModal.value = true;
  };

  const editItem = async (item: ListItem) => {
    Object.assign(itemForm, {
      id: item.id,
      item_description: item.item_description,
      qty: item.qty,
      notes: item.notes || "",
      sort_order: item.sort_order,
    });
    itemDescSearch.value = "";
    itemDescResults.value = [];
    message.value = "";

    // Cargar marcas existentes y pre-poblar la lista de productos pendientes
    try {
      const existingBrands = await $fetch<ItemBrand[]>(
        `/api/school/item-brands?item_id=${item.id}`,
      );
      originalBrands = existingBrands || []; // snapshot para el diff
      pendingProducts.value = originalBrands.map((b) => ({
        id: b.product_id,
        name: b.product_name || b.brand,
        brand: b.brand,
        brandId: b.id, // id en school_list_item_brands
      }));
    } catch {
      originalBrands = [];
      pendingProducts.value = [];
    }

    showItemModal.value = true;
  };

  const searchItemProducts = () => {
    // Cancelar búsqueda anterior
    if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

    const q = itemDescSearch.value.trim();
    if (q.length < 2) {
      itemDescResults.value = [];
      itemSearchLoading.value = false;
      return;
    }

    // Mostrar spinner inmediatamente para feedback visual
    itemSearchLoading.value = true;

    // Esperar 300ms antes de lanzar la petición (debounce)
    searchDebounceTimer = setTimeout(async () => {
      try {
        const data = await $fetch<any[]>("/api/products/search", {
          query: { q },
        });
        itemDescResults.value = data || [];
      } catch {
        itemDescResults.value = [];
      } finally {
        itemSearchLoading.value = false;
      }
    }, 300);
  };

  const addProductToItem = (product: any) => {
    // Fill description with first product if empty
    if (!itemForm.item_description) itemForm.item_description = product.name;
    // Queue product for auto-brand creation (avoid duplicates)
    if (!pendingProducts.value.find((p) => p.id === product.id)) {
      pendingProducts.value.push({
        id: product.id,
        name: product.name,
        brand: product.brand || null,
      });
    }
  };

  const removePendingProduct = (productId: string) => {
    pendingProducts.value = pendingProducts.value.filter(
      (p) => p.id !== productId,
    );
  };

  const saveItem = async () => {
    if (!currentList.value) return;
    loading.value = true;
    message.value = "";
    try {
      const savedItem = await $fetch<ListItem>("/api/school/list-items", {
        method: "POST",
        body: {
          id: itemForm.id || undefined,
          list_id: currentList.value.id,
          item_description: itemForm.item_description,
          qty: itemForm.qty,
          notes: itemForm.notes || null,
          sort_order: itemForm.sort_order,
        },
      });

      // ── Marcas: reemplazo completo ────────────────────────────────────
      // Si es edición, borrar todas las marcas existentes de una sola vez;
      // luego insertar las que están actualmente en pendingProducts.
      if (itemForm.id) {
        await $fetch(`/api/school/item-brands?item_id=${savedItem.id}`, {
          method: "DELETE",
        });
      }
      for (const p of pendingProducts.value) {
        await $fetch("/api/school/item-brands", {
          method: "POST",
          body: {
            item_id: savedItem.id,
            product_id: p.id,
            brand: p.brand || p.name,
          },
        });
      }

      showItemModal.value = false;
      await loadList();
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error guardando ítem";
    } finally {
      loading.value = false;
    }
  };

  const deleteItem = async (itemId: string) => {
    if (!confirm("¿Eliminar este ítem?")) return;
    loading.value = true;
    try {
      await $fetch(`/api/school/list-items?id=${itemId}`, { method: "DELETE" });
      await loadList();
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error eliminando";
    } finally {
      loading.value = false;
    }
  };

  const deleteBrand = async (brand: ItemBrand) => {
    if (!confirm("¿Eliminar esta variante de marca?")) return;
    loading.value = true;
    try {
      await $fetch(`/api/school/item-brands?id=${brand.id}`, {
        method: "DELETE",
      });
      await loadItemBrands(brand.item_id);
    } catch (e: any) {
      message.value = e?.data?.statusMessage || "Error eliminando";
    } finally {
      loading.value = false;
    }
  };

  watch(listInstitutionId, loadListGrades);
  watch(listGradeId, loadListSections);

  return {
    ...hierarchy,
    message,
    loading,
    listInstitutionId,
    listGrades,
    listGradeId,
    listSections,
    listSectionId,
    listYear,
    currentList,
    listItems,
    itemBrands,
    showItemModal,
    itemForm,
    isEditingItem,
    itemDescSearch,
    itemDescResults,
    itemSearchLoading,
    pendingProducts,
    loadList,
    createList,
    toggleListActive,
    openNewItem,
    editItem,
    searchItemProducts,
    addProductToItem,
    removePendingProduct,
    saveItem,
    deleteItem,
    deleteBrand,
  };
};

export type SchoolListsScreen = ReturnType<typeof useSchoolLists>;

const SCHOOL_LISTS_KEY: InjectionKey<SchoolListsScreen> = Symbol("schoolLists");

export const provideSchoolLists = () => {
  const screen = useSchoolLists();
  provide(SCHOOL_LISTS_KEY, screen);
  return screen;
};

export const useSchoolListsContext = () => {
  const screen = inject(SCHOOL_LISTS_KEY);
  if (!screen) throw new Error("useSchoolListsContext() needs provideSchoolLists() in the school lists page");
  return screen;
};
