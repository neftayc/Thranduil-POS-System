<script setup lang="ts">
definePageMeta({ permission: 'purchases.register' })

// Purchases page: the history, the register form and the details/correction dialog live in components/purchases (F9-T8).
const { loadData } = providePurchases();

onMounted(loadData);
</script>

<template>
  <div class="space-y-8 pb-10">
    <PurchasesPurchaseList />
    <PurchasesPurchaseForm />
    <PurchasesPurchaseCorrectionDialog />
  </div>
</template>
