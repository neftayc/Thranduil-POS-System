<script setup lang="ts">
import { useSchoolOrder, type ExtractedItem } from '~/composables/utiles/useSchoolOrder'

// Step 1: the list as a photo (read by the AI on the server, /api/utiles/analyze-image) or typed one item per line.
const { loading, error, pendingExtraction, takeItems, chooseMarked } = useSchoolOrder()

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const mode = ref<'image' | 'text'>('image')
const imageFile = ref<File | null>(null)
const imagePreviewUrl = ref('')
const imageInput = ref<HTMLInputElement | null>(null)
const manualText = ref('')
const markedCount = computed(() => pendingExtraction.value.filter((i) => !!i.marcado).length)

const setImage = (file: File | null | undefined) => {
  if (!file) return
  if (!IMAGE_TYPES.includes(file.type)) {
    error.value = 'Solo se permiten imágenes (JPG, PNG, WEBP, GIF).'
    return
  }
  imageFile.value = file
  imagePreviewUrl.value = URL.createObjectURL(file)
  error.value = ''
}

// Resized to 1200 px and JPEG 0.82 before uploading: a 4 MB phone photo becomes ~150 KB.
const compressImage = (file: File, maxPx = 1200, quality = 0.82): Promise<File> =>
  new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const ratio = Math.min(maxPx / img.width, maxPx / img.height, 1)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * ratio)
      canvas.height = Math.round(img.height * ratio)
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => resolve(blob ? new File([blob], file.name, { type: 'image/jpeg' }) : file), 'image/jpeg', quality)
    }
    img.onerror = () => resolve(file)
    img.src = url
  })

const typedItems = (): ExtractedItem[] =>
  manualText.value.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(\d+)\s+(.+)$/)
    return m ? { qty: parseInt(m[1]!), item: m[2]!, raw: line } : { qty: 1, item: line, raw: line }
  })

const analyze = async () => {
  error.value = ''
  loading.value = true
  try {
    let items = typedItems()
    if (mode.value === 'image') {
      const form = new FormData()
      form.append('image', await compressImage(imageFile.value!))
      items = (await $fetch<{ items: ExtractedItem[] }>('/api/utiles/analyze-image', { method: 'POST', body: form })).items || []
    }
    await takeItems(items)
  } catch (err) {
    const e = err as { data?: { statusMessage?: string }; message?: string }
    error.value = e?.data?.statusMessage || e?.message || 'Error al analizar la lista.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex gap-2 rounded-xl border border-slate-200 bg-white p-1 shadow-xs w-fit">
      <button
        v-for="m in [{ id: 'image', label: '📷 Subir imagen' }, { id: 'text', label: '✏️ Escribir lista' }] as const"
        :key="m.id"
        class="rounded-lg px-4 py-2 text-sm font-semibold transition-all"
        :class="mode === m.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'"
        @click="mode = m.id"
      >
        {{ m.label }}
      </button>
    </div>

    <div v-if="mode === 'image'" class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div
        class="relative flex min-h-72 cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed transition-all"
        :class="imageFile ? 'border-indigo-300 bg-indigo-50/30' : 'border-slate-300 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50/30'"
        @click="imageInput?.click()"
        @dragover.prevent
        @drop.prevent="setImage($event.dataTransfer?.files?.[0])"
      >
        <input ref="imageInput" type="file" accept="image/*" class="hidden" @change="setImage(($event.target as HTMLInputElement).files?.[0])">

        <template v-if="!imageFile">
          <div class="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-100">
            <UIcon name="i-lucide-image" class="size-8 text-indigo-500" />
          </div>
          <div class="text-center">
            <p class="text-base font-bold text-slate-700">Sube la lista de útiles</p>
            <p class="mt-1 text-sm text-slate-500">Foto de la hoja, impresa o escrita a mano</p>
            <p class="mt-0.5 text-xs text-slate-400">PNG, JPG, WEBP · Arrastra o haz clic</p>
          </div>
          <button class="ui-btn py-2! px-6!" @click.stop="imageInput?.click()">Seleccionar imagen</button>
        </template>

        <template v-else>
          <img :src="imagePreviewUrl" class="max-h-64 rounded-xl object-contain shadow-md" alt="Preview">
          <button
            class="absolute right-3 top-3 flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs font-semibold text-slate-600 shadow-sm hover:text-rose-600"
            @click.stop="imageFile = null; imagePreviewUrl = ''"
          >
            <UIcon name="i-lucide-x" class="size-3.5" /> Cambiar
          </button>
        </template>
      </div>

      <p class="mt-3 flex items-center gap-2 text-xs text-slate-400">
        <UIcon name="i-lucide-info" class="size-4 text-indigo-400" />
        La IA lee la imagen y extrae automáticamente los útiles con cantidades
      </p>
    </div>

    <div v-else class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <label class="mb-2 block text-sm font-bold text-slate-700">Escribe o pega la lista de útiles</label>
      <textarea
        v-model="manualText"
        class="ui-input h-56 w-full resize-none font-mono text-sm"
        placeholder="Ejemplo:&#10;3 cuadernos rayados A4&#10;2 lapiceros azul&#10;1 regla 30cm&#10;1 borrador&#10;1 tajador con depósito"
      />
      <p class="mt-2 text-xs text-slate-400">Un ítem por línea. Puedes incluir la cantidad al inicio.</p>
    </div>

    <div v-if="error" class="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 border border-rose-200">{{ error }}</div>

    <div class="flex justify-end">
      <button
        class="ui-btn h-12! px-8! text-base!"
        :disabled="loading || (mode === 'image' ? !imageFile : !manualText.trim())"
        @click="analyze"
      >
        <UIcon v-if="loading" name="i-lucide-loader-circle" class="mr-2 size-5 animate-spin" />
        <span>{{ loading ? 'Analizando…' : '🔍 Analizar lista' }}</span>
      </button>
    </div>

    <!-- Only some lines marked by hand: quote all of them or only the marked ones. -->
    <div v-if="pendingExtraction.length" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div class="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-100">
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <UIcon name="i-lucide-square-pen" class="size-6" />
          </div>
          <h3 class="text-lg font-bold text-slate-800">Lista con marcas a mano</h3>
        </div>
        <p class="mt-4 text-sm text-slate-600">
          Hemos detectado <strong>{{ markedCount }} ítems</strong> marcados en la imagen (ej: "Falta", checks, subrayados).
        </p>
        <p class="mt-2 text-sm text-slate-600 font-medium">¿Qué deseas cotizar para este cliente?</p>
        <div class="mt-6 flex flex-col gap-3">
          <button
            class="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:border-slate-300"
            @click="chooseMarked(false)"
          >
            <span>Cotizar lista completa</span>
            <span class="rounded-sm bg-slate-100 px-2 py-0.5 text-xs text-slate-500 font-bold border border-slate-200">{{ pendingExtraction.length }} ítems</span>
          </button>
          <button
            class="flex items-center justify-between rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-indigo-700 hover:shadow-lg"
            @click="chooseMarked(true)"
          >
            <span>Cotizar SOLO lo marcado</span>
            <span class="rounded-sm bg-indigo-500/80 px-2 py-0.5 text-xs text-white font-bold backdrop-blur-xs">{{ markedCount }} ítems</span>
          </button>
        </div>
        <button class="mt-4 w-full text-center text-xs font-medium text-slate-400 hover:text-slate-600" @click="chooseMarked(null)">
          Cancelar y regresar
        </button>
      </div>
    </div>
  </div>
</template>
