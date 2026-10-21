<script setup>
/**
 * Dialog tambah/ubah satu calon vendor usulan (preferensi unit).
 * Baris masuk daftar setelah Simpan; persist lewat form request.
 */
import { computed, reactive, ref, watch } from 'vue';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Mode: tambah | ubah. */
  mode: { type: String, default: 'tambah' },
  /** Baris awal (mode ubah); null = baru. */
  item: { type: Object, default: null },
  /** Opsi vendor aktif (terdaftar). */
  vendorOptions: { type: Array, default: () => [] },
  /** Boleh unggah quotation (request sudah punya PK). */
  canUpload: { type: Boolean, default: false },
  /** Sedang mengunggah berkas. */
  uploading: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible', 'save', 'cari-vendor', 'upload-quotation']);

// Formatter rupiah untuk ringkasan
const { formatRupiah } = useUtils();

/** Opsi status calon vendor. */
const statusOptions = [
  { label: 'Vendor sudah terdaftar', value: 'terdaftar' },
  { label: 'Vendor baru', value: 'baru' },
];

/** Draf isian dialog. */
const draft = reactive({
  request_vendor_id: null,
  _key: null,
  vendor_id: null,
  request_vendor_nama: '',
  request_vendor_status: 'terdaftar',
  request_vendor_estimasi_harga: null,
  request_vendor_quotation_url: null,
  request_vendor_quotation_nama: null,
  request_vendor_alasan: '',
});
/** Galat validasi di dalam dialog. */
const error = ref('');

/** Isi draf tiap dialog dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    const it = props.item;
    draft.request_vendor_id = it?.request_vendor_id ?? null;
    draft._key = it?._key ?? null;
    draft.vendor_id = it?.vendor_id ?? null;
    draft.request_vendor_nama = it?.request_vendor_nama ?? '';
    draft.request_vendor_status = it?.request_vendor_status === 'baru' ? 'baru' : 'terdaftar';
    draft.request_vendor_estimasi_harga =
      it?.request_vendor_estimasi_harga != null && it?.request_vendor_estimasi_harga !== ''
        ? Number(it.request_vendor_estimasi_harga)
        : null;
    draft.request_vendor_quotation_url = it?.request_vendor_quotation_url ?? null;
    draft.request_vendor_quotation_nama = it?.request_vendor_quotation_nama ?? null;
    draft.request_vendor_alasan = it?.request_vendor_alasan ?? '';
    error.value = '';
  },
);

/** Label status untuk ringkasan. */
const statusLabel = computed(() =>
  draft.request_vendor_status === 'terdaftar' ? 'Sudah terdaftar' : 'Vendor baru',
);

/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Nama vendor', value: draft.request_vendor_nama },
  { icon: 'pi pi-tag', label: 'Status', value: statusLabel.value },
  {
    icon: 'pi pi-wallet',
    label: 'Estimasi',
    value: draft.request_vendor_estimasi_harga != null ? formatRupiah(draft.request_vendor_estimasi_harga) : '',
  },
  {
    icon: 'pi pi-file',
    label: 'Quotation',
    value: draft.request_vendor_quotation_nama || (draft.request_vendor_quotation_url ? 'Ada berkas' : ''),
  },
]);

/** Form siap disimpan. */
const formValid = computed(() => {
  if (draft.request_vendor_status === 'terdaftar') return Boolean(draft.vendor_id);
  return String(draft.request_vendor_nama || '').trim() !== '';
});

/** Ganti status → bersihkan tautan master bila jadi vendor baru. */
function onStatusChange(val) {
  draft.request_vendor_status = val;
  if (val === 'baru') {
    draft.vendor_id = null;
  } else if (draft.vendor_id) {
    const opt = props.vendorOptions.find((o) => String(o.vendor_id) === String(draft.vendor_id));
    if (opt) draft.request_vendor_nama = opt.vendor_nama || '';
  }
}

/** Pilih vendor terdaftar. */
function onPickVendor(vendorId) {
  draft.vendor_id = vendorId || null;
  if (!vendorId) {
    draft.request_vendor_nama = '';
    return;
  }
  const opt = props.vendorOptions.find((o) => String(o.vendor_id) === String(vendorId));
  draft.request_vendor_nama = opt?.vendor_nama || '';
}

/** Cari vendor di server. */
function onCari(keyword) {
  emit('cari-vendor', String(keyword ?? '').trim());
}

/** Pilih berkas quotation. */
function onFileChange(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  emit('upload-quotation', file, (result) => {
    if (!result) return;
    draft.request_vendor_quotation_url = result.url || null;
    draft.request_vendor_quotation_nama = result.nama || file.name || null;
  });
}

