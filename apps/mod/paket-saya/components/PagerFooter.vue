<script setup>
/**
 * Footer paginasi kartu tabel: baris per halaman + rentang + tombol halaman bernomor (jendela 5).
 */
import { computed } from 'vue';
import Select from 'primevue/select';

const props = defineProps({
  /** Offset baris pertama (0-based). */
  first: { type: Number, default: 0 },
  /** Baris per halaman. */
  limit: { type: Number, default: 10 },
  /** Total baris sesuai filter. */
  total: { type: Number, default: 0 },
  /** Opsi baris per halaman. */
  rowsOptions: { type: Array, default: () => [5, 10, 25, 50] },
  /** Kata benda untuk "N paket". */
  noun: { type: String, default: 'paket' },
});
const emit = defineEmits(['page', 'rows']);

/** Halaman aktif, jumlah halaman, dan jendela nomor halaman. */
const currentPage = computed(() => Math.floor(props.first / props.limit) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(props.total / props.limit)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris yang tampil: "1–5". */
const rangeText = computed(() => (props.total === 0 ? '0' : `${props.first + 1}–${Math.min(props.first + props.limit, props.total)}`));

/** Pindah halaman (dibatasi 1..jumlah halaman). */
function go(p) {
  emit('page', Math.min(Math.max(1, p), pageCount.value));
}
</script>

<template>
  <footer class="pl-pager">
    <div class="pl-pager-left">
      <span>Baris per halaman</span>
      <Select :model-value="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @update:model-value="(v) => emit('rows', v)" />
      <span>{{ rangeText }} dari <strong>{{ total }}</strong> {{ noun }}</span>
    </div>
    <nav class="pl-pager-right" aria-label="Navigasi halaman">
      <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Halaman sebelumnya" @click="go(currentPage - 1)">
        <i class="pi pi-angle-left" aria-hidden="true"></i>
      </button>
      <button v-for="p in pageNumbers" :key="p" type="button" class="pl-page-btn" :class="{ 'pl-page-btn--on': p === currentPage }" :aria-current="p === currentPage ? 'page' : undefined" @click="go(p)">{{ p }}</button>
      <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Halaman berikutnya" @click="go(currentPage + 1)">
        <i class="pi pi-angle-right" aria-hidden="true"></i>
      </button>
    </nav>
  </footer>
</template>
