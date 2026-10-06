<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import PenetapanDialog from './PenetapanDialog.vue';
import './sph-dialog.css';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap penetapan_pemenang. */
  paketTahapId: { type: String, required: true },
  /** Paket sudah diumumkan dan belum selesai/dibatalkan. */
  paketAktif: { type: Boolean, default: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + formatter + store modul
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Hasil penetapan get. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan aksi (vendor_id rekomendasi / tetapkan / batal). */
const saving = ref(false);
const rekomId = ref('');
/** Dialog tetapkan + dialog batal + galat di dalam dialog. */
const dlgTetapkan = ref(false);
const dlgBatal = ref(false);
const dlgError = ref('');
const alasanBatal = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Penetapan saat ini (null = belum ada). */
const pen = computed(() => data.value?.penetapan ?? null);
/** Status penetapan. */
const status = computed(() => pen.value?.status ?? 'draft');
/** Sudah ditetapkan. */
const ditetapkan = computed(() => status.value === 'ditetapkan');
/** Boleh memilih/ubah rekomendasi. */
const bisaRekom = computed(() => props.paketAktif && !ditetapkan.value && can('penetapan_rekomendasi'));
/** Penyedia yang direkomendasikan (bila ada dan belum dibatalkan). */
const calon = computed(() => (pen.value && ['direkomendasikan', 'pending_approval'].includes(status.value) ? data.value.ranking.find((r) => r.vendor_id === pen.value.vendor_id_pemenang) ?? null : null));

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Teks kosong → strip. */
function dash(v) {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}

/** Tanggal+jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat penetapan paket. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await module(props.moduleId, 'penetapan', 'get', { paket_tahap_id: props.paketTahapId }));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Jalankan aksi tulis; galat tampil di dialog bila `inDialog`. */
async function run(action, payload, inDialog) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await module(props.moduleId, 'penetapan', action, { paket_tahap_id: props.paketTahapId, ...payload });
    toast.success(res?.message || 'Tersimpan');
    await load();
    emit('changed');
    return true;
  } catch (e) {
    const msg = formatUserFacingError(e);
    if (inDialog) dlgError.value = msg;
    else toast.error(msg);
    return false;
  } finally {
    saving.value = false;
  }
}

/** Rekomendasikan satu penyedia dari ranking. */
async function rekomendasi(row) {
  rekomId.value = row.vendor_id;
  await run('rekomendasi', { vendor_id: row.vendor_id }, false);
  rekomId.value = '';
}

/** Buka dialog tetapkan. */
function bukaTetapkan() {
  dlgError.value = '';
  dlgTetapkan.value = true;
}

/** Simpan penetapan lalu tutup dialog bila berhasil. */
async function tetapkan(values) {
  if (await run('tetapkan', values, true)) dlgTetapkan.value = false;
}

/** Buka dialog batal. */
function bukaBatal() {
  alasanBatal.value = '';
  dlgError.value = '';
  dlgBatal.value = true;
}

/** Simpan pembatalan lalu tutup dialog bila berhasil. */
async function batalkan() {
  if (await run('batal', { alasan: alasanBatal.value }, true)) dlgBatal.value = false;
}

