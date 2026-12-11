<script setup lang="ts">
const {
  form,
  showForm,
  isEditing,
  loading,
  categoryCatalog,
  unitOptions,
  priceAdjust,
  currentMarginPct,
  applyPriceAdjustment,
  setPriceFromMargin,
  resetForm,
  closeForm,
  saveProduct,
} = useProductsContext();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="showForm"
      class="fixed inset-0 z-1000 flex items-center justify-center p-4"
    >
      <button
        class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
        aria-label="Cerrar modal"
        @click="closeForm"
      />

      <section
        class="relative max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-gray-200 bg-slate-50 p-4 shadow-2xl sm:p-6"
      >
        <div class="grid gap-6">
          <article class="ui-card">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="ui-heading">
                  {{ isEditing ? "Editar producto" : "Nuevo producto" }}
                </h2>
                <p class="ui-subtitle">
                  Completa catálogo, precio base y datos de inventario.
                </p>
              </div>
              <button class="ui-btn-secondary" @click="closeForm">
                Cerrar
              </button>
            </div>

            <div class="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label class="ui-label">Código</label>
                <input
                  v-model="form.sku"
                  class="ui-input"
                  type="text"
                  placeholder="Ej: LAP-001 (opcional)"
                />
                <p class="mt-1 text-xs text-slate-400">
                  Si lo dejas vacío, se genera automáticamente al guardar.
                </p>
              </div>
              <div>
                <label class="ui-label">Nombre</label>
                <input
                  v-model="form.name"
                  class="ui-input"
                  type="text"
                  placeholder="Ej: Lápiz HB"
                />
              </div>
              <div>
                <label class="ui-label">Marca</label>
                <input
                  v-model="form.brand"
                  class="ui-input"
                  type="text"
                  placeholder="Ej: Artesco"
                />
              </div>
              <div>
                <label class="ui-label">Categoría</label>
                <input
                  v-model="form.category_name"
                  class="ui-input"
                  type="text"
                  list="product-category-options"
                  placeholder="Ej: Útiles"
                />
                <datalist id="product-category-options">
                  <option
                    v-for="option in categoryCatalog"
                    :key="option.id"
                    :value="option.name"
                  ></option>
                </datalist>
              </div>
              <div>
                <label class="ui-label">Unidad base del producto</label>
                <select v-model="form.unit" class="ui-select">
                  <option
                    v-for="option in unitOptions"
                    :key="option.code"
                    :value="option.code"
                  >
                    {{ option.label }}
                  </option>
                </select>
              </div>
              <div>
                <label class="ui-label">Código de barras</label>
                <input
                  v-model="form.barcode"
                  class="ui-input"
                  type="text"
                  placeholder="Opcional"
                />
              </div>
              <div>
                <label class="ui-label"
                  >Precio base de venta (S/ por unidad base)</label
                >
                <input
                  v-model.number="form.sale_price"
                  class="ui-input"
                  type="number"
                  min="0"
                  step="0.01"
                />
                <p class="mt-1 text-xs text-slate-400">
                  Este es el precio normal. Precios especiales se configuran
                  en <strong>Reglas de venta</strong>.
                </p>
              </div>
              <div>
                <label class="ui-label">{{ isEditing ? "Stock actual" : "Stock inicial" }}</label>
                <input
                  v-model.number="form.stock_on_hand"
                  class="ui-input"
                  type="number"
                  min="0"
                  step="1"
                  :disabled="isEditing"
                />
                <p v-if="isEditing" class="mt-1 text-xs text-slate-400">
                  El stock se corrige con un conteo de inventario.
                </p>
              </div>
              <div>
                <label class="ui-label">{{ isEditing ? "Costo promedio actual (S/)" : "Costo unitario inicial (S/)" }}</label>
                <input
                  v-model.number="form.avg_cost"
                  class="ui-input"
                  type="number"
                  min="0"
                  step="0.0001"
                  :disabled="isEditing"
                />
              </div>
              <div>
                <label class="ui-label">Stock mínimo</label>
                <input
                  v-model.number="form.min_stock"
                  class="ui-input"
                  type="number"
                  min="0"
                  step="0.01"
                />
              </div>
              <div class="sm:col-span-2">
                <div class="ui-subcard">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p class="text-sm font-semibold text-slate-800">
                        Ajuste de precio base
                      </p>
                      <p class="text-xs text-slate-400">
                        Precio actual:
                        <span class="font-semibold text-indigo-600"
                          >{{ formatMoney(Number(form.sale_price || 0)) }}</span
                        >
                        <span v-if="currentMarginPct !== null" class="ml-2"
                          >Margen estimado: {{ currentMarginPct }}%</span
                        >
                      </p>
                    </div>
                  </div>

                  <div class="mt-4 grid gap-3 sm:grid-cols-[160px_180px_auto_auto]">
                    <select v-model="priceAdjust.mode" class="ui-select">
                      <option value="percent">Porcentaje (%)</option>
                      <option value="amount">Monto (S/)</option>
                    </select>
                    <input
                      v-model.number="priceAdjust.value"
                      class="ui-input"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Valor de ajuste"
                    />
                    <button
                      type="button"
                      class="ui-btn-secondary px-3 py-2"
                      @click="applyPriceAdjustment('up')"
                    >
                      Subir precio
                    </button>
                    <button
                      type="button"
                      class="ui-btn-secondary px-3 py-2"
                      @click="applyPriceAdjustment('down')"
                    >
                      Bajar precio
                    </button>
                  </div>

                  <div class="mt-3 grid gap-3 sm:grid-cols-[220px_auto]">
                    <input
                      v-model.number="priceAdjust.margin_pct"
                      class="ui-input"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Margen deseado (%)"
                    />
                    <button
                      type="button"
                      class="ui-btn-secondary px-3 py-2"
                      @click="setPriceFromMargin"
                    >
                      Calcular desde costo promedio
                    </button>
                  </div>
                </div>
              </div>
              <div>
                <label class="ui-label">Estado</label>
                <select v-model="form.active" class="ui-select">
                  <option :value="true">Activo</option>
                  <option :value="false">Inactivo</option>
                </select>
              </div>
              <div class="sm:col-span-2">
                <ProductsConversionsEditor />
              </div>
            </div>

            <div class="mt-5 flex flex-wrap gap-3">
              <button class="ui-btn" :disabled="loading" @click="saveProduct">
                {{
                  loading
                    ? "Guardando..."
                    : isEditing
                      ? "Actualizar producto"
                      : "Guardar producto"
                }}
              </button>
              <button class="ui-btn-secondary" @click="resetForm">
                Limpiar formulario
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>
  </Teleport>
</template>
