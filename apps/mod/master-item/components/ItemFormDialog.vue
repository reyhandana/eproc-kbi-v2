<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import { compareNomor, descendantIds } from '../helpers.ts';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** create atau edit. */
  mode: { type: String, default: 'create' },
  /** Nilai awal form (satu baris atau draft kosong). */
  record: { type: Object, default: () => ({}) },
  /** Katalog utuh untuk pilihan induk. */
  rows: { type: Array, default: () => [] },
  /** Picklist jenis pengadaan. */
  jenisOptions: { type: Array, default: () => [] },
  /** Kolom pohon sudah ada di data. */
  hierarchy: { type: Boolean, default: false },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat dari server. */
  error: { type: String, default: '' },
});

const emit = defineEmits(['update:visible', 'save']);

// ============================================================
// CONSTANTS
// ============================================================
/** Pilihan jenis baris. */
const tipeOptions = [
  { label: 'Kelompok', value: 'kelompok' },
  { label: 'Item', value: 'item' },
];

// ============================================================
// LOCAL STATE
// ============================================================
/** Galat validasi di dialog, sebelum dikirim. */
const localError = ref('');
/** Draft isian. */
const form = reactive(initialForm(props.record));

// ============================================================
// COMPUTED
// ============================================================
/** Mode ubah. */
const isEdit = computed(() => props.mode === 'edit');
/** Baris kelompok tidak memakai satuan dan harga. */
const isKelompok = computed(() => props.hierarchy && form.item_tipe === 'kelompok');
/** Jenis dikunci karena mengikuti induk. */
const jenisLocked = computed(() => props.hierarchy && Boolean(form.parent_item_id));
/** Jenis sudah dipilih, baru kelompok dalam jenis itu boleh dipilih. */
const jenisTerpilih = computed(() => Boolean(form.jenis_pengadaan_id));
/** Judul dialog. */
const title = computed(() => {
  if (isEdit.value) return isKelompok.value ? 'Ubah kelompok' : 'Ubah item';
  return isKelompok.value ? 'Tambah kelompok' : 'Tambah item';
});
/** Label tombol simpan. */
const saveLabel = computed(() => (isEdit.value ? 'Simpan perubahan' : isKelompok.value ? 'Simpan kelompok' : 'Simpan item'));
/** Induk yang tidak boleh dipilih (diri sendiri dan keturunannya). */
const blockedIds = computed(() => {
  const self = form.item_id ? String(form.item_id) : '';
  if (!self) return new Set();
  const blocked = descendantIds(props.rows, self);
  blocked.add(self);
  return blocked;
});
/** Opsi induk ber-nomor, hanya dalam jenis pengadaan yang dipilih. */
const parentOptions = computed(() => {
  const jenisId = String(form.jenis_pengadaan_id ?? '');
  if (!jenisId) return [];
  return [...props.rows]
    .filter((row) => row?.item_id && !blockedIds.value.has(String(row.item_id)) && String(row.jenis_pengadaan_id ?? '') === jenisId)
    .map((row) => ({
      nomor: String(row.item_nomor ?? ''),
      label: `${row.item_nomor ? `${row.item_nomor} ` : ''}${row.item_nama || row.item_kode || 'Tanpa nama'}`,
      value: row.item_id,
    }))
    .sort((a, b) => compareNomor(a.nomor, b.nomor));
});
/** Nama jenis untuk ringkasan. */
const jenisNama = computed(() => {
  const hit = props.jenisOptions.find((row) => row?.jenis_pengadaan_id === form.jenis_pengadaan_id);
  return hit?.jenis_pengadaan_nama || 'Belum dipilih';
});
/** Label induk untuk ringkasan. */
const indukNama = computed(() => {
  if (!form.parent_item_id) return 'Level atas';
  return parentOptions.value.find((row) => row.value === form.parent_item_id)?.label || 'Induk';
});
/** Syarat kelengkapan. */
const checks = computed(() => {
  const list = [Boolean(form.jenis_pengadaan_id), String(form.item_kode).trim() !== '', String(form.item_nama).trim() !== ''];
  if (!isKelompok.value) list.push(String(form.item_satuan).trim() !== '');
  return list;
});
/** Persen isian wajib. */
const percent = computed(() => {
  const list = checks.value;
  if (!list.length) return 0;
  return Math.round((list.filter(Boolean).length / list.length) * 100);
});
/** Semua wajib sudah terisi. */
const requiredOk = computed(() => checks.value.every(Boolean));
/** Baris ringkasan dialog. */
const summaryRows = computed(() => {
  const rows = [
    { icon: 'pi pi-tag', label: 'Jenis baris', value: isKelompok.value ? 'Kelompok' : 'Item' },
    { icon: 'pi pi-sitemap', label: 'Induk', value: props.hierarchy ? indukNama.value : 'Level atas' },
    { icon: 'pi pi-briefcase', label: 'Jenis pengadaan', value: jenisNama.value },
    { icon: 'pi pi-box', label: 'Nama', value: String(form.item_nama).trim() || '—' },
  ];
  return rows;
});
/** Teks galat yang tampil. */
const shownError = computed(() => localError.value || props.error || '');

