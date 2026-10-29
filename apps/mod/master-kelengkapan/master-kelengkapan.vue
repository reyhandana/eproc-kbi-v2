<script setup>
import { onMounted, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';

/** ID modul. */
const MODULE_ID = 'master-kelengkapan';
const { module } = useApi();
const { formatUserFacingError } = useUtils();
/** Baris jenis kelengkapan. */
const rows = ref([]);
/** Pesan gagal muat. */
const pageError = ref('');

/** Muat daftar jenis. */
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
  <div class="module-master-kelengkapan" style="padding:1rem;overflow:auto;height:100%">
    <AppPageAlert v-if="pageError" :message="pageError" />
    <h1 style="font-size:1.4rem">Kelengkapan vendor</h1>
    <table>
      <tbody>
        <tr v-for="row in rows" :key="row.vendor_requirement_type_id">
          <td>{{ row.kode }}</td>
          <td>{{ row.nama }}</td>
          <td>{{ row.group_nama }}</td>
          <td>{{ row.is_critical ? 'Kritis' : '' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
