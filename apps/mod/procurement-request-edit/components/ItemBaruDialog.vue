<script setup>
/**
 * Dialog "Tambah item baru" ke master item dari pilihan Barang/Jasa (AppFormDialog).
 * Hanya mengumpulkan isian; penyimpanan dilakukan modul pemanggil lewat aksi data_item_insert.
 */
import { computed, reactive, ref, watch } from 'vue';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Nama awal (kata kunci yang diketik di pencarian pilihan item). */
  namaAwal: { type: String, default: '' },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter rupiah untuk ringkasan
const { formatRupiah } = useUtils();

/** Isian master item baru. */
const form = reactive({ item_kode: '', item_nama: '', item_spesifikasi: '', item_satuan: '', item_harga_satuan: null });
/** Kode sudah diubah manual (berhenti mengikuti nama). */
const kodeManual = ref(false);

/** Saran kode dari nama: huruf kecil, tanpa aksen, selain huruf/angka menjadi garis bawah. */
function sarankanKode(nama) {
  return String(nama ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

/** Kosongkan isian tiap dialog dibuka; nama awal dari pencarian. */
watch(() => props.visible, (v) => {
  if (!v) return;
  form.item_nama = String(props.namaAwal ?? '').trim();
  form.item_kode = sarankanKode(form.item_nama);
  form.item_spesifikasi = '';
  form.item_satuan = '';
  form.item_harga_satuan = null;
  kodeManual.value = false;
});

/** Kode mengikuti nama selama belum diubah manual. */
watch(() => form.item_nama, (nama) => {
  if (!kodeManual.value) form.item_kode = sarankanKode(nama);
});

/** Wajib: kode, nama, satuan. */
const valid = computed(() => Boolean(form.item_kode.trim() && form.item_nama.trim() && form.item_satuan.trim()));
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-tag', label: 'Kode', value: form.item_kode },
  { icon: 'pi pi-box', label: 'Nama item', value: form.item_nama },
  { icon: 'pi pi-percentage', label: 'Satuan', value: form.item_satuan },
  { icon: 'pi pi-wallet', label: 'Harga satuan', value: form.item_harga_satuan != null ? formatRupiah(form.item_harga_satuan) : '' },
]);

/** Kirim isian ke modul pemanggil. */
function onSave() {
  emit('save', {
    item_kode: form.item_kode.trim(),
    item_nama: form.item_nama.trim(),
    item_spesifikasi: form.item_spesifikasi.trim() || undefined,
    item_satuan: form.item_satuan.trim(),
    item_harga_satuan: form.item_harga_satuan ?? 0,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-box"
    title="Tambah Item Baru"
    badge="Master Item"
    subtitle="Item ini disimpan ke daftar master item dan langsung dipilih pada baris ini"
    save-label="Simpan Item"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    width="min(46rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field" style="grid-column: 1 / -1">
          <label for="ib-nama">Nama item <span class="afd-req">*</span></label>
          <InputText id="ib-nama" v-model="form.item_nama" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="afd-field">
          <label for="ib-kode">Kode item <span class="afd-req">*</span></label>
          <InputText id="ib-kode" v-model="form.item_kode" size="small" class="w-full" maxlength="64" @input="kodeManual = true" />
          <small>Terisi otomatis dari nama; boleh diubah. Harus belum dipakai item lain.</small>
        </div>
        <div class="afd-field">
          <label for="ib-satuan">Satuan <span class="afd-req">*</span></label>
          <InputText id="ib-satuan" v-model="form.item_satuan" size="small" class="w-full" maxlength="64" placeholder="mis. unit, paket, bulan" />
        </div>
        <div class="afd-field">
          <label for="ib-harga">Harga satuan</label>
          <InputGroup>
            <InputGroupAddon>Rp</InputGroupAddon>
            <InputNumber v-model="form.item_harga_satuan" input-id="ib-harga" :min="0" locale="id-ID" :max-fraction-digits="2" size="small" class="w-full" />
          </InputGroup>
        </div>
        <div class="afd-field" style="grid-column: 1 / -1">
          <label for="ib-spes">Spesifikasi</label>
          <Textarea id="ib-spes" v-model="form.item_spesifikasi" rows="3" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
