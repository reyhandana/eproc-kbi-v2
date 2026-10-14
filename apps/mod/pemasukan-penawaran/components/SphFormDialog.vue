<script setup>
/**
 * Dialog kirim penawaran SPH (AppFormDialog): harga, TKDN, dokumen penawaran (diunggah segera).
 */
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import Select from 'primevue/select';
import { useUtils } from '@/composables/useUtils';
import { SPH_JENIS_OPTIONS } from './sphStatus.js';
import './pemasukan-penawaran-dialog.css';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Ronde yang dituju ({ label, wajib_dokumen, wajib_harga, penawaran }). */
  ronde: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
  /** Fungsi unggah: (file) => Promise<{url, nama}>. */
  upload: { type: Function, required: true },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter + pesan galat ramah
const { formatRupiah, formatUserFacingError } = useUtils();

/** Isian harga/TKDN dan baris dokumen { jenis, url, nama, uploading }. */
const form = reactive({ harga: null, tkdn: null });
const dokumen = ref([]);
const localError = ref('');

/** Isi ulang dari penawaran sebelumnya tiap dialog dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  const p = props.ronde?.penawaran;
  form.harga = p?.harga != null ? Number(p.harga) : null;
  form.tkdn = p?.tkdn != null ? Number(p.tkdn) : null;
  dokumen.value = (p?.dokumen ?? []).map((d) => ({ jenis: d.jenis, url: d.url, nama: 'Berkas terkirim', uploading: false }));
  if (dokumen.value.length === 0) dokumen.value.push({ jenis: 'sph', url: '', nama: '', uploading: false });
  localError.value = '';
});

/** Valid bila wajib harga/dokumen terpenuhi. */
const valid = computed(() => {
  const adaDok = dokumen.value.some((d) => d.url);
  if (props.ronde?.wajib_harga && form.harga == null) return false;
  if (props.ronde?.wajib_dokumen && !adaDok) return false;
  return !dokumen.value.some((d) => d.uploading);
});
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-wallet', label: 'Harga penawaran', value: form.harga != null ? formatRupiah(form.harga) : '' },
  { icon: 'pi pi-percentage', label: 'TKDN', value: form.tkdn != null ? `${form.tkdn}%` : '' },
  { icon: 'pi pi-paperclip', label: 'Dokumen', value: `${dokumen.value.filter((d) => d.url).length} berkas` },
]);

/** Tambah baris dokumen. */
function tambah() {
  dokumen.value.push({ jenis: 'lainnya', url: '', nama: '', uploading: false });
}

/** Hapus baris dokumen. */
function hapus(i) {
  dokumen.value.splice(i, 1);
}

/** Unggah berkas pada satu baris. */
async function pilih(d, file) {
  d.uploading = true;
  localError.value = '';
  try {
    const r = await props.upload(file);
    d.url = r.url;
    d.nama = r.nama || file.name;
  } catch (e) {
    localError.value = formatUserFacingError(e);
  } finally {
    d.uploading = false;
  }
}

/** Kirim payload (hanya baris yang sudah berisi berkas). */
function onSave() {
  emit('save', {
    bidding_ronde_id: props.ronde.bidding_ronde_id,
    harga: form.harga ?? undefined,
    tkdn: form.tkdn ?? undefined,
    dokumen: dokumen.value.filter((d) => d.url).map((d) => ({ jenis: d.jenis, url: d.url, nama: d.nama })),
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-send"
    :title="ronde?.penawaran ? 'Perbarui Penawaran' : 'Kirim Penawaran'"
    badge="SPH"
    subtitle="Harga bersifat rahasia sampai dibuka panitia"
    save-label="Kirim Penawaran"
    :saving="saving"
    :save-disabled="!valid"
    :error="localError || error"
    :valid="valid"
    :summary-rows="summary"
    width="min(58rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="sph-harga">Harga penawaran <span v-if="ronde?.wajib_harga" class="afd-req">*</span></label>
          <InputGroup>
            <InputGroupAddon>Rp</InputGroupAddon>
            <InputNumber v-model="form.harga" input-id="sph-harga" :min="0" locale="id-ID" :max-fraction-digits="2" size="small" class="w-full" />
          </InputGroup>
        </div>
        <div class="afd-field">
          <label for="sph-tkdn">TKDN (%)</label>
          <InputNumber v-model="form.tkdn" input-id="sph-tkdn" :min="0" :max="100" :max-fraction-digits="2" suffix="%" size="small" class="w-full" />
        </div>
      </div>
    </section>
    <section class="afd-section">
      <label>Dokumen penawaran <span v-if="ronde?.wajib_dokumen" class="afd-req">*</span></label>
      <div v-for="(d, i) in dokumen" :key="i" class="pp-req">
        <div class="pp-req-head">
          <Select v-model="d.jenis" :options="SPH_JENIS_OPTIONS" option-label="label" option-value="value" size="small" :aria-label="`Jenis dokumen ${i + 1}`" />
          <Button v-if="dokumen.length > 1" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus dokumen ${i + 1}`" @click="hapus(i)" />
        </div>
        <AppFileDropzone :url="d.url" :file-name="d.nama" :uploading="d.uploading" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="(f) => pilih(d, f)" @clear="d.url = ''; d.nama = ''" @invalid="(m) => (localError = m)" />
      </div>
      <Button label="Tambah dokumen" icon="pi pi-plus" size="small" severity="secondary" outlined @click="tambah" />
    </section>
  </AppFormDialog>
</template>