/** Buka modul Penetapan (Assign PIC) dengan paket ini terpilih. */
function bukaModulPenetapan() {
  modulesStore.openModule({ module_id: 'penetapan', name: 'Penetapan Pemenang', icon: 'pi pi-external-link' }, false, { from_module_id: props.moduleId }, true);
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
defineExpose({ reload: load });
</script>

<template>
  <div class="pnt">
    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <!-- ── Pemenang ditetapkan ── -->
      <div v-if="ditetapkan && data.pemenang" class="pnt-winner">
        <div class="pnt-hero">
          <span class="pnt-hero-label">Pemenang</span>
          <span class="pnt-trophy"><i class="pi pi-trophy" aria-hidden="true"></i></span>
          <strong class="pnt-name">{{ data.pemenang.vendor_nama }}</strong>
          <span class="pnt-badge">Pemenang Terpilih</span>
        </div>
        <dl class="pl-d-dl pnt-info">
          <dt>Nama pekerjaan</dt><dd>{{ dash(data.paket.paket_judul) }}</dd>
          <dt>Lingkup pekerjaan</dt><dd>{{ dash(data.paket.lingkup) }}</dd>
          <dt>Nama penyedia</dt><dd>{{ dash(data.pemenang.vendor_nama) }}</dd>
          <dt>Alamat</dt><dd>{{ dash(data.pemenang.vendor_alamat) }}</dd>
          <dt>NPWP</dt><dd>{{ dash(data.pemenang.vendor_npwp) }}</dd>
          <dt>PIC</dt><dd>{{ dash(data.pemenang.pic_nama) }}</dd>
          <dt>Email</dt><dd>{{ dash(data.pemenang.vendor_email) }}</dd>
          <dt>Telepon</dt><dd>{{ dash(data.pemenang.vendor_telp || data.pemenang.vendor_wa) }}</dd>
          <dt>Surat penetapan</dt>
          <dd>
            <template v-if="pen.spp_url"><a :href="pen.spp_url" target="_blank" rel="noopener">Unduh SPP</a> · {{ dash(pen.spp_nomor) }} · {{ pen.spp_tanggal ? formatDate(pen.spp_tanggal, 'DMY') : '—' }}</template>
            <template v-else>—</template>
          </dd>
          <dt>Tanggal penetapan</dt><dd>{{ tglJam(pen.tanggal) }}</dd>
          <dt>Penetap</dt><dd>{{ dash(pen.penetap_nama) }}<template v-if="pen.penetap_jabatan"> · {{ pen.penetap_jabatan }}</template></dd>
          <dt v-if="pen.catatan">Catatan</dt><dd v-if="pen.catatan">{{ pen.catatan }}</dd>
        </dl>
        <div class="pd-panel-actions pnt-actions">
          <Button v-if="can('penetapan_batal')" label="Batalkan Penetapan" icon="pi pi-ban" severity="danger" outlined size="small" @click="bukaBatal" />
        </div>
      </div>

      <template v-else>
        <Message v-if="status === 'dibatalkan'" severity="warn" :closable="false">Penetapan sebelumnya dibatalkan<template v-if="pen?.batal_alasan">: {{ pen.batal_alasan }}</template>. Pilih penyedia pemenang kembali.</Message>
        <Message v-if="!paketAktif" severity="info" :closable="false">Penetapan dapat dilakukan setelah paket diumumkan.</Message>

        <!-- ── Calon pemenang (direkomendasikan) ── -->
        <div v-if="calon" class="pnt-candidate">
          <div>
            <span class="pl-d-stat-label">Calon pemenang</span>
            <strong>{{ calon.vendor_nama }}</strong>
            <span class="pd-empty"> · peringkat {{ calon.rank ?? '—' }}</span>
          </div>
          <Button v-if="paketAktif && can('penetapan_tetapkan')" label="Tetapkan Pemenang" icon="pi pi-trophy" size="small" @click="bukaTetapkan" />
        </div>

        <!-- ── Ranking evaluasi ── -->
        <p class="pd-sub">Ranking hasil evaluasi</p>
        <p v-if="!data.ranking.length" class="pd-empty">Belum ada hasil evaluasi. Selesaikan penilaian teknis dan evaluasi terlebih dahulu.</p>
        <div v-else class="pl-table-scroll">
          <table class="pd-table">
            <thead><tr><th>Peringkat</th><th>Penyedia</th><th>Nilai evaluasi</th><th></th></tr></thead>
            <tbody>
              <tr v-for="r in data.ranking" :key="r.vendor_id">
                <td>{{ r.rank ?? '—' }}</td>
                <td>{{ r.vendor_nama }}</td>
                <td>{{ r.nilai != null ? r.nilai.toFixed(2) : '—' }}</td>
                <td class="aw-row-actions">
                  <span v-if="calon && calon.vendor_id === r.vendor_id" class="drc-status-tag drc-status-tag--info">Direkomendasikan</span>
                  <Button v-else-if="bisaRekom" label="Rekomendasikan" icon="pi pi-thumbs-up" size="small" outlined :loading="rekomId === r.vendor_id" @click="rekomendasi(r)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <p class="pd-empty pnt-foot">Penugasan PIC pelaksana dilakukan di modul <button type="button" class="pl-link" @click="bukaModulPenetapan">Penetapan Pemenang</button>.</p>
    </template>

    <PenetapanDialog
      v-model:visible="dlgTetapkan"
      :module-id="moduleId"
      :paket-tahap-id="paketTahapId"
      :vendor-nama="calon?.vendor_nama || ''"
      :peringkat="calon?.rank ?? null"
      :pengguna-nama="data?.pengguna_nama || ''"
      :saving="saving"
      :error="dlgError"
      @save="tetapkan"
    />

    <AppFormDialog
      v-model:visible="dlgBatal"
      icon="pi pi-ban"
      title="Batalkan Penetapan"
      badge="Penetapan"
      :subtitle="data?.pemenang?.vendor_nama || ''"
      save-label="Batalkan Penetapan"
      :saving="saving"
      :save-disabled="!alasanBatal.trim()"
      :error="dlgError"
      :valid="!!alasanBatal.trim()"
      :summary-rows="[{ icon: 'pi pi-trophy', label: 'Pemenang', value: data?.pemenang?.vendor_nama }, { icon: 'pi pi-comment', label: 'Alasan', value: alasanBatal ? 'Terisi' : '' }]"
      info="Pemenang dapat direkomendasikan ulang setelah penetapan dibatalkan. Tidak dapat dibatalkan bila paket sudah memiliki kontrak."
      width="min(48rem, 96vw)"
      @save="batalkan"
    >
      <section class="afd-section">
        <div class="afd-field">
          <label for="pt-alasan">Alasan pembatalan <span class="afd-req">*</span></label>
          <Textarea id="pt-alasan" v-model="alasanBatal" rows="4" size="small" class="w-full" />
        </div>
      </section>
    </AppFormDialog>
  </div>
</template>
