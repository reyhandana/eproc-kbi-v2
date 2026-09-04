<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { ref } from 'vue';
import OrderListView from './components/OrderListView.vue';
import './dev-sample-cutord.css';

// ============================================================
// LOCAL STATE
// ============================================================
/** Ref list agar bisa reload dari parent bila perlu. */
const listRef = ref(null);
</script>

<template>
  <div class="module-dev-sample-cutord">
    <OrderListView ref="listRef" />
  </div>
</template>
