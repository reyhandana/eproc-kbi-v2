<script setup>
/**
 * Dialog tambah/ubah item paket pengadaan.
 * Item dari PR: sesuaikan nama/spesifikasi/harga/qty per sumber.
 * Item tambahan pengadaan: tanpa sumber PR, isi qty langsung.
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
import { validateItemPr } from '../form-rules.ts';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Item yang diubah (baris tabel); null/kosong sumber = mode tambah. */
  item: { type: Object, default: null },
  /** Opsi master item untuk pilihan. */
  mdItemOptions: { type: Array, default: () => [] },
  /** Boleh membuka dialog tambah master item. */
  canTambahMaster: { type: Boolean, default: false },
  /** Mode dialog: ubah | tambah. */
  mode: { type: String, default: 'ubah' },
});
const emit = defineEmits(['update:visible', 'save', 'cari-master', 'master-baru']);

// Formatter rupiah untuk ringkasan
const { formatRupiah } = useUtils();

/** Draf isian dialog (jumlah per sumber disalin berurutan dengan item.sources). */
const draft = reactive({
  item_id: null,
  nama: '',
  spesifikasi: '',
  satuan: '',
  harga: null,
  qty: [],
  qty_manual: 1,
});
/** Galat validasi tampil di dalam dialog. */
const error = ref('');
/** Kata kunci terakhir di pencarian master (nama awal master baru). */
const kataKunci = ref('');
/** Master yang sedang dipilih, untuk menampilkan jalur kelompok. */
const masterTerpilih = computed(() => props.mdItemOptions.find((row) => String(row.item_id) === String(draft.item_id)) || null);
/** Item tambahan tanpa sumber PR/RUP. */
const isManual = computed(() => {
  const src = props.item?.sources ?? [];
  return props.mode === 'tambah' || !src.some((s) => s.request_lingkup_item_id || s.plan_item_id);
});
/** Judul dialog. */
const dialogTitle = computed(() => (props.mode === 'tambah' || isManual.value ? 'Tambah Item' : 'Ubah Item'));
/** Badge dialog. */
const dialogBadge = computed(() => (isManual.value ? 'Tambahan pengadaan' : 'Dari Purchase Request'));

/** Isi draf tiap dialog dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  const it = props.item;
  draft.item_id = it?.item_id ?? null;
  draft.nama = it?.nama ?? '';
  draft.spesifikasi = it?.spesifikasi ?? '';
  draft.satuan = it?.satuan ?? '';
  draft.harga = it?.harga_satuan ?? null;
  draft.qty = (it?.sources ?? []).map((s) => s.qty_alokasi ?? 0);
  draft.qty_manual = Number(it?.qty ?? 1) > 0 ? Number(it.qty) : 1;
  error.value = '';
  kataKunci.value = '';
});

/** Total jumlah dan subtotal. */
const totalQty = computed(() => {
  if (isManual.value) return Number(draft.qty_manual || 0);
  return draft.qty.reduce((a, q) => a + Number(q || 0), 0);
});
const subtotal = computed(() => Math.round(totalQty.value * Number(draft.harga || 0) * 100) / 100);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-box', label: 'Item', value: draft.nama },
  { icon: 'pi pi-hashtag', label: 'Jumlah', value: `${totalQty.value} ${draft.satuan}`.trim() },
  { icon: 'pi pi-wallet', label: 'Harga satuan', value: draft.harga != null ? formatRupiah(draft.harga) : '' },
  { icon: 'pi pi-calculator', label: 'Subtotal', value: formatRupiah(subtotal.value) },
]);

