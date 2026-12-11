<script setup lang="ts">
definePageMeta({ permission: 'pricing.edit' })

// Price rules page: the product picker and one editor per kind of rule live in components/pricing (F9-T10).
const { selectedProductId, loadRules, loadCatalogs } = providePricingRules()

watch(selectedProductId, () => {
  loadRules()
})

onMounted(loadCatalogs)
</script>

<template>
  <div class="space-y-6">
    <PricingHeader />
    <template v-if="selectedProductId">
      <PricingPresentationPricesEditor />
      <PricingWholesaleTiersEditor />
      <PricingPromotionsEditor />
      <PricingCustomerGroupPricesEditor />
    </template>
  </div>
</template>
