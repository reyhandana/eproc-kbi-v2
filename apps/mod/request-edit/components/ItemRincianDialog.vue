<script setup>
/**
 * Dialog isi satu baris rincian kebutuhan (tambah / ubah) — tabel rincian di dialog ruang lingkup hanya tampilan.
 * Baris masuk tabel setelah Simpan; penyimpanan ke server tetap lewat form permintaan.
 */
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import { validateItemRincian } from '../form-rules.ts';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Mode: tambah | ubah. */
  mode: { type: String, default: 'tambah' },
  /** Baris awal (mode ubah); null = baris baru. */
  item: { type: Object, default: null },
  /** Opsi master item untuk pilihan. */
  mdItemOptions: { type: Array, default: () => [] },
  /** Boleh membuka dialog tambah master item. */
  canTambahMaster: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible', 'save', 'cari-master', 'master-baru']);

// Formatter rupiah untuk ringkasan
const { formatRupiah } = useUtils();

/** Draf isian dialog. */
const draft = reactive({ item_id: null, nama: '', spesifikasi: '', qty: null, satuan: '', harga: null });
/** Galat validasi tampil di dalam dialog. */
const error = ref('');
/** Kata kunci terakhir di pencarian master (nama awal master baru). */
const kataKunci = ref('');
/** Master yang sedang dipilih, untuk menampilkan jalur kelompok. */
const masterTerpilih = computed(() => props.mdItemOptions.find((row) => String(row.item_id) === String(draft.item_id)) || null);

/** Isi draf tiap dialog dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  const it = props.item;
  draft.item_id = it?.item_id ?? null;
  draft.nama = it?.request_lingkup_item_nama ?? '';
  draft.spesifikasi = it?.request_lingkup_item_spesifikasi ?? '';
  draft.qty = it?.request_lingkup_item_qty ?? null;
  draft.satuan = it?.request_lingkup_item_satuan ?? '';
  draft.harga = it?.request_lingkup_item_harga_satuan ?? null;
  error.value = '';
  kataKunci.value = '';
});

/** Subtotal baris (jumlah × harga satuan). */
const subtotal = computed(() => Math.round(Number(draft.qty || 0) * Number(draft.harga || 0) * 100) / 100);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-box', label: 'Barang/Jasa', value: draft.nama },
  { icon: 'pi pi-hashtag', label: 'Jumlah', value: draft.qty != null ? `${draft.qty} ${draft.satuan}`.trim() : '' },
  { icon: 'pi pi-wallet', label: 'Harga satuan', value: draft.harga != null ? formatRupiah(draft.harga) : '' },
  { icon: 'pi pi-calculator', label: 'Subtotal', value: formatRupiah(subtotal.value) },
]);

/** Form siap disimpan (nama + jumlah terisi). */
const formValid = computed(() => {
  if (!String(draft.nama ?? '').trim()) return false;
  const q = draft.qty;
  return q !== null && q !== undefined && q !== '' && Number.isFinite(Number(q)) && Number(q) > 0;
});

/** Isi isian dari master item (nama/spesifikasi/satuan/harga tetap bisa diubah setelahnya). */
function pilihMaster(master) {
  if (!master) return;
  draft.item_id = master.item_id;
  draft.nama = master.item_nama || '';
  draft.spesifikasi = master.item_spesifikasi || '';
  draft.satuan = master.item_satuan || '';
  draft.harga = master.item_harga_satuan != null && master.item_harga_satuan !== '' ? Number(master.item_harga_satuan) : null;
}

/** Pilihan di Select master: kosong = lepas tautan master (isian dibiarkan). */
function onPick(itemId) {
  if (!itemId) {
    draft.item_id = null;
    return;
  }
  pilihMaster(props.mdItemOptions.find((o) => String(o.item_id) === String(itemId)));
}

/** Cari master di server (dan simpan kata kunci untuk master baru). */
function onCari(keyword) {
  kataKunci.value = String(keyword ?? '').trim();
  emit('cari-master', kataKunci.value);
}