/** Isi isian dari master item (nama/spesifikasi/satuan/harga tetap bisa diubah setelahnya). */
function pilihMaster(master) {
  if (!master) return;
  draft.item_id = master.item_id;
  draft.nama = master.item_nama || '';
  draft.spesifikasi = master.item_spesifikasi || '';
  draft.satuan = master.item_satuan || '';
  draft.harga = master.item_harga_satuan != null && master.item_harga_satuan !== '' ? Number(master.item_harga_satuan) : 0;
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

/** Validasi lalu kirim item ke form pemanggil. */
function onSave() {
  const baris = isManual.value
    ? {
        ...(props.item ?? {}),
        item_id: draft.item_id,
        nama: draft.nama.trim(),
        spesifikasi: draft.spesifikasi.trim(),
        satuan: draft.satuan.trim(),
        harga_satuan: Number(draft.harga || 0),
        qty: Number(draft.qty_manual || 0),
        sources: [],
        manual: true,
      }
    : {
        ...(props.item ?? {}),
        item_id: draft.item_id,
        nama: draft.nama.trim(),
        spesifikasi: draft.spesifikasi.trim(),
        satuan: draft.satuan.trim(),
        harga_satuan: Number(draft.harga || 0),
        sources: (props.item?.sources ?? []).map((s, i) => ({ ...s, qty_alokasi: Number(draft.qty[i] || 0) })),
      };
  const galat = validateItemPr(baris);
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
    :title="dialogTitle"
    :badge="dialogBadge"
    subtitle="Sesuaikan item dan jumlah; perubahan masuk ke tabel setelah disimpan"
    save-label="Simpan"
    :error="error"
    :valid="true"
    :summary-rows="summary"
    width="min(56rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field" style="grid-column: 1 / -1">
          <label for="ipd-master">Pilih dari master item</label>
          <Select
            id="ipd-master"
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
              <div class="ipd-opt">
                <span class="ipd-opt-title">
                  <span v-if="option.item_nomor" class="ipd-opt-no">{{ option.item_nomor }}</span>
                  {{ option.item_nama || option.label }}
                </span>
                <small v-if="option.item_jalur">{{ option.item_jalur }}</small>
              </div>
            </template>
            <template v-if="canTambahMaster" #footer>
              <div class="pe-select-footer">
                <Button label="Tambah item baru" icon="pi pi-plus" text size="small" class="w-full" @click="emit('master-baru', kataKunci)" />
              </div>
            </template>
          </Select>
          <small v-if="masterTerpilih?.item_jalur">{{ masterTerpilih.item_jalur }}</small>
        </div>
        <div class="afd-field" style="grid-column: 1 / -1">
          <label for="ipd-nama">Nama item <span class="afd-req">*</span></label>
          <InputText id="ipd-nama" v-model="draft.nama" size="small" class="w-full" />
        </div>
        <div class="afd-field" style="grid-column: 1 / -1">
          <label for="ipd-spes">Spesifikasi</label>
          <Textarea id="ipd-spes" v-model="draft.spesifikasi" rows="2" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ipd-satuan">Satuan</label>
          <InputText id="ipd-satuan" v-model="draft.satuan" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ipd-harga">Harga satuan</label>
          <InputGroup>
            <InputGroupAddon>Rp</InputGroupAddon>
            <InputNumber v-model="draft.harga" input-id="ipd-harga" locale="id-ID" :min="0" :max-fraction-digits="2" size="small" class="w-full" />
          </InputGroup>
        </div>
        <div v-if="isManual" class="afd-field" style="grid-column: 1 / -1">
          <label for="ipd-qty-manual">Jumlah <span class="afd-req">*</span></label>
          <InputNumber
            id="ipd-qty-manual"
            v-model="draft.qty_manual"
            locale="id-ID"
            :min="0"
            :max-fraction-digits="4"
            size="small"
            class="w-full"
          />
        </div>
        <div v-for="(s, i) in isManual ? [] : (item?.sources ?? [])" :key="i" class="afd-field" style="grid-column: 1 / -1">
          <label :for="`ipd-qty-${i}`">Jumlah dari {{ s.label || 'sumber' }}<template v-if="s.sisa_qty != null"> <small>(diminta PR tersisa {{ s.sisa_qty }}; boleh lebih)</small></template> <span class="afd-req">*</span></label>
          <InputNumber v-model="draft.qty[i]" :input-id="`ipd-qty-${i}`" locale="id-ID" :min="0" :max-fraction-digits="4" size="small" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>

<style scoped>
.ipd-opt {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  line-height: 1.25;
}
.ipd-opt-title {
  display: flex;
  gap: 0.4rem;
  align-items: baseline;
}
.ipd-opt-no {
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  color: var(--p-primary-color, var(--fw-accent));
}
.ipd-opt small {
  color: var(--p-text-muted-color, var(--fw-text-muted, #6b7280));
}
</style>
