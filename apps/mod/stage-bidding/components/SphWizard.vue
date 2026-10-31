<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import SphAlasanDialog from './SphAlasanDialog.vue';
import SphHargaDialog from './SphHargaDialog.vue';
import SphRincianDialog from './SphRincianDialog.vue';
import './pemasukan-penawaran-dialog.css';
import { DOKUMEN_LABEL, DOKUMEN_TONE, PEMERIKSAAN_LABEL, PEMERIKSAAN_TONE } from './sphStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Tahap + penyedia yang diperiksa. */
  paketTahapId: { type: String, default: '' },
  vendorId: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'changed']);

// ============================================================
// COMPOSABLES & PEMETAAN ENDPOINT
// ============================================================
// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
/** Klien API modul ini: semua aksi = option `penawaran` (action_id penawaran_{aksi}). */
const stageApi = {
  call: (action, payload = {}) => module(props.moduleId, 'penawaran', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }),
};
const toast = useToast();
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();

/** Pemetaan aksi → [option, action, hak RBAC] untuk panel tahap. */
const EP = {
      get: ['penawaran', 'periksa_get', 'penawaran_periksa_get'],
      dokumen: ['penawaran', 'dokumen_verifikasi', 'penawaran_dokumen_verifikasi'],
      rincian: ['penawaran', 'rincian_set', 'penawaran_rincian_set'],
      harga: ['penawaran', 'harga_koreksi', 'penawaran_harga_koreksi'],
      putus: ['penawaran', 'periksa_set', 'penawaran_periksa_set'],
    };

/** Panggil endpoint berdasarkan kunci pemetaan. */
function call(key, payload) {
  return stageApi.call(EP[key][1], { paket_tahap_id: props.paketTahapId, vendor_id: props.vendorId, ...payload });
}

/** Cek hak RBAC berdasarkan kunci pemetaan. */
function allowed(key) {
  return can(EP[key][2]);
}

// ============================================================
// STATE
// ============================================================
/** Langkah aktif: vendor | verifikasi | dokumen | rincian. */
const step = ref('vendor');
/** Hasil periksa get. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(false);
const loadError = ref('');
/** Sedang menyimpan. */
const saving = ref(false);
/** Dialog aktif + galat di dalam dialog + target dokumen / keputusan. */
const dlg = reactive({ alasan: false, harga: false, rincian: false, error: '' });
const alasanMode = ref('');
const dokumenTarget = ref(null);

/** Langkah wizard. */
const STEPS = [
  { id: 'vendor', label: 'Informasi Vendor', icon: 'pi pi-building' },
  { id: 'verifikasi', label: 'Verifikasi Dokumen', icon: 'pi pi-file-check' },
  { id: 'dokumen', label: 'Dokumen Penawaran', icon: 'pi pi-folder-open' },
  { id: 'rincian', label: 'Rincian Harga', icon: 'pi pi-dollar' },
];

