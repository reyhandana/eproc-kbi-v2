<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './masa-sanggah-dialog.css';
import { JENIS_OPTIONS, KEPUTUSAN_OPTIONS, STATUS_LABEL, STATUS_TONE } from './sanggahStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** paket_tahap_id tahap masa_sanggah. */
  paketTahapId: { type: String, default: '' },
  /** Sanggah yang ditinjau ('' = catat sanggah baru). */
  sanggahId: { type: String, default: '' },
  /** Calon penyedia untuk sanggah baru. */
  peserta: { type: Array, default: () => [] },
});
const emit = defineEmits(['update:visible', 'changed', 'created']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + toast + konfirmasi + formatter
const { module, moduleWithFiles } = useApi();
/** Klien API modul ini: semua aksi = option `masa_sanggah` (action_id masa_sanggah_{aksi}). */
const stageApi = {
  call: (action, payload = {}) => module(props.moduleId, 'masa_sanggah', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }),
  upload: (action, payload = {}, files = {}) => moduleWithFiles(props.moduleId, 'masa_sanggah', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }, files),
};
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil sanggah detail (null saat mode baru). */
const data = ref(null);
/** Sedang memuat / menyimpan / mengunggah. */
const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
/** Galat di dalam dialog. */
const error = ref('');
/** Form sanggah baru. */
const baru = reactive({ vendor_id: null, alasan: '' });
/** Form keputusan. */
const putusan = reactive({ status: 'diproses', tindak_lanjut: '', batalkan_penetapan: false });
/** Form dokumen yang akan ditambahkan + berkasnya. */
const dok = reactive({ jenis: 'Surat Sanggah', nama: '', nomor: '', tanggal: null, file: null });

// ============================================================
// COMPUTED
// ============================================================
/** Mode catat baru. */
const modeBaru = computed(() => !props.sanggahId);
/** Sanggah sudah diputuskan → hanya baca. */
const terkunci = computed(() => data.value?.sanggah?.terkunci === true);
/** Valid: baru = penyedia + alasan; detail = keputusan lengkap. */
const valid = computed(() => {
  if (modeBaru.value) return !!baru.vendor_id && !!baru.alasan.trim();
  if (putusan.status === 'diproses') return true;
  return !!putusan.tindak_lanjut.trim();
});
/** Opsi penyedia untuk sanggah baru. */
const pesertaOptions = computed(() => props.peserta.map((p) => ({ value: p.vendor_id, label: p.vendor_nama })));
/** Ringkasan kanan. */
const summary = computed(() => {
  const v = data.value?.vendor;
  const nama = modeBaru.value ? pesertaOptions.value.find((o) => o.value === baru.vendor_id)?.label : v?.vendor_nama;
  return [
    { icon: 'pi pi-building', label: 'Penyedia', value: nama },
    { icon: 'pi pi-flag', label: 'Status', value: modeBaru.value ? 'Diajukan' : STATUS_LABEL[data.value?.sanggah?.status] },
    { icon: 'pi pi-paperclip', label: 'Dokumen', value: modeBaru.value ? '' : String(data.value?.dokumen?.length ?? 0) },
    { icon: 'pi pi-gavel', label: 'Keputusan', value: terkunci.value ? STATUS_LABEL[data.value.sanggah.status] : (KEPUTUSAN_OPTIONS.find((o) => o.value === putusan.status)?.label ?? '') },
  ];
});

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

