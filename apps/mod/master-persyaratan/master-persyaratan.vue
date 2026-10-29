<script setup>
import { onMounted, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';

/** ID modul. */
const MODULE_ID = 'master-persyaratan';
const { module } = useApi();
const { formatUserFacingError } = useUtils();
/** Baris persyaratan. */
const rows = ref([]);
/** Pesan gagal muat. */
const pageError = ref('');

/** Muat daftar persyaratan. */
async function load() {
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    rows.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

onMounted(load);
</script>

<template>
  <div class="module-master-persyaratan" style="padding:1rem;overflow:auto;height:100%">
    <AppPageAlert v-if="pageError" :message="pageError" />
    <h1 style="font-size:1.4rem">Persyaratan tender</h1>
    <article v-for="row in rows" :key="row.tender_requirement_type_id" style="margin-bottom:0.75rem">
      <strong>{{ row.nama }}</strong>
      <span> · {{ row.source_mode }}</span>
      <p v-if="row.maps?.length">{{ row.maps.map((m) => m.vendor_kode + ' (' + m.match_operator + ')').join(', ') }}</p>
    </article>
  </div>
</template>
