<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import StageStubPanel from './stages/StageStubPanel.vue';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Hasil paket_get (header, tahapan, dokumen, …). */
  detail: { type: Object, required: true },
});
const emit = defineEmits(['refresh']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Tahap terpilih di timeline. */
const selectedTahapId = ref(null);
/** Ringkasan stage.summary tahap terpilih. */
const stageSummary = ref(null);
/** Dialog dokumen + ubah evaluasi. */
const showDokumenForm = ref(false);
const showEvalForm = ref(false);
/** Sedang menyimpan dialog. */
const saving = ref(false);
/** Opsi profil evaluasi. */
const evaluasiOptions = ref([]);
/** Form dokumen. */
const dokumenForm = reactive({ paket_dokumen_jenis: 'tor_kak', paket_dokumen_url: '', paket_dokumen_nama: '', paket_dokumen_rahasia: false });
/** Form ubah evaluasi. */
const evalForm = reactive({ evaluasi_metode_id: null });

/** Opsi jenis dokumen. */
const dokumenJenisOptions = [
  { label: 'TOR / KAK', value: 'tor_kak' },
  { label: 'HPS (rahasia)', value: 'hps' },
  { label: 'Undangan', value: 'undangan' },
  { label: 'Berita acara', value: 'berita_acara' },
  { label: 'Hasil evaluasi', value: 'hasil_evaluasi' },
  { label: 'Dokumen penetapan', value: 'dokumen_penetapan' },
];

/** Severity Tag per status tahap. */
const tahapSeverity = { pending: 'secondary', ongoing: 'warn', closed: 'success', skipped: 'contrast' };

// ============================================================
// COMPUTED
// ============================================================
/** Daftar tahap paket. */
const tahapan = computed(() => props.detail?.tahapan ?? []);
/** Tahap terpilih (default: yang berjalan, atau pertama). */
const selectedTahap = computed(() => {
  const list = tahapan.value;
  return (
    list.find((t) => t.paket_tahap_id === selectedTahapId.value) ??
    list.find((t) => t.paket_tahap_status === 'ongoing') ??
    list[0] ??
    null
  );
});
/** Dokumen resmi paket (jenis baku). */
const dokumen = computed(() => (props.detail?.dokumen ?? []).filter((d) => d.paket_dokumen_jenis !== 'lainnya'));

// ============================================================
// HELPERS
// ============================================================
/** Label status tahap. */
function tahapLabel(status) {
  return { pending: 'Menunggu', ongoing: 'Berjalan', closed: 'Ditutup', skipped: 'Dilewati' }[status] || status || '—';
}

/** Action_id granular stage untuk RBAC tombol. */
function stageCan(kode, action) {
  return kode ? can(`stage_${kode}_${action}`) : false;
}

/** Muat picklist profil evaluasi. */
async function loadEvaluasi() {
  try {
    const res = await module(props.moduleId, 'paket', 'evaluasi_metode_picklist', {});
    evaluasiOptions.value = unwrapList(res.result).map((e) => ({ label: e.evaluasi_metode_nama, value: e.evaluasi_metode_id }));
  } catch {
    evaluasiOptions.value = [];
  }
}

// ============================================================
// HANDLERS
// ============================================================
/** Buka dialog ubah evaluasi. */
async function openEvalForm() {
  await loadEvaluasi();
  evalForm.evaluasi_metode_id = props.detail?.evaluasi_metode_id ?? null;
  showEvalForm.value = true;
}

/** Simpan ubah profil evaluasi. */
async function saveEval() {
  if (!evalForm.evaluasi_metode_id) {
    toast.warning('Pilih profil evaluasi.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(props.moduleId, 'paket', 'ubah_evaluasi_metode', {
      paket_id: props.detail.paket_id,
      evaluasi_metode_id: evalForm.evaluasi_metode_id,
    });
    toast.success(res.message || 'Profil evaluasi diperbarui');
    showEvalForm.value = false;
    emit('refresh');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka tahap. */
async function openStage(tahap) {
  try {
    const res = await module(props.moduleId, 'stage', 'open', { paket_tahap_id: tahap.paket_tahap_id });
    toast.success(res.result?.message || res.message || 'Tahap dibuka');
    selectedTahapId.value = tahap.paket_tahap_id;
    emit('refresh');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Tutup tahap (tahap berikutnya dibuka manual). */
async function closeStage(tahap) {
  const ok = await confirm('Tutup tahap?', `Menutup "${tahap.stage_name || tahap.tahap_nama}". Tahap berikutnya tidak dibuka otomatis.`);
  if (!ok) return;
  try {
    const res = await module(props.moduleId, 'stage', 'close', { paket_tahap_id: tahap.paket_tahap_id });
    const next = res.result?.next_stage;
    toast.success(next ? `Tahap ditutup. Berikutnya: ${next.tahap_kode || '—'} (masih menunggu — buka manual).` : res.result?.message || res.message || 'Tahap ditutup');
    emit('refresh');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Lewati tahap opsional. */
async function skipStage(tahap) {
  if (tahap.metode_tahap_wajib !== false) {
    toast.warning('Hanya tahap opsional yang dapat dilewati.');
    return;
  }
  const ok = await confirm('Lewati tahap opsional?', `"${tahap.stage_name || tahap.tahap_nama}" akan berstatus dilewati.`);
  if (!ok) return;
  try {
    const res = await module(props.moduleId, 'stage', 'close', { paket_tahap_id: tahap.paket_tahap_id, skip: true });
    toast.success(res.result?.message || res.message || 'Tahap dilewati');
    emit('refresh');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Muat ringkasan tahap. */
async function loadSummary(tahap) {
  try {
    const res = await module(props.moduleId, 'stage', 'summary', { paket_tahap_id: tahap.paket_tahap_id });
    stageSummary.value = res.result?.result ?? res.result;
    selectedTahapId.value = tahap.paket_tahap_id;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog dokumen. */
function openDokumenForm() {
  Object.assign(dokumenForm, { paket_dokumen_jenis: 'tor_kak', paket_dokumen_url: '', paket_dokumen_nama: '', paket_dokumen_rahasia: false });
  showDokumenForm.value = true;
}

/** Simpan dokumen (HPS otomatis rahasia). */
async function saveDokumen() {
  if (!dokumenForm.paket_dokumen_url?.trim()) {
    toast.warning('Tautan dokumen wajib diisi.');
    return;
  }
  saving.value = true;
  try {
    const jenis = dokumenForm.paket_dokumen_jenis;
    const res = await module(props.moduleId, 'paket_dokumen', 'insert', {
      paket_id: props.detail.paket_id,
      paket_dokumen_jenis: jenis,
      paket_dokumen_url: dokumenForm.paket_dokumen_url.trim(),
      paket_dokumen_nama: dokumenForm.paket_dokumen_nama.trim() || null,
      paket_dokumen_rahasia: jenis === 'hps' ? true : dokumenForm.paket_dokumen_rahasia,
    });
    toast.success(res.message || 'Dokumen ditambahkan');
    showDokumenForm.value = false;
    emit('refresh');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus dokumen. */
async function deleteDokumen(doc) {
  const ok = await confirm('Hapus dokumen?', doc.paket_dokumen_nama || doc.paket_dokumen_jenis || '');
  if (!ok) return;
  try {
    await module(props.moduleId, 'paket_dokumen', 'delete', { paket_dokumen_id: doc.paket_dokumen_id });
    toast.success('Dokumen dihapus');
    emit('refresh');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}
</script>

<template>
  <section class="pl-d-card pk-workspace">
    <div class="pk-ws-head">
      <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Proses Pengadaan</h2>
      <div class="pk-ws-actions">
        <Button v-if="can('paket_ubah_evaluasi_metode')" label="Profil evaluasi" icon="pi pi-sliders-h" outlined size="small" @click="openEvalForm" />
        <Button v-if="can('paket_dokumen_insert')" label="Dokumen" icon="pi pi-file" outlined size="small" @click="openDokumenForm" />
      </div>
    </div>

    <div class="ep-workspace">
      <div class="ep-timeline">
        <Message severity="info" :closable="false" class="mb-2">
          Menutup tahap tidak membuka tahap berikutnya otomatis — gunakan tombol Buka.
        </Message>
        <p v-if="!tahapan.length" class="ap-timeline-empty">Belum ada tahapan.</p>
        <div
          v-for="t in tahapan"
          :key="t.paket_tahap_id"
          class="ep-timeline-item"
          :class="{ 'is-active': selectedTahap?.paket_tahap_id === t.paket_tahap_id }"
          @click="selectedTahapId = t.paket_tahap_id"
        >
          <div class="ep-timeline-head">
            <span class="ep-timeline-name">{{ t.paket_tahap_urutan }}. {{ t.stage_name || t.tahap_nama }}</span>
            <Tag :value="tahapLabel(t.paket_tahap_status)" :severity="tahapSeverity[t.paket_tahap_status] || 'secondary'" />
          </div>
          <small class="ep-subtitle">
            {{ t.tahap_kode }}<template v-if="t.metode_tahap_wajib === false"> · opsional</template>
          </small>
          <div class="ep-timeline-actions" @click.stop>
            <Button v-if="stageCan(t.tahap_kode, 'open') && t.paket_tahap_status === 'pending'" label="Buka" size="small" @click="openStage(t)" />
            <Button v-if="stageCan(t.tahap_kode, 'close') && t.paket_tahap_status === 'ongoing'" label="Tutup" size="small" severity="secondary" @click="closeStage(t)" />
            <Button
              v-if="stageCan(t.tahap_kode, 'close') && t.paket_tahap_status === 'pending' && t.metode_tahap_wajib === false"
              label="Lewati"
              size="small"
              severity="secondary"
              outlined
              @click="skipStage(t)"
            />
            <Button v-if="stageCan(t.tahap_kode, 'summary')" label="Ringkas" size="small" text @click="loadSummary(t)" />
          </div>
        </div>
      </div>

      <div class="ep-panel">
        <StageStubPanel :tahap="selectedTahap" :summary="stageSummary" />
        <div v-if="dokumen.length" class="mt-3">
          <p class="pk-sub">Dokumen Proses</p>
          <DataTable :value="dokumen" size="small" data-key="paket_dokumen_id">
            <Column header="Jenis" field="paket_dokumen_jenis" />
            <Column header="Nama" field="paket_dokumen_nama" />
            <Column header="Versi" field="paket_dokumen_versi" style="width: 4rem" />
            <Column header="Rahasia" style="width: 5rem"><template #body="{ data }">{{ data.paket_dokumen_rahasia ? 'Ya' : 'Tidak' }}</template></Column>
            <Column header="" style="width: 4rem">
              <template #body="{ data }">
                <Button v-if="can('paket_dokumen_delete')" icon="pi pi-trash" text rounded severity="danger" aria-label="Hapus dokumen" @click="deleteDokumen(data)" />
              </template>
            </Column>
          </DataTable>
        </div>
      </div>
    </div>

    <!-- ── Dialog ubah profil evaluasi ── -->
    <AppModalDialog v-model:visible="showEvalForm" variant="primary" icon="pi pi-sliders-h" title="Ubah profil evaluasi" subtitle="Hanya sebelum evaluasi berjalan" size="md">
      <div class="pk-form">
        <label for="pk-eval">Profil evaluasi</label>
        <Select id="pk-eval" v-model="evalForm.evaluasi_metode_id" :options="evaluasiOptions" option-label="label" option-value="value" filter fluid />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showEvalForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveEval" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog dokumen ── -->
    <AppModalDialog v-model:visible="showDokumenForm" variant="primary" icon="pi pi-file" title="Tambah dokumen paket" subtitle="HPS wajib bersifat rahasia" size="form">
      <div class="pk-form">
        <label for="pk-dj">Jenis</label>
        <Select id="pk-dj" v-model="dokumenForm.paket_dokumen_jenis" :options="dokumenJenisOptions" option-label="label" option-value="value" fluid />
        <label for="pk-dn">Nama tampilan</label>
        <InputText id="pk-dn" v-model="dokumenForm.paket_dokumen_nama" fluid />
        <label for="pk-du">Tautan / URL</label>
        <InputText id="pk-du" v-model="dokumenForm.paket_dokumen_url" fluid />
        <div class="flex align-items-center gap-2 mt-2">
          <Checkbox v-model="dokumenForm.paket_dokumen_rahasia" :binary="true" input-id="pk-dr" :disabled="dokumenForm.paket_dokumen_jenis === 'hps'" />
          <label for="pk-dr">Rahasia (wajib untuk HPS)</label>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showDokumenForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveDokumen" />
      </template>
    </AppModalDialog>
  </section>
</template>