/** Validasi lalu kirim baris ke form pemanggil. */
function onSave() {
  const baris = {
    ...(props.item ?? {}),
    item_id: draft.item_id,
    request_lingkup_item_nama: draft.nama.trim(),
    request_lingkup_item_spesifikasi: draft.spesifikasi.trim(),
    request_lingkup_item_qty: draft.qty,
    request_lingkup_item_satuan: draft.satuan.trim(),
    request_lingkup_item_harga_satuan: draft.harga,
  };
  const galat = validateItemRincian(baris);
  if (galat) {
    error.value = galat;
    return;
  }
  emit('save', baris);
}

defineExpose({ pilihMaster });
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-box"
    :title="mode === 'ubah' ? 'Ubah Item' : 'Tambah Item'"
    badge="Barang/Jasa"
    subtitle="Pilih dari master atau isi nama sendiri; baris masuk ke daftar setelah disimpan"
    save-label="Simpan"
    :error="error"
    :valid="formValid"
    :save-disabled="!formValid"
    :summary-rows="summary"
    width="min(56rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="ird-master">Pilih dari master item</label>
          <Select
            id="ird-master"
            :model-value="draft.item_id"
            :options="mdItemOptions"
            option-label="label"
            option-value="item_id"
            filter
            show-clear
            placeholder="Pilih master (opsional)"
            size="small"
            class="w-full"
            :filter-fields="['label', 'item_nama', 'item_kode', 'item_jalur', 'item_nomor']"
            @show="() => onCari('')"
            @filter="(e) => onCari(e.value)"
            @update:model-value="onPick"
          >
            <template #option="{ option }">
              <div class="ird-opt">
                <span class="ird-opt-title">
                  <span v-if="option.item_nomor" class="ird-opt-no">{{ option.item_nomor }}</span>
                  {{ option.item_nama || option.label }}
                </span>
                <small v-if="option.item_jalur">{{ option.item_jalur }}</small>
              </div>
            </template>
            <template v-if="canTambahMaster" #footer>
              <div class="ue-select-footer">
                <Button label="Tambah item baru" icon="pi pi-plus" text size="small" class="w-full" @click="emit('master-baru', kataKunci)" />
              </div>
            </template>
          </Select>
          <small v-if="masterTerpilih?.item_jalur">{{ masterTerpilih.item_jalur }}</small>
        </div>
        <div class="afd-field afd-span-2">
          <label for="ird-nama">Nama barang/jasa <span class="afd-req">*</span></label>
          <InputText id="ird-nama" v-model="draft.nama" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="ird-spes">Spesifikasi</label>
          <Textarea id="ird-spes" v-model="draft.spesifikasi" rows="2" class="w-full" />
        </div>
        <div class="afd-field ird-col-qty">
          <label for="ird-qty">Jumlah <span class="afd-req">*</span></label>
          <InputNumber
            v-model="draft.qty"
            input-id="ird-qty"
            locale="id-ID"
            :min="0"
            :max-fraction-digits="4"
            size="small"
            fluid
          />
        </div>
        <div class="afd-field ird-col-satuan">
          <label for="ird-satuan">Satuan</label>
          <InputText id="ird-satuan" v-model="draft.satuan" size="small" class="w-full" placeholder="mis. unit, paket, bulan" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="ird-harga">Harga satuan</label>
          <InputGroup>
            <InputGroupAddon>Rp</InputGroupAddon>
            <InputNumber v-model="draft.harga" input-id="ird-harga" locale="id-ID" :min="0" :max-fraction-digits="2" size="small" class="w-full" />
          </InputGroup>
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>

<style scoped>
.ird-opt {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  line-height: 1.25;
}
.ird-opt-title {
  display: flex;
  gap: 0.4rem;
  align-items: baseline;
}
.ird-opt-no {
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  color: var(--p-primary-color, var(--fw-accent));
}
.ird-opt small {
  color: var(--p-text-muted-color, var(--fw-text-muted, #6b7280));
}
</style>