// ============================================================
// HELPERS
// ============================================================
/** Bentuk awal form dari baris atau draft kosong. */
function initialForm(record) {
  const rawAktif = record?.item_aktif;
  const aktif = rawAktif == null ? true : rawAktif === true || rawAktif === 1 || rawAktif === '1';
  return {
    item_id: record?.item_id ?? null,
    item_tipe: record?.item_tipe === 'kelompok' ? 'kelompok' : 'item',
    parent_item_id: record?.parent_item_id ?? null,
    jenis_pengadaan_id: record?.jenis_pengadaan_id ?? null,
    item_kode: record?.item_kode ?? '',
    item_nama: record?.item_nama ?? '',
    item_spesifikasi: record?.item_spesifikasi ?? '',
    item_satuan: record?.item_satuan ?? '',
    item_harga_satuan: Number(record?.item_harga_satuan ?? 0) || 0,
    item_aktif: aktif,
    item_urut: record?.item_urut == null || record?.item_urut === '' ? null : Number(record.item_urut),
  };
}

/** Induk berubah → jenis pengadaan ikut induk. */
watch(
  () => form.parent_item_id,
  (pid) => {
    if (!pid) return;
    const parent = props.rows.find((row) => String(row?.item_id) === String(pid));
    if (parent?.jenis_pengadaan_id) form.jenis_pengadaan_id = parent.jenis_pengadaan_id;
  },
);

/** Ganti jenis → lepas induk yang jenisnya berbeda. */
watch(
  () => form.jenis_pengadaan_id,
  (id) => {
    if (!form.parent_item_id) return;
    const parent = props.rows.find((row) => String(row?.item_id) === String(form.parent_item_id));
    if (!parent || String(parent.jenis_pengadaan_id ?? '') !== String(id ?? '')) {
      form.parent_item_id = null;
    }
  },
);

