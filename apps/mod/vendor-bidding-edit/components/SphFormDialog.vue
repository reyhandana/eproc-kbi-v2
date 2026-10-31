<script setup>
/**
 * Dialog kirim penawaran SPH (AppFormDialog): harga, TKDN, dokumen penawaran (diunggah segera).
 */
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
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
  /** Item paket sebagai kerangka rincian ({ paket_item_id, nama, spesifikasi, qty, satuan }); tanpa harga. */
  itemPaket: { type: Array, default: () => [] },
  /** Fungsi impor: (file) => Promise<baris[]>. */
  importRincian: { type: Function, default: null },
  /** Fungsi unduh template Excel. */
  unduhTemplate: { type: Function, default: null },
  /** Syarat profil-atau-unggah yang boleh disimpan ke kelengkapan ({ tender_requirement_type_id, nama }). */
  kelengkapan: { type: Array, default: () => [] },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter + pesan galat ramah
const { formatRupiah, formatUserFacingError } = useUtils();

/** Isian harga/TKDN dan baris dokumen { jenis, url, nama, uploading }. */
const form = reactive({ harga: null, tkdn: null });
const dokumen = ref([]);
/** Baris rincian harga { paket_item_id, nama, spesifikasi, wilayah, qty, satuan, harga_satuan }. */
const rincian = ref([]);
/** Sedang membaca berkas impor rincian. */
const importing = ref(false);
const localError = ref('');

/** Isi ulang dari penawaran sebelumnya tiap dialog dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  const p = props.ronde?.penawaran;
  form.harga = p?.harga != null ? Number(p.harga) : null;
  form.tkdn = p?.tkdn != null ? Number(p.tkdn) : null;
  rincian.value = (p?.rincian ?? []).map((r) => ({ paket_item_id: r.paket_item_id ?? null, nama: r.nama, spesifikasi: r.spesifikasi ?? '', wilayah: r.wilayah ?? '', qty: Number(r.qty ?? 0), satuan: r.satuan ?? '', harga_satuan: Number(r.harga_satuan ?? 0) }));
  dokumen.value = (p?.dokumen ?? []).map((d) => ({ jenis: d.jenis, url: d.url, nama: 'Berkas terkirim', tender_requirement_type_id: null, uploading: false }));
  if (dokumen.value.length === 0) dokumen.value.push({ jenis: 'sph', url: '', nama: '', tender_requirement_type_id: null, uploading: false });
  localError.value = '';
});

/** Subtotal satu baris rincian (dibulatkan 2 desimal, selaras server). */
function subtotal(r) {
  return Math.round(Number(r.qty || 0) * Number(r.harga_satuan || 0) * 100) / 100;
}
/** Baris rincian yang terisi nama; hanya ini yang dikirim dan dihitung. */
const barisAktif = computed(() => rincian.value.filter((r) => String(r.nama ?? '').trim() !== ''));
/** Total rincian; bila ada baris, harga penawaran mengikuti total ini. */
const totalRincian = computed(() => Math.round(barisAktif.value.reduce((a, r) => a + subtotal(r), 0) * 100) / 100);
/** Harga yang akan berlaku: total rincian bila ada baris, selain itu isian manual. */
const hargaEfektif = computed(() => (barisAktif.value.length > 0 ? totalRincian.value : form.harga));

/** Isi rincian dari item paket (nama, spesifikasi, qty, satuan); penyedia mengisi harga satuan. */
function isiDariItem() {
  rincian.value = props.itemPaket.map((it) => ({ paket_item_id: it.paket_item_id, nama: it.nama, spesifikasi: it.spesifikasi ?? '', wilayah: '', qty: Number(it.qty ?? 0), satuan: it.satuan ?? '', harga_satuan: 0 }));
}

/** Tambah baris rincian kosong. */
function tambahBaris() {
  rincian.value.push({ paket_item_id: null, nama: '', spesifikasi: '', wilayah: '', qty: 1, satuan: '', harga_satuan: 0 });
}

/** Hapus baris rincian. */
function hapusBaris(i) {
  rincian.value.splice(i, 1);
}

/** Impor rincian dari Excel/CSV; menggantikan baris yang ada. */
async function pilihImpor(file) {
  if (!props.importRincian) return;
  importing.value = true;
  localError.value = '';
  try {
    const baris = await props.importRincian(file);
    rincian.value = baris.map((b) => ({ paket_item_id: null, nama: b.nama, spesifikasi: b.spesifikasi ?? '', wilayah: b.wilayah ?? '', qty: Number(b.qty ?? 0), satuan: b.satuan ?? '', harga_satuan: Number(b.harga_satuan ?? 0) }));
  } catch (e) {
    localError.value = formatUserFacingError(e);
  } finally {
    importing.value = false;
  }
}

/** Valid bila wajib harga/dokumen terpenuhi. */
const valid = computed(() => {
  const adaDok = dokumen.value.some((d) => d.url);
  if (props.ronde?.wajib_harga && hargaEfektif.value == null) return false;
  if (barisAktif.value.length > 0 && totalRincian.value <= 0) return false;
  if (props.ronde?.wajib_dokumen && !adaDok) return false;
  return !dokumen.value.some((d) => d.uploading);
});
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-wallet', label: 'Harga penawaran', value: hargaEfektif.value != null ? formatRupiah(hargaEfektif.value) : '' },
  { icon: 'pi pi-percentage', label: 'TKDN', value: form.tkdn != null ? `${form.tkdn}%` : '' },
  { icon: 'pi pi-paperclip', label: 'Dokumen', value: `${dokumen.value.filter((d) => d.url).length} berkas` },
]);

