<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import './negosiasi-dialog.css';
import { HARI_TIPE_OPTIONS, IKATAN_SATUAN_OPTIONS, JANGKA_OPTIONS, PAJAK_OPTIONS, STATUS_LABEL, STATUS_OPTIONS } from './negoStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Tahap + penyedia + ronde awal. */
  paketTahapId: { type: String, default: '' },
  vendorId: { type: String, default: '' },
  ronde: { type: Number, default: 0 },
});
const emit = defineEmits(['update:visible', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + formatter
const { module, moduleWithFiles } = useApi();
/** Klien API modul ini: semua aksi = option `negosiasi` (action_id negosiasi_{aksi}). */
const stageApi = {
  call: (action, payload = {}) => module(props.moduleId, 'negosiasi', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }),
  upload: (action, payload = {}, files = {}) => moduleWithFiles(props.moduleId, 'negosiasi', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }, files),
};
const { formatRupiah, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil nego detail. */
const data = ref(null);
/** Rincian after yang diedit. */
const rincian = ref([]);
/** Nilai form. */
const form = reactive({});
/** Ronde yang sedang dikerjakan. */
const rondeAktif = ref(1);
/** Sedang memuat / menyimpan / mengunggah BA. */
const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
/** Galat di dalam dialog. */
const error = ref('');
/** URL BA + nama berkas terpilih. */
const baUrl = ref('');
const baNama = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Data terkunci setelah BA diajukan. */
const terkunci = computed(() => data.value?.terkunci === true);
/** Total rincian after (live). */
const totalAfter = computed(() => rincian.value.reduce((a, r) => a + (Number(r.qty) || 0) * (Number(r.harga_satuan) || 0), 0));
/** Penghematan dari penawaran awal ke harga setelah nego. */
const hemat = computed(() => {
  const p = Number(data.value?.penawaran_awal);
  if (!Number.isFinite(p) || p <= 0 || form.harga_akhir == null) return null;
  return { selisih: p - form.harga_akhir, persen: ((p - form.harga_akhir) / p) * 100 };
});
/** Selisih total rincian vs harga setelah nego (peringatan). */
const selisihRincian = computed(() => (rincian.value.length && form.harga_akhir != null ? Math.round((totalAfter.value - form.harga_akhir) * 100) / 100 : null));
/** Valid bila harga setelah nego terisi (kecuali tidak hadir). */
const valid = computed(() => form.status === 'tidak_hadir' || form.harga_akhir != null);
/** Opsi ronde: yang ada + ronde berikutnya. */
const rondeOptions = computed(() => {
  const list = (data.value?.ronde_list ?? []).map((r) => ({ value: Number(r.negosiasi_ronde), label: `Ronde ${r.negosiasi_ronde}` }));
  const next = data.value?.ronde_berikut ?? 1;
  if (!list.some((r) => r.value === next)) list.push({ value: next, label: `Ronde ${next} (baru)` });
  return list;
});
/** Baris ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Penyedia', value: data.value?.vendor?.vendor_nama },
  { icon: 'pi pi-replay', label: 'Ronde', value: String(rondeAktif.value) },
  { icon: 'pi pi-tag', label: 'Penawaran awal', value: data.value?.penawaran_awal != null ? formatRupiah(Number(data.value.penawaran_awal)) : '' },
  { icon: 'pi pi-check-circle', label: 'Harga setelah nego', value: form.harga_akhir != null ? formatRupiah(form.harga_akhir) : '' },
  { icon: 'pi pi-percentage', label: 'Penghematan', value: hemat.value ? `${formatRupiah(hemat.value.selisih)} (${hemat.value.persen.toFixed(2)}%)` : '' },
  { icon: 'pi pi-list', label: 'Total rincian', value: rincian.value.length ? formatRupiah(totalAfter.value) : '' },
  { icon: 'pi pi-flag', label: 'Status', value: STATUS_LABEL[form.status] },
]);

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Date dari nilai tanggal server atau null. */
function toDate(v) {
  return v ? new Date(v) : null;
}

/** Rupiah atau strip. */
function rp(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Salin hasil detail ke form + rincian. */
function applyData(d) {
  data.value = d;
  const n = d.negosiasi ?? {};
  rondeAktif.value = d.ronde;
  Object.assign(form, {
    tanggal_ba: toDate(n.negosiasi_tanggal_ba) ?? new Date(),
    status: n.negosiasi_status ?? 'menunggu',
    tawar_balik: n.negosiasi_tawar_balik != null ? Number(n.negosiasi_tawar_balik) : null,
    harga_akhir: n.negosiasi_harga_akhir != null ? Number(n.negosiasi_harga_akhir) : null,
    kontrak_harga_satuan: n.kontrak_harga_satuan === true,
    kontrak_harga_satuan_ket: n.kontrak_harga_satuan_ket ?? '',
    pajak_tipe: n.pajak_tipe ?? null,
    jangka_waktu_tipe: n.jangka_waktu_tipe ?? null,
    ikatan_jangka_waktu: n.ikatan_jangka_waktu ?? null,
    ikatan_jangka_satuan: n.ikatan_jangka_satuan ?? 'bulan',
    ikatan_jangka_sejak: toDate(n.ikatan_jangka_sejak),
    jangka_waktu_pekerjaan: n.jangka_waktu_pekerjaan ?? null,
    jangka_waktu_hari_tipe: n.jangka_waktu_hari_tipe ?? 'kalender',
    garansi_tipe: n.garansi_tipe ?? '',
    masa_garansi: n.masa_garansi ?? '',
    lingkup_pekerjaan: n.lingkup_pekerjaan ?? '',
    tata_cara_pembayaran: n.tata_cara_pembayaran ?? '',
    korespondensi_pic: n.korespondensi_pic ?? '',
    korespondensi_vendor: n.korespondensi_vendor ?? '',
  });
  baUrl.value = n.negosiasi_ba_url ?? '';
  baNama.value = '';
  rincian.value = (d.after ?? []).map((r) => ({ nama: r.nama, spesifikasi: r.spesifikasi ?? '', wilayah: r.wilayah ?? '', qty: Number(r.qty), satuan: r.satuan ?? '', harga_satuan: Number(r.harga_satuan) }));
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail untuk ronde tertentu (kosong = ronde terakhir). */
async function load(ronde) {
  loading.value = true;
  error.value = '';
  try {
    applyData(unwrap(await stageApi.call('detail', { paket_tahap_id: props.paketTahapId, vendor_id: props.vendorId, ronde: ronde || undefined })));
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Pindah ronde (data ronde baru kosong). */
function pindahRonde(r) {
  if (r === rondeAktif.value) return;
  void load(r);
}

/** Salin rincian Before sebagai titik awal After. */
function salinDariBefore() {
  rincian.value = (data.value?.before ?? []).map((r) => ({ nama: r.nama, spesifikasi: r.spesifikasi ?? '', wilayah: r.wilayah ?? '', qty: Number(r.qty), satuan: r.satuan ?? '', harga_satuan: Number(r.harga_satuan) }));
}

/** Tambah baris After. */
function tambah() {
  rincian.value.push({ nama: '', spesifikasi: '', wilayah: '', qty: 1, satuan: '', harga_satuan: 0 });
}

/** Hapus semua baris After. */
function hapusSemua() {
  rincian.value = [];
}

/** Unggah berkas berita acara; URL disimpan saat Simpan. */
async function uploadBa(file) {
  uploading.value = true;
  error.value = '';
  try {
    const res = await stageApi.upload('ba_upload', { paket_tahap_id: props.paketTahapId }, { file });
    baUrl.value = String(unwrap(res)?.url ?? '');
    baNama.value = file.name;
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
}

/** Simpan detail negosiasi + rincian. */
async function simpan() {
  saving.value = true;
  error.value = '';
  try {
    const iso = (d) => (d ? d.toISOString() : '');
    await stageApi.call('simpan', {
      paket_tahap_id: props.paketTahapId,
      vendor_id: props.vendorId,
      ronde: rondeAktif.value,
      negosiasi_tanggal_ba: iso(form.tanggal_ba),
      negosiasi_status: form.status,
      negosiasi_penawaran: data.value?.penawaran_awal ?? null,
      negosiasi_tawar_balik: form.tawar_balik,
      negosiasi_harga_akhir: form.harga_akhir,
      pajak_tipe: form.pajak_tipe,
      kontrak_harga_satuan: form.kontrak_harga_satuan,
      kontrak_harga_satuan_ket: form.kontrak_harga_satuan_ket,
      jangka_waktu_tipe: form.jangka_waktu_tipe,
      ikatan_jangka_waktu: form.ikatan_jangka_waktu,
      ikatan_jangka_satuan: form.ikatan_jangka_satuan,
      ikatan_jangka_sejak: iso(form.ikatan_jangka_sejak),
      jangka_waktu_pekerjaan: form.jangka_waktu_pekerjaan,
      jangka_waktu_hari_tipe: form.jangka_waktu_hari_tipe,
      garansi_tipe: form.garansi_tipe,
      masa_garansi: form.masa_garansi,
      lingkup_pekerjaan: form.lingkup_pekerjaan,
      tata_cara_pembayaran: form.tata_cara_pembayaran,
      korespondensi_pic: form.korespondensi_pic,
      korespondensi_vendor: form.korespondensi_vendor,
      negosiasi_ba_url: baUrl.value,
      rincian: rincian.value,
    });
    await load(rondeAktif.value);
    emit('changed');
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(() => props.visible, (v) => {
  if (v) void load(props.ronde || undefined);
});
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-money-bill"
    title="Negosiasi"
    :badge="data?.negosiasi ? `Ronde ${rondeAktif}` : 'Data Baru'"
    :subtitle="data?.vendor?.vendor_nama || 'Hasil dan rincian negosiasi dengan penyedia'"
    save-label="Simpan Negosiasi"
    :saving="saving"
    :save-disabled="!valid || terkunci || loading"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    summary-title="Ringkasan Negosiasi"
    :info="terkunci ? 'Berita acara sudah diajukan, data tidak dapat diubah.' : 'Harga setelah negosiasi wajib diisi kecuali penyedia tidak hadir.'"
    width="min(80rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="simpan"
  >
    <template v-if="data">
      <!-- ── Pemilih ronde ── -->
      <div class="sph-dlg">
        <div class="pd-panel-head">
          <div class="afd-field" style="min-width: 14rem">
            <label for="ng-ronde">Ronde negosiasi</label>
            <Select :model-value="rondeAktif" input-id="ng-ronde" :options="rondeOptions" option-label="label" option-value="value" size="small" class="w-full" :disabled="saving || loading" @update:model-value="pindahRonde" />
          </div>
        </div>
      </div>

      <!-- ── 1. Info dokumen & harga ── -->
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-file"></i></span>
          <div><h3 class="afd-section-title">Info Dokumen &amp; Harga</h3><p class="afd-section-hint">Penyedia, status, dan nominal negosiasi.</p></div>
        </div>
        <div class="afd-grid">
          <div class="afd-field">
            <label for="ng-tgl">Tanggal berita acara</label>
            <DatePicker v-model="form.tanggal_ba" input-id="ng-tgl" show-time hour-format="24" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field">
            <label for="ng-status">Status</label>
            <Select v-model="form.status" input-id="ng-status" :options="STATUS_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field">
            <label>Penawaran awal</label>
            <InputText :model-value="data.penawaran_awal != null ? rp(data.penawaran_awal) : 'Tertutup / belum ada'" size="small" class="w-full" disabled aria-label="Penawaran awal" />
          </div>
          <div class="afd-field">
            <label for="ng-tawar">Tawar balik panitia</label>
            <InputNumber v-model="form.tawar_balik" input-id="ng-tawar" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field">
            <label for="ng-harga">Harga setelah nego <span v-if="form.status !== 'tidak_hadir'" class="afd-req">*</span></label>
            <InputNumber v-model="form.harga_akhir" input-id="ng-harga" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" class="w-full" placeholder="Nominal harga negosiasi" :disabled="terkunci" />
          </div>
          <div class="afd-field">
            <label for="ng-pajak">Harga pajak (PPN / PPh)</label>
            <Select v-model="form.pajak_tipe" input-id="ng-pajak" :options="PAJAK_OPTIONS" option-label="label" option-value="value" show-clear placeholder="Pilih" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field afd-span-2">
            <div class="afd-check"><Checkbox v-model="form.kontrak_harga_satuan" binary input-id="ng-khs" :disabled="terkunci" /><label for="ng-khs">Ya, kontrak menggunakan harga satuan</label></div>
            <InputText v-if="form.kontrak_harga_satuan" v-model="form.kontrak_harga_satuan_ket" size="small" class="w-full mt-2" placeholder="Keterangan kontrak harga satuan" aria-label="Keterangan kontrak harga satuan" :disabled="terkunci" />
          </div>
        </div>
      </section>

      <!-- ── 2. Jangka waktu ── -->
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-clock"></i></span>
          <div><h3 class="afd-section-title">Jangka Waktu</h3><p class="afd-section-hint">Ikatan kerja sama dan pekerjaan/pengiriman.</p></div>
        </div>
        <div class="afd-grid">
          <div class="afd-field afd-span-2">
            <label for="ng-jw">Tipe jangka waktu</label>
            <Select v-model="form.jangka_waktu_tipe" input-id="ng-jw" :options="JANGKA_OPTIONS" option-label="label" option-value="value" show-clear placeholder="Pilih tipe" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <template v-if="form.jangka_waktu_tipe === 'ikatan_kerja_sama' || form.jangka_waktu_tipe === 'ikatan_jangka'">
            <div class="afd-field">
              <label for="ng-ik">Ikatan kerja sama selama</label>
              <InputNumber v-model="form.ikatan_jangka_waktu" input-id="ng-ik" :min="0" size="small" class="w-full" :disabled="terkunci" />
            </div>
            <div class="afd-field">
              <label for="ng-iks">Satuan</label>
              <Select v-model="form.ikatan_jangka_satuan" input-id="ng-iks" :options="IKATAN_SATUAN_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" :disabled="terkunci" />
            </div>
            <div class="afd-field afd-span-2">
              <label for="ng-sejak">Sejak</label>
              <DatePicker v-model="form.ikatan_jangka_sejak" input-id="ng-sejak" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" :disabled="terkunci" />
            </div>
          </template>
          <template v-if="form.jangka_waktu_tipe === 'jangka_waktu_pekerjaan' || form.jangka_waktu_tipe === 'ikatan_jangka'">
            <div class="afd-field">
              <label for="ng-jp">Jangka waktu pekerjaan / pengiriman</label>
              <InputNumber v-model="form.jangka_waktu_pekerjaan" input-id="ng-jp" :min="0" size="small" class="w-full" :disabled="terkunci" />
            </div>
            <div class="afd-field">
              <label for="ng-jpt">Satuan</label>
              <Select v-model="form.jangka_waktu_hari_tipe" input-id="ng-jpt" :options="HARI_TIPE_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" :disabled="terkunci" />
            </div>
          </template>
        </div>
      </section>

      <!-- ── 3. Garansi & pemeliharaan ── -->
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-shield"></i></span>
          <div><h3 class="afd-section-title">Garansi &amp; Pemeliharaan</h3><p class="afd-section-hint">Tipe garansi dan masa pemeliharaan.</p></div>
        </div>
        <div class="afd-grid">
          <div class="afd-field">
            <label for="ng-gt">Tipe garansi</label>
            <InputText id="ng-gt" v-model="form.garansi_tipe" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field">
            <label for="ng-mg">Masa garansi / pemeliharaan</label>
            <InputText id="ng-mg" v-model="form.masa_garansi" size="small" class="w-full" placeholder="mis. 12 bulan" :disabled="terkunci" />
          </div>
        </div>
      </section>

      <!-- ── 4. Lingkup & korespondensi ── -->
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-comments"></i></span>
          <div><h3 class="afd-section-title">Lingkup &amp; Korespondensi</h3><p class="afd-section-hint">Pekerjaan, pembayaran, dan PIC.</p></div>
        </div>
        <div class="afd-grid">
          <div class="afd-field afd-span-2">
            <label for="ng-lp">Lingkup pekerjaan</label>
            <Textarea id="ng-lp" v-model="form.lingkup_pekerjaan" rows="3" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field afd-span-2">
            <label for="ng-tc">Tata cara tagihan &amp; pembayaran</label>
            <Textarea id="ng-tc" v-model="form.tata_cara_pembayaran" rows="3" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field">
            <label for="ng-pic">Korespondensi / PIC</label>
            <InputText id="ng-pic" v-model="form.korespondensi_pic" size="small" class="w-full" :disabled="terkunci" />
          </div>
          <div class="afd-field">
            <label for="ng-kv">Korespondensi penyedia</label>
            <InputText id="ng-kv" v-model="form.korespondensi_vendor" size="small" class="w-full" :disabled="terkunci" />
          </div>
        </div>
      </section>

      <!-- ── 5. Rincian harga ── -->
      <section class="afd-section sph-dlg">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-table"></i></span>
          <div><h3 class="afd-section-title">Rincian Harga</h3><p class="afd-section-hint">Perbandingan sebelum dan sesudah negosiasi.</p></div>
        </div>
        <h4 class="pd-sub">Before — {{ data.before_sumber === 'penawaran' ? 'penawaran penyedia' : 'rincian HPS paket' }}</h4>
        <p v-if="!data.before.length" class="pd-empty">Belum ada rincian pembanding.</p>
        <div v-else class="pl-table-scroll">
          <table class="pd-table">
            <thead><tr><th>Item</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Total</th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in data.before" :key="i"><td>{{ r.nama }}</td><td>{{ r.qty }}</td><td>{{ r.satuan || '—' }}</td><td>{{ rp(r.harga_satuan) }}</td><td>{{ rp(r.subtotal) }}</td></tr>
              <tr><td colspan="4"><strong>Total</strong></td><td><strong>{{ rp(data.total_before) }}</strong></td></tr>
            </tbody>
          </table>
        </div>
        <div class="pd-panel-head">
          <h4 class="pd-sub" style="margin-bottom: 0">After — hasil negosiasi</h4>
          <div v-if="!terkunci" class="pd-panel-actions">
            <Button label="Salin dari Before" icon="pi pi-copy" severity="secondary" outlined size="small" :disabled="!data.before.length" @click="salinDariBefore" />
            <Button label="Tambah Baris" icon="pi pi-plus" size="small" @click="tambah" />
            <Button label="Hapus Semua" icon="pi pi-trash" severity="danger" outlined size="small" :disabled="!rincian.length" @click="hapusSemua" />
          </div>
        </div>
        <p v-if="!rincian.length" class="pd-empty">Belum ada rincian hasil negosiasi.</p>
        <div v-else class="pl-table-scroll">
          <table class="pd-table">
            <thead><tr><th>Item</th><th>Spesifikasi</th><th>Wilayah</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Total</th><th></th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in rincian" :key="i">
                <td><InputText v-model="r.nama" size="small" class="w-full" :disabled="terkunci" :aria-label="`Nama item ${i + 1}`" /></td>
                <td><InputText v-model="r.spesifikasi" size="small" class="w-full" :disabled="terkunci" :aria-label="`Spesifikasi item ${i + 1}`" /></td>
                <td><InputText v-model="r.wilayah" size="small" style="width: 7rem" :disabled="terkunci" :aria-label="`Wilayah item ${i + 1}`" /></td>
                <td><InputNumber v-model="r.qty" :min="0" :max-fraction-digits="4" size="small" input-style="width: 5rem" :disabled="terkunci" :aria-label="`Qty item ${i + 1}`" /></td>
                <td><InputText v-model="r.satuan" size="small" style="width: 5rem" :disabled="terkunci" :aria-label="`Satuan item ${i + 1}`" /></td>
                <td><InputNumber v-model="r.harga_satuan" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" input-style="width: 9rem" :disabled="terkunci" :aria-label="`Harga satuan item ${i + 1}`" /></td>
                <td>{{ rp((Number(r.qty) || 0) * (Number(r.harga_satuan) || 0)) }}</td>
                <td><Button v-if="!terkunci" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus baris ${i + 1}`" @click="rincian.splice(i, 1)" /></td>
              </tr>
              <tr><td colspan="6"><strong>Total</strong></td><td colspan="2"><strong>{{ rp(totalAfter) }}</strong></td></tr>
            </tbody>
          </table>
        </div>
        <p v-if="selisihRincian != null && Math.abs(selisihRincian) > 1" class="pd-empty" style="color: #b45309">Total rincian berbeda {{ rp(Math.abs(selisihRincian)) }} dari harga setelah nego.</p>
      </section>

      <!-- ── 6. Berita acara ── -->
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-cloud-upload"></i></span>
          <div><h3 class="afd-section-title">Berita Acara</h3><p class="afd-section-hint">Unggah berkas, simpan, lalu ajukan dari daftar peserta.</p></div>
        </div>
        <AppFileDropzone
          :url="baUrl"
          :file-name="baNama"
          :uploading="uploading"
          :disabled="terkunci"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
          hint="PDF, gambar, Word, atau Excel · Maks. 10 MB"
          @select="uploadBa"
          @clear="baUrl = ''"
          @invalid="(m) => (error = m)"
        />
      </section>
    </template>
  </AppFormDialog>
</template>