/** Validasi lalu kirim isian ke induk. */
function save() {
  localError.value = '';
  if (!requiredOk.value) {
    localError.value = 'Lengkapi isian yang wajib.';
    return;
  }
  const harga = isKelompok.value ? 0 : Number(form.item_harga_satuan ?? 0);
  if (!Number.isFinite(harga) || harga < 0) {
    localError.value = 'Harga satuan tidak valid.';
    return;
  }
  emit('save', {
    item_id: form.item_id,
    item_kode: String(form.item_kode).trim(),
    item_nama: String(form.item_nama).trim(),
    item_spesifikasi: String(form.item_spesifikasi ?? '').trim(),
    item_satuan: isKelompok.value ? '' : String(form.item_satuan).trim(),
    item_harga_satuan: harga,
    item_aktif: form.item_aktif ? 1 : 0,
    jenis_pengadaan_id: form.jenis_pengadaan_id,
    parent_item_id: props.hierarchy ? form.parent_item_id : null,
    item_tipe: props.hierarchy ? form.item_tipe : 'item',
    item_urut: props.hierarchy ? form.item_urut : null,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-box"
    :title="title"
    :badge="isEdit ? 'Ubah Data' : 'Data Baru'"
    subtitle="Kelompok dapat punya subkategori. Item di bawahnya mengikuti jenis pengadaan yang sama."
    :save-label="saveLabel"
    :saving="saving"
    :error="shownError"
    :percent="percent"
    :valid="requiredOk"
    :summary-rows="summaryRows"
    info="Item yang aktif bisa dipilih pada permintaan dan paket. Kelompok hanya pengelompokan."
    @update:visible="(v) => emit('update:visible', v)"
    @save="save"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-sitemap"></i></span>
        <div>
          <h3 class="afd-section-title">Kedudukan</h3>
          <p class="afd-section-hint">Pilih jenis pengadaan dulu. Kelompok hanya dari jenis itu.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="mi-jenis">Jenis pengadaan <span class="afd-req">*</span></label>
          <Select
            v-model="form.jenis_pengadaan_id"
            input-id="mi-jenis"
            :options="jenisOptions"
            option-label="jenis_pengadaan_nama"
            option-value="jenis_pengadaan_id"
            placeholder="Pilih jenis pengadaan"
            filter
            :disabled="jenisLocked"
            size="small"
            class="w-full"
          />
          <small v-if="jenisLocked" class="afd-hint">Mengikuti jenis pengadaan induk.</small>
          <small v-else class="afd-hint">Pilihan ini berasal dari master jenis pengadaan, bukan dari katalog item.</small>
        </div>
        <div v-if="hierarchy" class="afd-field">
          <label for="mi-tipe">Jenis baris <span class="afd-req">*</span></label>
          <SelectButton
            v-model="form.item_tipe"
            input-id="mi-tipe"
            :options="tipeOptions"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            size="small"
          />
        </div>
        <div v-if="hierarchy" class="afd-field">
          <label for="mi-induk">Induk</label>
          <Select
            v-model="form.parent_item_id"
            input-id="mi-induk"
            :options="parentOptions"
            option-label="label"
            option-value="value"
            :placeholder="jenisTerpilih ? 'Level atas dalam jenis ini' : 'Pilih jenis pengadaan dulu'"
            filter
            show-clear
            :disabled="!jenisTerpilih"
            size="small"
            class="w-full"
          />
        </div>
        <div v-if="hierarchy" class="afd-field">
          <label for="mi-urut">Urutan</label>
          <InputNumber
            v-model="form.item_urut"
            input-id="mi-urut"
            :min="0"
            :max="9999"
            :use-grouping="false"
            placeholder="Otomatis"
            size="small"
            class="w-full"
          />
          <small class="afd-hint">Urutan di level yang sama. Nomor 1, 1.1 dihitung dari sini.</small>
        </div>
      </div>
    </section>

    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-box"></i></span>
        <div>
          <h3 class="afd-section-title">Identitas</h3>
          <p class="afd-section-hint">Kode singkat dan unik, misalnya barang atau alat-berat.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="mi-kode">Kode <span class="afd-req">*</span></label>
          <InputText id="mi-kode" v-model="form.item_kode" size="small" class="w-full" maxlength="64" />
        </div>
        <div class="afd-field">
          <label for="mi-nama">Nama <span class="afd-req">*</span></label>
          <InputText id="mi-nama" v-model="form.item_nama" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="mi-spek">Spesifikasi</label>
          <Textarea id="mi-spek" v-model="form.item_spesifikasi" rows="3" auto-resize size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="mi-aktif">Status</label>
          <div class="mi-aktif">
            <ToggleSwitch v-model="form.item_aktif" input-id="mi-aktif" />
            <span>{{ form.item_aktif ? 'Aktif' : 'Nonaktif' }}</span>
          </div>
        </div>
      </div>
    </section>

    <section v-if="!isKelompok" class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-wallet"></i></span>
        <div>
          <h3 class="afd-section-title">Satuan dan harga</h3>
          <p class="afd-section-hint">Dipakai sebagai nilai awal saat item dipilih di permintaan atau paket.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="mi-satuan">Satuan <span class="afd-req">*</span></label>
          <InputText id="mi-satuan" v-model="form.item_satuan" size="small" class="w-full" maxlength="64" placeholder="unit, hari, ls" />
        </div>
        <div class="afd-field">
          <label for="mi-harga">Harga satuan</label>
          <InputGroup>
            <InputGroupAddon>Rp</InputGroupAddon>
            <InputNumber
              v-model="form.item_harga_satuan"
              input-id="mi-harga"
              :min="0"
              :min-fraction-digits="0"
              :max-fraction-digits="2"
              locale="id-ID"
              size="small"
              class="w-full"
            />
          </InputGroup>
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>

<style scoped>
.mi-aktif {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.1rem;
}
</style>