/** Tambah baris dokumen. */
function tambah() {
  dokumen.value.push({ jenis: 'lainnya', url: '', nama: '', tender_requirement_type_id: null, uploading: false });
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
    harga: barisAktif.value.length > 0 ? undefined : (form.harga ?? undefined),
    rincian: barisAktif.value.map((r) => ({ paket_item_id: r.paket_item_id, nama: r.nama, spesifikasi: r.spesifikasi, wilayah: r.wilayah, qty: r.qty, satuan: r.satuan, harga_satuan: r.harga_satuan })),
    tkdn: form.tkdn ?? undefined,
    dokumen: dokumen.value.filter((d) => d.url).map((d) => {
      const picked = props.kelengkapan.find((k) => k.tender_requirement_type_id === d.tender_requirement_type_id);
      const pakaiProfil = Boolean(picked?.terpenuhi && picked?.vendor_dokumen_id);
      return {
        jenis: d.jenis,
        url: d.url,
        nama: d.nama,
        tender_requirement_type_id: pakaiProfil ? undefined : d.tender_requirement_type_id || undefined,
        profil_vendor_dokumen_id: pakaiProfil ? picked.vendor_dokumen_id : undefined,
      };
    }),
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
            <InputNumber v-if="barisAktif.length === 0" v-model="form.harga" input-id="sph-harga" :min="0" locale="id-ID" :max-fraction-digits="2" size="small" class="w-full" />
            <InputNumber v-else :model-value="totalRincian" input-id="sph-harga" disabled locale="id-ID" :max-fraction-digits="2" size="small" class="w-full" />
          </InputGroup>
          <small v-if="barisAktif.length > 0">Dihitung otomatis dari total rincian harga di bawah.</small>
        </div>
        <div class="afd-field">
          <label for="sph-tkdn">TKDN (%)</label>
          <InputNumber v-model="form.tkdn" input-id="sph-tkdn" :min="0" :max="100" :max-fraction-digits="2" suffix="%" size="small" class="w-full" />
        </div>
      </div>
    </section>
    <section class="afd-section">
      <label>Rincian harga <small>(opsional)</small></label>
      <div class="pl-table-scroll">
        <table v-if="rincian.length" class="pd-table">
          <thead><tr><th>Nama</th><th>Spesifikasi</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Subtotal</th><th></th></tr></thead>
          <tbody>
            <tr v-for="(r, i) in rincian" :key="i">
              <td><InputText v-model="r.nama" size="small" :aria-label="`Nama rincian ${i + 1}`" /></td>
              <td><InputText v-model="r.spesifikasi" size="small" :aria-label="`Spesifikasi rincian ${i + 1}`" /></td>
              <td><InputNumber v-model="r.qty" :min="0" :max-fraction-digits="4" size="small" :aria-label="`Jumlah rincian ${i + 1}`" /></td>
              <td><InputText v-model="r.satuan" size="small" :aria-label="`Satuan rincian ${i + 1}`" /></td>
              <td><InputNumber v-model="r.harga_satuan" :min="0" locale="id-ID" :max-fraction-digits="2" size="small" :aria-label="`Harga satuan rincian ${i + 1}`" /></td>
              <td>{{ formatRupiah(subtotal(r)) }}</td>
              <td><Button icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus rincian ${i + 1}`" @click="hapusBaris(i)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="barisAktif.length" class="pd-sub">Total rincian: <strong>{{ formatRupiah(totalRincian) }}</strong></p>
      <div class="pp-req-head">
        <Button v-if="itemPaket.length" label="Isi dari item paket" icon="pi pi-list" size="small" severity="secondary" outlined @click="isiDariItem" />
        <Button label="Tambah baris" icon="pi pi-plus" size="small" severity="secondary" outlined @click="tambahBaris" />
        <Button v-if="unduhTemplate" label="Unduh template" icon="pi pi-download" size="small" severity="secondary" outlined @click="unduhTemplate" />
      </div>
      <AppFileDropzone v-if="importRincian" :max-mb="5" :uploading="importing" accept=".xlsx,.csv" hint="Impor rincian dari Excel (.xlsx) atau CSV · Maks. 5 MB" @select="pilihImpor" @invalid="(m) => (localError = m)" />
    </section>
    <section class="afd-section">
      <label>Dokumen penawaran <span v-if="ronde?.wajib_dokumen" class="afd-req">*</span></label>
      <div v-for="(d, i) in dokumen" :key="i" class="pp-req">
        <div class="pp-req-head">
          <Select v-model="d.jenis" :options="SPH_JENIS_OPTIONS" option-label="label" option-value="value" size="small" :aria-label="`Jenis dokumen ${i + 1}`" />
          <Button v-if="dokumen.length > 1" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus dokumen ${i + 1}`" @click="hapus(i)" />
        </div>
        <Select
          v-if="kelengkapan.length"
          v-model="d.tender_requirement_type_id"
          :options="kelengkapan"
          option-label="nama"
          option-value="tender_requirement_type_id"
          placeholder="Tidak disimpan ke profil"
          show-clear
          size="small"
          class="w-full"
          :aria-label="`Simpan ke kelengkapan ${i + 1}`"
        />
        <AppFileDropzone :url="d.url" :file-name="d.nama" :uploading="d.uploading" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="(f) => pilih(d, f)" @clear="d.url = ''; d.nama = ''" @invalid="(m) => (localError = m)" />
      </div>
      <Button label="Tambah dokumen" icon="pi pi-plus" size="small" severity="secondary" outlined @click="tambah" />
    </section>
  </AppFormDialog>
</template>
