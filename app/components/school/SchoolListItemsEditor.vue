<script setup lang="ts">
// Items of the selected list with their brand chips, and the add/edit item modal (F9-T7).
const {
  loading,
  listItems,
  itemBrands,
  showItemModal,
  itemForm,
  isEditingItem,
  pendingProducts,
  editItem,
  saveItem,
  deleteItem,
  deleteBrand,
} = useSchoolListsContext();
</script>

<template>
  <div>
    <!-- List Items -->
    <div class="mt-4 space-y-3">
      <div
        v-for="item in listItems"
        :key="item.id"
        class="rounded-xl border border-slate-200 bg-white"
      >
        <!-- Item row -->
        <div class="flex items-center justify-between gap-3 px-4 py-3">
          <div class="flex items-center gap-3 min-w-0">
            <span
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700"
            >
              {{ item.sort_order }}
            </span>
            <div class="min-w-0">
              <p class="font-semibold text-slate-800 truncate">
                {{ item.item_description }}
              </p>
              <p class="text-xs text-slate-400">
                Cantidad: <strong>{{ item.qty }}</strong
                >{{ item.notes ? ` · ${item.notes}` : "" }}
              </p>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <button
              class="ui-btn-secondary px-2 py-1 text-xs"
              @click="editItem(item)"
            >
              Editar
            </button>
            <button
              class="px-2 py-1 text-xs font-semibold text-rose-500 hover:text-rose-700"
              @click="deleteItem(item.id)"
            >
              Eliminar
            </button>
          </div>
        </div>

        <!-- Brand variants -->
        <div class="border-t border-slate-100 px-4 py-2">
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="text-xs font-bold text-slate-400 uppercase tracking-wider"
              >Marcas:</span
            >
            <div
              v-for="b in itemBrands[item.id]"
              :key="b.id"
              class="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs text-slate-600"
            >
              <span>{{ b.brand }}</span>
              <button
                class="ml-1 text-slate-300 hover:text-rose-500"
                @click="deleteBrand(b)"
              >
                ×
              </button>
            </div>
          </div>
          <p
            v-if="!itemBrands[item.id]?.length"
            class="text-xs text-amber-500 mt-1"
          >
            ⚠️ Sin marcas configuradas. Agrega al menos una marca (default).
          </p>
        </div>
      </div>
    </div>
    <p v-if="!listItems.length" class="ui-empty-state mt-4">
      La lista no tiene ítems. Agrega útiles con el botón de arriba.
    </p>

    <Teleport to="body">
      <!-- List Item Modal -->
      <div
        v-if="showItemModal"
        class="fixed inset-0 z-1000 flex items-center justify-center p-4"
      >
        <button
          class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
          @click="showItemModal = false"
        />
        <section
          class="relative w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl"
        >
          <h3 class="ui-heading">
            {{ isEditingItem ? "Editar ítem" : "Nuevo ítem de lista" }}
          </h3>
          <div class="mt-4 space-y-4">
            <SchoolBrandVariantsEditor />

            <!-- Description (editable, auto-filled by first product) -->
            <div>
              <label class="ui-label"
                >Descripción del útil
                <span class="text-slate-400">(editable)</span></label
              >
              <input
                v-model="itemForm.item_description"
                type="text"
                class="ui-input"
                placeholder="Ej: Cuaderno rayado A4 – se llena automáticamente"
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="ui-label">Cantidad</label>
                <input
                  v-model.number="itemForm.qty"
                  type="number"
                  class="ui-input"
                  min="1"
                />
              </div>
              <div>
                <label class="ui-label">Orden</label>
                <input
                  v-model.number="itemForm.sort_order"
                  type="number"
                  class="ui-input"
                  min="0"
                />
              </div>
            </div>

            <div>
              <label class="ui-label"
                >Notas <span class="text-slate-400">(opcional)</span></label
              >
              <input
                v-model="itemForm.notes"
                type="text"
                class="ui-input"
                placeholder="Ej: Con espiral, 100 hojas"
              />
            </div>
          </div>
          <div class="mt-5 flex justify-end gap-3">
            <button class="ui-btn-secondary" @click="showItemModal = false">
              Cancelar
            </button>
            <button
              class="ui-btn"
              :disabled="loading || !itemForm.item_description"
              @click="saveItem"
            >
              {{
                loading
                  ? "Guardando..."
                  : pendingProducts.length
                    ? `Guardar + ${pendingProducts.length} marca(s)`
                    : "Guardar"
              }}
            </button>
          </div>
        </section>
      </div>
    </Teleport>
  </div>
</template>
