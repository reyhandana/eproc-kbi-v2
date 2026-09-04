<script setup>
/**
 * Berita & pengumuman — orchestrator (list); pola UI selaras dev-ref-customer.
 */
import { onMounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import BeritaListView from './components/BeritaListView.vue';
import './fw-berita.css';

/** Error muat halaman (AppPageAlert) — diisi dari list via toast; reserved untuk boot. */
const pageError = ref('');

onMounted(() => {
  pageError.value = '';
});
</script>

<template>
  <div class="module-fw-berita">
    <AppPageAlert v-if="pageError" class="mb-2 shrink-0">{{ pageError }}</AppPageAlert>
    <BeritaListView />
  </div>
</template>
