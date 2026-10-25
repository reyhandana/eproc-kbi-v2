<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from '../RefStatusTag.vue';
import SanggahDokumenDialog from './SanggahDokumenDialog.vue';
import SanggahFormDialog from './SanggahFormDialog.vue';
import { SANGGAH } from './statusTone.js';
import { useTahapApi } from './tahapApi.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap masa sanggah. */
  paketTahapId: { type: String, required: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API tahap + konfirmasi + toast + formatter
const api = useTahapApi(props.moduleId, () => props.paketTahapId);
const { confirm } = useSwal();
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Tampilan sanggah dari server. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan + galat di dialog. */
const saving = ref(false);
const dlgError = ref('');
/** Dialog ajukan + dialog dokumen (dengan sanggah sasaran). */
const dlg = ref({ ajukan: false, dokumen: false, sanggahId: '' });

// ============================================================
// HANDLERS
// ============================================================
/** Muat tampilan sanggah. */
async function load() {
  loadError.value = '';
  try {
    data.value = (await api.get()).data;
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Jalankan aksi tulis; galat tampil di dialog bila `closeKey`, selain itu toast. */
async function run(fn, closeKey) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await fn();
    toast.success(res?.message || 'Tersimpan');
    if (closeKey) dlg.value[closeKey] = false;
    await load();
    emit('changed');
  } catch (e) {
    const msg = formatUserFacingError(e);
    if (closeKey) dlgError.value = msg;
    else toast.error(msg);
  } finally {
    saving.value = false;
  }
}

/** Ajukan sanggah baru. */
async function ajukan(values) {
  await run(() => api.act('ajukan', values), 'ajukan');
}

/** Buka dialog dokumen untuk satu sanggah. */
function bukaDokumen(s) {
  dlgError.value = '';
  dlg.value = { ...dlg.value, dokumen: true, sanggahId: s.id };
}

/** Unggah dokumen sanggah. */
async function unggah({ file, ...rest }) {
  await run(() => api.upload('dokumen_upload', { sanggah_id: dlg.value.sanggahId, ...rest }, { file }), 'dokumen');
}

/** Hapus dokumen setelah konfirmasi. */
async function hapus(d) {
  const ok = await confirm('Hapus dokumen?', d.nama || 'Dokumen sanggah', 'Ya, hapus');
  if (!ok) return;
  await run(() => api.act('dokumen_hapus', { sanggah_dokumen_id: d.sanggah_dokumen_id }), null);
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
</script>

<template>
  <div class="pp-section">
    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <Message v-if="!data.masa_berjalan" severity="info" :closable="false">Masa sanggah sedang tidak berjalan. Sanggah hanya dapat diajukan selama masa sanggah dibuka panitia.</Message>
      <Message v-else-if="!data.peserta" severity="info" :closable="false">Sanggah hanya dapat diajukan oleh penyedia peserta pengadaan ini.</Message>

      <div class="pp-footer">
        <span class="pp-muted">{{ data.sanggah.length }} sanggah Anda pada paket ini</span>
        <Button v-if="data.bisa_ajukan" label="Ajukan Sanggah" icon="pi pi-plus" size="small" @click="dlgError = ''; dlg.ajukan = true" />
      </div>

      <p v-if="!data.sanggah.length" class="pp-muted">Anda belum mengajukan sanggah.</p>
      <section v-for="s in data.sanggah" :key="s.id" class="pl-d-card">
        <h2 class="pl-d-card-title"><i class="pi pi-megaphone" aria-hidden="true"></i>Sanggah <RefStatusTag v-bind="SANGGAH[s.status] || {}" /></h2>
        <p class="pp-muted">Diajukan {{ formatDate(s.diajukan_pada, 'HARI_DMY_JAM') }}</p>
        <p class="pp-uraian">{{ s.alasan }}</p>
        <Message v-if="s.keputusan" severity="info" :closable="false">Keputusan panitia: {{ s.keputusan }}</Message>
        <p class="pd-sub">Dokumen ({{ s.dokumen.length }})</p>
        <p v-if="!s.dokumen.length" class="pp-muted">Belum ada dokumen.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Jenis</th><th>Nama</th><th>Nomor</th><th></th></tr></thead>
          <tbody>
            <tr v-for="d in s.dokumen" :key="d.sanggah_dokumen_id">
              <td>{{ d.jenis }}</td>
              <td><a :href="d.url" target="_blank" rel="noopener">{{ d.nama || 'Lihat berkas' }}</a></td>
              <td>{{ d.nomor || '—' }}</td>
              <td class="aw-row-actions"><Button v-if="s.bisa_diubah" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus dokumen ${d.nama || ''}`" @click="hapus(d)" /></td>
            </tr>
          </tbody>
        </table>
        <div class="pp-footer"><span></span><Button v-if="s.bisa_diubah" label="Tambah Dokumen" icon="pi pi-upload" size="small" @click="bukaDokumen(s)" /></div>
      </section>
    </template>

    <SanggahFormDialog v-model:visible="dlg.ajukan" :saving="saving" :error="dlgError" @save="ajukan" />
    <SanggahDokumenDialog v-model:visible="dlg.dokumen" :saving="saving" :error="dlgError" @save="unggah" />
  </div>
</template>