// ============================================================
// COMPUTED
// ============================================================
/** Penawaran (null = belum mengirim). */
const penawaran = computed(() => data.value?.penawaran ?? null);
/** Penawaran sudah dibuka. */
const terbuka = computed(() => penawaran.value?.terbuka === true);
/** Keputusan saat ini. */
const status = computed(() => data.value?.pemeriksaan?.pemeriksaan_status ?? 'menunggu');
/** Sudah dinyatakan lengkap → hanya baca. */
const terkunci = computed(() => status.value === 'lengkap');
/** Boleh mengubah data (terbuka, belum lengkap, punya hak). */
const bolehUbah = computed(() => terbuka.value && !terkunci.value);
/** Judul alasan menurut mode. */
const alasanTitle = computed(() => ({ tolak: 'Tolak Dokumen', revisi: 'Minta Revisi', tidak_lengkap: 'Tolak Penawaran' })[alasanMode.value] || 'Alasan');

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function rp(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Teks kosong → strip. */
function dash(v) {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}

/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail pemeriksaan penyedia. */
async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    data.value = unwrap(await call('get', {}));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Jalankan aksi tulis lalu muat ulang; galat tampil di dialog bila `closeKey`. */
async function run(key, payload, okText, closeKey) {
  saving.value = true;
  dlg.error = '';
  try {
    const res = await call(key, payload);
    toast.success(res?.message || okText);
    if (closeKey) dlg[closeKey] = false;
    await load();
    emit('changed');
    return true;
  } catch (e) {
    const msg = formatUserFacingError(e);
    if (closeKey) dlg.error = msg;
    else toast.error(msg);
    return false;
  } finally {
    saving.value = false;
  }
}

/** Verifikasi dokumen: terverifikasi / batal; tolak membuka dialog alasan. */
async function verifikasi(doc, st) {
  if (st === 'ditolak') {
    dokumenTarget.value = doc;
    alasanMode.value = 'tolak';
    dlg.error = '';
    dlg.alasan = true;
    return;
  }
  await run('dokumen', { bidding_submission_dokumen_id: doc.bidding_submission_dokumen_id, status: st }, 'Verifikasi dokumen disimpan');
}

/** Buka dialog alasan untuk revisi / tolak penawaran. */
function openKeputusan(mode) {
  alasanMode.value = mode;
  dokumenTarget.value = null;
  dlg.error = '';
  dlg.alasan = true;
}

/** Simpan alasan sesuai mode (tolak dokumen / revisi / tidak lengkap). */
async function saveAlasan(alasan) {
  if (alasanMode.value === 'tolak') {
    await run('dokumen', { bidding_submission_dokumen_id: dokumenTarget.value.bidding_submission_dokumen_id, status: 'ditolak', alasan }, 'Dokumen ditolak', 'alasan');
    return;
  }
  await run('putus', { status: alasanMode.value, alasan }, 'Keputusan disimpan', 'alasan');
}

/** Tandai lengkap. */
async function tandaiLengkap() {
  await run('putus', { status: 'lengkap' }, 'Penawaran ditandai lengkap');
}

/** Batalkan keputusan (kembali menunggu). */
async function batalKeputusan() {
  await run('putus', { status: 'menunggu' }, 'Keputusan dibatalkan');
}

/** Simpan koreksi harga. */
async function saveHarga(values) {
  await run('harga', values, 'Harga penawaran disimpan', 'harga');
}

/** Simpan rincian harga. */
async function saveRincian(rows) {
  await run('rincian', { rincian: rows }, 'Rincian harga disimpan', 'rincian');
}

/** Tutup wizard. */
function close() {
  emit('update:visible', false);
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(() => props.visible, (v) => {
  if (!v) return;
  step.value = 'vendor';
  data.value = null;
  void load();
});
</script>

<template>
  <AppModalDialog :visible="visible" variant="primary" icon="pi pi-clipboard" :title="data?.vendor?.vendor_nama || 'Pemeriksaan Penawaran'" subtitle="Periksa kelengkapan surat penawaran harga" size="form" maximizable @update:visible="(v) => emit('update:visible', v)">
    <div class="sph-dlg">
    <div v-if="loading && !data" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <!-- ── Ringkasan penawaran ── -->
      <div class="sph-head">
        <div><span class="pl-d-stat-label">Pagu</span><strong>{{ rp(data.paket.paket_pagu) }}</strong></div>
        <div><span class="pl-d-stat-label">HPS / OE</span><strong>{{ rp(data.paket.paket_hps) }}</strong></div>
        <div><span class="pl-d-stat-label">Penawaran % dari HPS</span><strong>{{ terbuka && penawaran.persen_hps != null ? `${penawaran.persen_hps}%` : '—' }}</strong></div>
        <div><span class="pl-d-stat-label">Harga penawaran</span><strong>{{ !penawaran ? '—' : terbuka ? rp(penawaran.harga) : 'Tertutup' }}</strong></div>
        <div><span class="pl-d-stat-label">TKDN</span><strong>{{ terbuka && penawaran.tkdn != null ? `${penawaran.tkdn}%` : '—' }}</strong></div>
        <div><span class="pl-d-stat-label">Keputusan</span><span class="drc-status-tag" :class="`drc-status-tag--${PEMERIKSAAN_TONE[status] || 'inactive'}`">{{ PEMERIKSAAN_LABEL[status] }}</span></div>
      </div>
      <Message v-if="!penawaran" severity="info" :closable="false">Penyedia ini belum mengirim penawaran.</Message>
      <Message v-else-if="!terbuka" severity="warn" :closable="false">Penawaran masih tersegel. Pemeriksaan dapat dimulai setelah ronde ditutup dan penawaran dibuka.</Message>
      <Message v-if="data.pemeriksaan?.pemeriksaan_alasan && status !== 'lengkap'" severity="warn" :closable="false">Alasan keputusan: {{ data.pemeriksaan.pemeriksaan_alasan }}</Message>

      <div class="aw-tabs" role="tablist" aria-label="Langkah pemeriksaan">
        <button v-for="s in STEPS" :key="s.id" type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': step === s.id }" :aria-selected="step === s.id" @click="step = s.id">
          <i :class="s.icon" aria-hidden="true"></i>{{ s.label }}
        </button>
      </div>

      <!-- ── Informasi vendor ── -->
      <div v-show="step === 'vendor'">
        <dl class="pl-d-dl">
          <dt>Nama</dt><dd>{{ dash(data.vendor.vendor_nama) }}</dd>
          <dt>NIB</dt><dd>{{ dash(data.vendor.vendor_nib) }}</dd>
          <dt>NPWP</dt><dd>{{ dash(data.vendor.vendor_npwp) }}</dd>
          <dt>Alamat</dt><dd>{{ dash(data.vendor.vendor_alamat) }}</dd>
          <dt>Email / Telepon</dt><dd>{{ dash(data.vendor.vendor_email) }} · {{ dash(data.vendor.vendor_telp) }}</dd>
          <dt>Kategori</dt><dd>{{ dash(data.vendor.vendor_kategori) }}</dd>
          <dt>Klasifikasi usaha</dt><dd>{{ dash(data.vendor.vendor_klasifikasi_usaha) }}</dd>
          <dt>Bidang usaha</dt><dd>{{ dash(data.vendor.vendor_bidang_usaha) }}</dd>
          <dt>Wilayah layanan</dt><dd>{{ dash(data.vendor.vendor_wilayah_layanan) }}</dd>
        </dl>
        <ul v-if="data.kelengkapan_syarat?.length" class="pl-d-dl">
          <li v-for="s in data.kelengkapan_syarat" :key="s.tender_requirement_type_id">
            {{ s.nama }} — {{ s.terpenuhi ? 'sudah ada di profil' : 'perlu unggah pada penawaran' }}
          </li>
        </ul>
      </div>

      <!-- ── Verifikasi dokumen ── -->
      <div v-show="step === 'verifikasi'">
        <p v-if="!data.dokumen.length" class="pd-empty">Penyedia belum melampirkan dokumen.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Dokumen</th><th>Status</th><th></th></tr></thead>
          <tbody>
            <tr v-for="d in data.dokumen" :key="d.bidding_submission_dokumen_id">
              <td>{{ d.jenis }}<div v-if="d.verifikasi_alasan" class="pd-empty">{{ d.verifikasi_alasan }}</div></td>
              <td><span class="drc-status-tag" :class="`drc-status-tag--${DOKUMEN_TONE[d.verifikasi_status] || 'inactive'}`">{{ DOKUMEN_LABEL[d.verifikasi_status] || d.verifikasi_status }}</span></td>
              <td class="aw-row-actions">
                <template v-if="bolehUbah && allowed('dokumen')">
                  <Button v-if="d.verifikasi_status === 'menunggu'" label="Verifikasi" icon="pi pi-check" size="small" :loading="saving" @click="verifikasi(d, 'terverifikasi')" />
                  <Button v-if="d.verifikasi_status === 'menunggu'" label="Tolak" icon="pi pi-times" size="small" severity="danger" outlined @click="verifikasi(d, 'ditolak')" />
                  <Button v-else label="Batalkan" size="small" severity="secondary" outlined :loading="saving" @click="verifikasi(d, 'menunggu')" />
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ── Dokumen penawaran ── -->
      <div v-show="step === 'dokumen'">
        <p v-if="!data.dokumen.length" class="pd-empty">Belum ada dokumen penawaran.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Jenis</th><th>Berkas</th></tr></thead>
          <tbody>
            <tr v-for="d in data.dokumen" :key="d.bidding_submission_dokumen_id">
              <td>{{ d.jenis }}</td>
              <td><a v-if="d.url" :href="d.url" target="_blank" rel="noopener">Lihat berkas</a><template v-else>Tertutup (tersegel)</template></td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ── Rincian harga ── -->
      <div v-show="step === 'rincian'">
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">HPS/OE Breakdown</p>
          <div class="pd-panel-actions">
            <Button v-if="bolehUbah && allowed('harga')" label="Koreksi Harga" icon="pi pi-pencil" severity="secondary" outlined size="small" @click="() => { dlg.error = ''; dlg.harga = true; }" />
            <Button v-if="bolehUbah && allowed('rincian')" label="Isi Rincian" icon="pi pi-list" size="small" @click="() => { dlg.error = ''; dlg.rincian = true; }" />
          </div>
        </div>
        <h3 class="pd-sub">Sebelum — rincian HPS paket</h3>
        <p v-if="!data.sebelum.length" class="pd-empty">Paket belum memiliki rincian item.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Item</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Total</th></tr></thead>
          <tbody>
            <tr v-for="r in data.sebelum" :key="r.paket_item_id"><td>{{ r.nama }}</td><td>{{ r.qty }}</td><td>{{ dash(r.satuan) }}</td><td>{{ rp(r.harga_satuan) }}</td><td>{{ rp(r.subtotal) }}</td></tr>
            <tr><td colspan="4"><strong>Total HPS</strong></td><td><strong>{{ rp(data.total_sebelum) }}</strong></td></tr>
          </tbody>
        </table>
        <h3 class="pd-sub">Sesudah — penawaran penyedia</h3>
        <p v-if="!terbuka" class="pd-empty">Tertutup selama penawaran tersegel.</p>
        <p v-else-if="!data.sesudah.length" class="pd-empty">Rincian penawaran belum diisi.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Item</th><th>Wilayah</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Total</th></tr></thead>
          <tbody>
            <tr v-for="(r, i) in data.sesudah" :key="i"><td>{{ r.nama }}</td><td>{{ dash(r.wilayah) }}</td><td>{{ r.qty }}</td><td>{{ dash(r.satuan) }}</td><td>{{ rp(r.harga_satuan) }}</td><td>{{ rp(r.subtotal) }}</td></tr>
            <tr><td colspan="5"><strong>Total penawaran</strong></td><td><strong>{{ rp(data.total_sesudah) }}</strong></td></tr>
          </tbody>
        </table>
        <Message v-if="terbuka && data.sesudah.length && data.selisih != null && Math.abs(data.selisih) > 1" severity="warn" :closable="false">Total rincian berbeda {{ rp(Math.abs(data.selisih)) }} dari harga penawaran.</Message>
      </div>
    </template>
    </div>

    <template #footer>
      <Button label="Tutup" severity="secondary" outlined @click="close" />
      <template v-if="data && terbuka && allowed('putus')">
        <Button v-if="terkunci" label="Batalkan Keputusan" icon="pi pi-undo" severity="secondary" outlined :loading="saving" @click="batalKeputusan" />
        <template v-else>
          <Button label="Revisi" icon="pi pi-replay" severity="secondary" outlined @click="openKeputusan('revisi')" />
          <Button label="Tolak" icon="pi pi-times" severity="danger" outlined @click="openKeputusan('tidak_lengkap')" />
          <Button label="Tandai Lengkap" icon="pi pi-check" :loading="saving" @click="tandaiLengkap" />
        </template>
      </template>
    </template>

    <SphAlasanDialog v-model:visible="dlg.alasan" :title="alasanTitle" :subtitle="data?.vendor?.vendor_nama" :saving="saving" :error="dlg.error" @save="saveAlasan" />
    <SphHargaDialog v-model:visible="dlg.harga" :harga="penawaran?.harga != null ? Number(penawaran.harga) : null" :tkdn="penawaran?.tkdn != null ? Number(penawaran.tkdn) : null" :hps="data?.paket?.paket_hps != null ? Number(data.paket.paket_hps) : null" :saving="saving" :error="dlg.error" @save="saveHarga" />
    <SphRincianDialog v-model:visible="dlg.rincian" :sesudah="data?.sesudah || []" :sebelum="data?.sebelum || []" :harga="penawaran?.harga != null ? Number(penawaran.harga) : null" :saving="saving" :error="dlg.error" @save="saveRincian" />
  </AppModalDialog>
</template>