/** Isi ulang form dari hasil detail. */
function applyData(d) {
  data.value = d;
  putusan.status = d.sanggah.status === 'diajukan' ? 'diproses' : d.sanggah.status;
  putusan.tindak_lanjut = d.sanggah.tindak_lanjut ?? '';
  putusan.batalkan_penetapan = false;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail sanggah. */
async function load(id) {
  loading.value = true;
  error.value = '';
  try {
    applyData(unwrap(await stageApi.call('detail', { paket_tahap_id: props.paketTahapId, sanggah_id: id })));
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Pilih berkas dokumen sanggah. */
function pilihBerkas(file) {
  dok.file = file;
  if (!dok.nama) dok.nama = file.name;
}

/** Tambahkan dokumen sanggah ke sanggah yang ditinjau. */
async function tambahDokumen() {
  if (!dok.file) return;
  uploading.value = true;
  error.value = '';
  try {
    await stageApi.upload('dokumen_upload', { paket_tahap_id: props.paketTahapId, sanggah_id: props.sanggahId, jenis: dok.jenis, nama: dok.nama, nomor: dok.nomor, tanggal: dok.tanggal ? dok.tanggal.toISOString() : '' }, { file: dok.file });
    Object.assign(dok, { nama: '', nomor: '', tanggal: null, file: null });
    await load(props.sanggahId);
    emit('changed');
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
}

/** Hapus dokumen setelah konfirmasi. */
async function hapusDokumen(d) {
  const ok = await confirm('Hapus dokumen?', d.dokumen_nama || d.dokumen_jenis, 'Ya, hapus');
  if (!ok) return;
  try {
    await stageApi.call('dokumen_delete', { paket_tahap_id: props.paketTahapId, sanggah_dokumen_id: d.sanggah_dokumen_id });
    await load(props.sanggahId);
    emit('changed');
  } catch (e) {
    error.value = formatUserFacingError(e);
  }
}

/** Simpan: mode baru = catat sanggah; mode detail = simpan keputusan. */
async function simpan() {
  saving.value = true;
  error.value = '';
  try {
    if (modeBaru.value) {
      const res = await stageApi.call('catat', { paket_tahap_id: props.paketTahapId, vendor_id: baru.vendor_id, alasan: baru.alasan });
      toast.success(res?.message || 'Sanggah dicatat');
      emit('created', String(unwrap(res)?.sanggah_id ?? ''));
      return;
    }
    const res = await stageApi.call('putuskan', { paket_tahap_id: props.paketTahapId, sanggah_id: props.sanggahId, status: putusan.status, tindak_lanjut: putusan.tindak_lanjut, batalkan_penetapan: putusan.batalkan_penetapan });
    const out = unwrap(res);
    toast.success(res?.message || 'Keputusan disimpan');
    if (out?.penetapan_dibatalkan) toast.info('Penetapan pemenang dibatalkan. Pemenang dapat dipilih ulang.');
    await load(props.sanggahId);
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
  if (!v) return;
  error.value = '';
  data.value = null;
  Object.assign(baru, { vendor_id: null, alasan: '' });
  Object.assign(dok, { jenis: 'Surat Sanggah', nama: '', nomor: '', tanggal: null, file: null });
  if (props.sanggahId) void load(props.sanggahId);
});
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-megaphone"
    :title="modeBaru ? 'Catat Sanggah' : 'Tinjau Sanggah'"
    :badge="modeBaru ? 'Data Baru' : STATUS_LABEL[data?.sanggah?.status] || ''"
    :subtitle="modeBaru ? 'Sanggah yang diterima dari penyedia' : data?.vendor?.vendor_nama || ''"
    :save-label="modeBaru ? 'Catat Sanggah' : 'Simpan Keputusan'"
    :saving="saving"
    :save-disabled="!valid || terkunci || loading"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    summary-title="Ringkasan Sanggah"
    :info="terkunci ? 'Sanggah sudah diputuskan, data tidak dapat diubah.' : 'Penyedia diberi tahu setelah sanggah diputuskan.'"
    width="min(72rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="simpan"
  >
    <!-- ── Mode catat baru ── -->
    <section v-if="modeBaru" class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-building"></i></span>
        <div><h3 class="afd-section-title">Sanggah penyedia</h3><p class="afd-section-hint">Dokumen pendukung ditambahkan setelah sanggah dicatat.</p></div>
      </div>
      <div class="afd-field">
        <label for="sg-vendor">Penyedia <span class="afd-req">*</span></label>
        <Select v-model="baru.vendor_id" input-id="sg-vendor" :options="pesertaOptions" option-label="label" option-value="value" filter placeholder="Pilih penyedia" size="small" class="w-full" />
      </div>
      <div class="afd-field">
        <label for="sg-alasan">Alasan sanggah <span class="afd-req">*</span></label>
        <Textarea id="sg-alasan" v-model="baru.alasan" rows="5" size="small" class="w-full" />
      </div>
    </section>

    <!-- ── Mode tinjau ── -->
    <template v-else-if="data">
      <section class="afd-section sph-dlg">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-building"></i></span>
          <div><h3 class="afd-section-title">Informasi Penyedia</h3><p class="afd-section-hint">Identitas dan klasifikasi usaha.</p></div>
        </div>
        <dl class="pl-d-dl">
          <dt>Nama perusahaan</dt><dd>{{ dash(data.vendor?.vendor_nama) }}</dd>
          <dt>Alamat</dt><dd>{{ dash(data.vendor?.vendor_alamat) }}</dd>
          <dt>NPWP</dt><dd>{{ dash(data.vendor?.vendor_npwp) }}</dd>
          <dt>NIB</dt><dd>{{ dash(data.vendor?.vendor_nib) }}</dd>
          <dt>Email / Telepon</dt><dd>{{ dash(data.vendor?.vendor_email) }} · {{ dash(data.vendor?.vendor_telp) }}</dd>
          <dt>Klasifikasi usaha</dt><dd>{{ dash(data.vendor?.vendor_klasifikasi_usaha) }}</dd>
          <dt>Bidang usaha</dt><dd>{{ dash(data.vendor?.vendor_bidang_usaha) }}</dd>
          <dt>Wilayah layanan</dt><dd>{{ dash(data.vendor?.vendor_wilayah_layanan) }}</dd>
        </dl>
      </section>

      <section class="afd-section sph-dlg">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-file"></i></span>
          <div><h3 class="afd-section-title">Alasan &amp; Dokumen Sanggah</h3><p class="afd-section-hint">Disampaikan penyedia, dicatat {{ data.sanggah.dibuat_pada ? formatDate(data.sanggah.dibuat_pada, 'HARI_DMY_JAM') : '' }}.</p></div>
        </div>
        <p class="pd-sub" style="margin-top: 0">Alasan sanggah</p>
        <p style="white-space: pre-wrap; font-size: 0.85rem">{{ data.sanggah.alasan }}</p>
        <p class="pd-sub">Dokumen sanggah</p>
        <p v-if="!data.dokumen.length" class="pd-empty">Belum ada dokumen.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Jenis</th><th>Keterangan</th><th>Nomor</th><th>Tanggal</th><th>Berkas</th><th></th></tr></thead>
          <tbody>
            <tr v-for="d in data.dokumen" :key="d.sanggah_dokumen_id">
              <td>{{ d.dokumen_jenis }}</td><td>{{ dash(d.dokumen_nama) }}</td><td>{{ dash(d.dokumen_nomor) }}</td>
              <td>{{ d.dokumen_tanggal ? formatDate(d.dokumen_tanggal, 'DMY') : '—' }}</td>
              <td><a :href="d.dokumen_url" target="_blank" rel="noopener">Lihat berkas</a></td>
              <td class="aw-row-actions"><Button v-if="!terkunci" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus dokumen ${d.dokumen_jenis}`" @click="hapusDokumen(d)" /></td>
            </tr>
          </tbody>
        </table>
        <div v-if="!terkunci" class="afd-grid" style="margin-top: 0.75rem">
          <div class="afd-field">
            <label for="sg-djenis">Jenis dokumen</label>
            <Select v-model="dok.jenis" input-id="sg-djenis" :options="JENIS_OPTIONS" editable size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="sg-dnomor">Nomor</label>
            <InputText id="sg-dnomor" v-model="dok.nomor" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="sg-dnama">Keterangan</label>
            <InputText id="sg-dnama" v-model="dok.nama" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="sg-dtgl">Tanggal</label>
            <DatePicker v-model="dok.tanggal" input-id="sg-dtgl" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
          </div>
          <div class="afd-field afd-span-2">
            <AppFileDropzone :url="dok.file ? dok.file.name : ''" :file-name="dok.file ? dok.file.name : ''" :size="dok.file ? dok.file.size : 0" :uploading="uploading" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="pilihBerkas" @clear="dok.file = null" @invalid="(m) => (error = m)" />
            <Button label="Tambahkan Dokumen" icon="pi pi-plus" size="small" class="mt-2" :disabled="!dok.file" :loading="uploading" @click="tambahDokumen" />
          </div>
        </div>
      </section>

      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-check-square"></i></span>
          <div><h3 class="afd-section-title">Keputusan</h3><p class="afd-section-hint">Tetapkan hasil peninjauan sanggah.</p></div>
        </div>
        <template v-if="terkunci">
          <p><span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[data.sanggah.status]}`">{{ STATUS_LABEL[data.sanggah.status] }}</span></p>
          <p style="white-space: pre-wrap; font-size: 0.85rem">{{ dash(data.sanggah.tindak_lanjut) }}</p>
          <p class="afd-hint">Diputuskan {{ data.sanggah.diputuskan_pada ? formatDate(data.sanggah.diputuskan_pada, 'HARI_DMY_JAM') : '—' }}</p>
        </template>
        <template v-else>
          <div class="afd-field">
            <label for="sg-putus">Keputusan</label>
            <Select v-model="putusan.status" input-id="sg-putus" :options="KEPUTUSAN_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="sg-tl">Keterangan keputusan <span v-if="putusan.status !== 'diproses'" class="afd-req">*</span></label>
            <Textarea id="sg-tl" v-model="putusan.tindak_lanjut" rows="4" size="small" class="w-full" />
          </div>
          <div v-if="putusan.status === 'diterima'" class="afd-check">
            <Checkbox v-model="putusan.batalkan_penetapan" binary input-id="sg-batal" />
            <label for="sg-batal">Batalkan penetapan pemenang paket ini (pemenang dapat dipilih ulang)</label>
          </div>
        </template>
      </section>
    </template>
  </AppFormDialog>
</template>
