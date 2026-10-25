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
  /** Kelompok induk (hasil picklist item_tipe=kelompok). Kosong = pohon belum ada. */
  kelompokOptions: { type: Array, default: () => [] },
  /** Jenis pengadaan dari master jenis (modul lain). */
  jenisOptions: { type: Array, default: () => [] },
  /** Jenis awal bila form pemanggil sudah memilihnya. */
  jenisId: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter rupiah untuk ringkasan
const { formatRupiah } = useUtils();

/** Isian master item baru. */
const form = reactive({
  jenis_pengadaan_id: null,
  parent_item_id: null,
  item_kode: '',
  item_nama: '',
  item_spesifikasi: '',
  item_satuan: '',
  item_harga_satuan: null,
});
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
  form.jenis_pengadaan_id = props.jenisId || null;
  form.parent_item_id = null;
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

/** Ganti jenis → lepas kelompok dari jenis lain. */
watch(() => form.jenis_pengadaan_id, () => {
  if (!form.parent_item_id) return;
  if (!kelompokTerpilih.value) form.parent_item_id = null;
});

/** Kelompok dalam jenis yang sedang dipilih. */
const kelompokUntukJenis = computed(() => {
  const jenisId = String(form.jenis_pengadaan_id ?? '');
  if (!jenisId) return [];
  return props.kelompokOptions.filter((row) => String(row.jenis_pengadaan_id ?? '') === jenisId);
});
/** Nama jenis untuk ringkasan. */
const jenisNama = computed(() => {
  const hit = props.jenisOptions.find((row) => String(row.jenis_pengadaan_id) === String(form.jenis_pengadaan_id));
  return hit?.jenis_pengadaan_nama || '';
});
/** Kelompok yang dipilih, bila ada. */
const kelompokTerpilih = computed(() => kelompokUntukJenis.value.find((row) => String(row.item_id) === String(form.parent_item_id)) || null);
/** Wajib: jenis, kode, nama, satuan. */
const valid = computed(() => Boolean(form.jenis_pengadaan_id && form.item_kode.trim() && form.item_nama.trim() && form.item_satuan.trim()));
/** Ringkasan kanan. Baris kelompok hanya bila jenis itu punya kelompok. */
const summary = computed(() => [
  jenisNama.value ? { icon: 'pi pi-tag', label: 'Jenis pengadaan', value: jenisNama.value } : null,
  kelompokUntukJenis.value.length
    ? { icon: 'pi pi-sitemap', label: 'Kelompok', value: kelompokTerpilih.value?.label || 'Level atas' }
    : null,
  { icon: 'pi pi-box', label: 'Nama item', value: form.item_nama },
  { icon: 'pi pi-percentage', label: 'Satuan', value: form.item_satuan },
  { icon: 'pi pi-wallet', label: 'Harga satuan', value: form.item_harga_satuan != null ? formatRupiah(form.item_harga_satuan) : '' },
].filter(Boolean));

/** Kirim isian ke modul pemanggil. */
function onSave() {
  emit('save', {
    parent_item_id: form.parent_item_id || undefined,
    jenis_pengadaan_id: form.jenis_pengadaan_id || kelompokTerpilih.value?.jenis_pengadaan_id || undefined,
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
          <label for="ib-jenis">Jenis pengadaan <span class="afd-req">*</span></label>
          <Select
            id="ib-jenis"
            v-model="form.jenis_pengadaan_id"
            :options="jenisOptions"
            option-label="jenis_pengadaan_nama"
            option-value="jenis_pengadaan_id"
            placeholder="Pilih jenis pengadaan"
            filter
            size="small"
            class="w-full"
          />
          <small>Pilihan ini berasal dari master jenis pengadaan.</small>
        </div>
        <div v-if="kelompokUntukJenis.length" class="afd-field" style="grid-column: 1 / -1">
          <label for="ib-kelompok">Kelompok</label>
          <Select
            id="ib-kelompok"
            v-model="form.parent_item_id"
            :options="kelompokUntukJenis"
            option-label="label"
            option-value="item_id"
            filter
            show-clear
            placeholder="Level atas (tanpa kelompok)"
            size="small"
            class="w-full"
            :filter-fields="['label', 'item_nama', 'item_jalur', 'item_nomor']"
          >
            <template #option="{ option }">
              <div class="ib-opt">
                <span class="ib-opt-title">
                  <span v-if="option.item_nomor" class="ib-opt-no">{{ option.item_nomor }}</span>
                  {{ option.item_nama }}
                </span>
                <small v-if="option.item_jalur">{{ option.item_jalur }}</small>
              </div>
            </template>
          </Select>
          <small>Item mengikuti jenis pengadaan kelompok ini.</small>
        </div>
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

<style scoped>
.ib-jenis {
  margin: 0 0 0.75rem;
  font-size: 0.85rem;
  color: var(--p-text-muted-color, var(--fw-text-muted, #6b7280));
}
.ib-opt {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  line-height: 1.25;
}
.ib-opt-title {
  display: flex;
  gap: 0.4rem;
  align-items: baseline;
}
.ib-opt-no {
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  color: var(--p-primary-color, var(--fw-accent));
}
.ib-opt small {
  color: var(--p-text-muted-color, var(--fw-text-muted, #6b7280));
}
</style>
