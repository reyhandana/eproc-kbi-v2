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
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Hasil paket_get (header, tahapan, dokumen, …). */
  detail: { type: Object, required: true },
});
const emit = defineEmits(['refresh', 'open-proses']);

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


// ============================================================
// COMPUTED
// ============================================================
/** Daftar tahap paket. */
const tahapan = computed(() => props.detail?.tahapan ?? []);
/** Ringkasan progres: tahap selesai/dilewati dari total. */
const progres = computed(() => {
  const total = tahapan.value.length;
  const selesai = tahapan.value.filter((t) => t.paket_tahap_status === 'closed' || t.paket_tahap_status === 'skipped').length;
  return { total, selesai, persen: total ? Math.round((selesai / total) * 100) : 0 };
});
/** Nama tahap yang sedang berjalan. */
const tahapAktif = computed(() => tahapan.value.find((t) => t.paket_tahap_status === 'ongoing')?.tahap_nama ?? null);
/** Dokumen resmi paket (jenis baku). */
const dokumen = computed(() => (props.detail?.dokumen ?? []).filter((d) => d.paket_dokumen_jenis !== 'lainnya'));

// ============================================================
// HELPERS
// ============================================================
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

    <div class="pk-ws-summary">
      <p class="pk-sub">Progres tahapan: {{ progres.selesai }} dari {{ progres.total }} tahap ({{ progres.persen }}%)</p>
      <p class="ap-timeline-empty">{{ tahapAktif ? `Tahap berjalan: ${tahapAktif}` : 'Belum ada tahap yang berjalan.' }}</p>
      <Button v-if="tahapan.length" label="Detail Proses" icon="pi pi-sitemap" size="small" @click="emit('open-proses')" />
    </div>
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