/** Validasi lalu kirim baris ke form pemanggil. */
function onSave() {
  if (draft.request_vendor_status === 'terdaftar' && !draft.vendor_id) {
    error.value = 'Pilih vendor yang sudah terdaftar di sistem.';
    return;
  }
  if (draft.request_vendor_status === 'baru' && !String(draft.request_vendor_nama || '').trim()) {
    error.value = 'Nama calon vendor wajib diisi.';
    return;
  }
  error.value = '';
  emit('save', {
    request_vendor_id: draft.request_vendor_id,
    _key: draft._key,
    vendor_id: draft.request_vendor_status === 'terdaftar' ? draft.vendor_id : null,
    request_vendor_nama: String(draft.request_vendor_nama || '').trim(),
    request_vendor_status: draft.request_vendor_status,
    request_vendor_estimasi_harga: draft.request_vendor_estimasi_harga,
    request_vendor_quotation_url: draft.request_vendor_quotation_url,
    request_vendor_quotation_nama: draft.request_vendor_quotation_nama,
    request_vendor_alasan: String(draft.request_vendor_alasan || '').trim(),
    uploading: false,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-users"
    :title="mode === 'ubah' ? 'Ubah Calon Vendor' : 'Tambah Calon Vendor'"
    :badge="mode === 'ubah' ? 'Ubah Data' : 'Data Baru'"
    subtitle="Usulan unit; tidak mengikat keputusan tim pengadaan"
    save-label="Simpan"
    :error="error"
    :valid="formValid"
    :summary-rows="summary"
    width="min(56rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="cvd-status">Status Vendor <span class="afd-req">*</span></label>
          <Select
            id="cvd-status"
            :model-value="draft.request_vendor_status"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
            @update:model-value="onStatusChange"
          />
        </div>
        <div class="afd-field afd-span-2">
          <label for="cvd-nama">Nama Vendor <span class="afd-req">*</span></label>
          <Select
            v-if="draft.request_vendor_status === 'terdaftar'"
            id="cvd-nama"
            :model-value="draft.vendor_id"
            :options="vendorOptions"
            option-label="vendor_nama"
            option-value="vendor_id"
            filter
            show-clear
            placeholder="Pilih vendor terdaftar"
            size="small"
            class="w-full"
            @show="() => onCari('')"
            @filter="(e) => onCari(e.value)"
            @update:model-value="onPickVendor"
          />
          <InputText
            v-else
            id="cvd-nama"
            v-model="draft.request_vendor_nama"
            size="small"
            class="w-full"
            placeholder="Contoh: PT Teknologi Edukasi"
          />
        </div>
        <div class="afd-field afd-span-2">
          <label for="cvd-est">Estimasi Harga Penawaran (Rp)</label>
          <InputGroup>
            <InputGroupAddon>Rp</InputGroupAddon>
            <InputNumber
              v-model="draft.request_vendor_estimasi_harga"
              input-id="cvd-est"
              locale="id-ID"
              :min="0"
              size="small"
              class="w-full"
              placeholder="Contoh: 19500000"
            />
          </InputGroup>
        </div>
        <div class="afd-field afd-span-2">
          <label for="cvd-quot">Quotation / Penawaran (PDF, Gambar)</label>
          <div class="cvd-file">
            <input
              id="cvd-quot"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              class="cvd-file__input"
              :disabled="!canUpload || uploading"
              @change="onFileChange"
            />
            <span v-if="uploading" class="cvd-file__meta">Mengunggah…</span>
            <a
              v-else-if="draft.request_vendor_quotation_url"
              :href="draft.request_vendor_quotation_url"
              target="_blank"
              rel="noopener noreferrer"
              class="cvd-file__meta"
            >{{ draft.request_vendor_quotation_nama || 'Lihat berkas' }}</a>
            <small v-else-if="!canUpload" class="afd-hint">Simpan draft request terlebih dahulu untuk mengunggah.</small>
          </div>
        </div>
        <div class="afd-field afd-span-2">
          <label for="cvd-alasan">Alasan Mengusulkan Vendor</label>
          <Textarea
            id="cvd-alasan"
            v-model="draft.request_vendor_alasan"
            rows="3"
            class="w-full"
            placeholder="Contoh: kompatibel dengan perangkat yang ada, pernah bekerja sama, tersedia stok…"
          />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>

<style scoped>
.cvd-file {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
}
.cvd-file__input {
  font-size: 0.82rem;
  max-width: 100%;
}
.cvd-file__meta {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--fw-accent, var(--p-primary-color, #2563eb));
}
</style>
