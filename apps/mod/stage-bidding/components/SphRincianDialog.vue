<script setup>
/**
 * Dialog rincian harga penyedia (AppFormDialog): salin dari rincian HPS, ubah qty/harga satuan, lihat total & selisih.
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import { useUtils } from '@/composables/useUtils';
import './pemasukan-penawaran-dialog.css';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Rincian penyedia saat ini (sesudah). */
  sesudah: { type: Array, default: () => [] },
  /** Rincian HPS (sebelum) untuk disalin. */
  sebelum: { type: Array, default: () => [] },
  /** Harga penawaran untuk cek selisih. */
  harga: { type: Number, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatRupiah } = useUtils();

/** Baris yang diedit. */
const rows = ref([]);

/** Isi ulang saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  rows.value = props.sesudah.map((r) => ({ paket_item_id: r.paket_item_id ?? null, nama: r.nama, spesifikasi: r.spesifikasi ?? '', wilayah: r.wilayah ?? '', qty: Number(r.qty), satuan: r.satuan ?? '', harga_satuan: Number(r.harga_satuan) }));
});

/** Total live. */
const total = computed(() => rows.value.reduce((a, r) => a + (Number(r.qty) || 0) * (Number(r.harga_satuan) || 0), 0));
/** Selisih terhadap harga penawaran. */
const selisih = computed(() => (props.harga == null ? null : Math.round((total.value - props.harga) * 100) / 100));
/** Valid bila ada baris bernama. */
const valid = computed(() => rows.value.length > 0 && rows.value.every((r) => String(r.nama ?? '').trim() !== ''));
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-list', label: 'Jumlah item', value: String(rows.value.length) },
  { icon: 'pi pi-calculator', label: 'Total rincian', value: formatRupiah(total.value) },
  { icon: 'pi pi-tag', label: 'Harga penawaran', value: props.harga != null ? formatRupiah(props.harga) : '' },
  { icon: 'pi pi-arrows-h', label: 'Selisih', value: selisih.value != null ? formatRupiah(selisih.value) : '' },
]);

/** Salin rincian HPS sebagai titik awal. */
function salinDariHps() {
  rows.value = props.sebelum.map((r) => ({ paket_item_id: r.paket_item_id, nama: r.nama, spesifikasi: r.spesifikasi ?? '', wilayah: '', qty: Number(r.qty), satuan: r.satuan ?? '', harga_satuan: Number(r.harga_satuan) }));
}

/** Tambah baris kosong. */
function tambah() {
  rows.value.push({ paket_item_id: null, nama: '', spesifikasi: '', wilayah: '', qty: 1, satuan: '', harga_satuan: 0 });
}

/** Hapus baris ke-i. */
function hapus(i) {
  rows.value.splice(i, 1);
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-list"
    title="Rincian Harga Penyedia"
    badge="Panitia"
    subtitle="Salin rincian dari surat penawaran penyedia"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Total rincian sebaiknya sama dengan harga penawaran."
    width="min(78rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', rows)"
  >
    <section class="afd-section sph-dlg">
      <div class="pd-panel-head">
        <p class="pd-sub" style="margin: 0">Item penawaran</p>
        <div class="pd-panel-actions">
          <Button label="Salin dari HPS" icon="pi pi-copy" severity="secondary" outlined size="small" :disabled="!sebelum.length" @click="salinDariHps" />
          <Button label="Tambah Baris" icon="pi pi-plus" size="small" @click="tambah" />
        </div>
      </div>
      <p v-if="!rows.length" class="pd-empty">Belum ada baris. Salin dari HPS atau tambah baris baru.</p>
      <div v-else class="pl-table-scroll">
        <table class="pd-table">
          <thead><tr><th>Item</th><th>Wilayah</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Subtotal</th><th></th></tr></thead>
          <tbody>
            <tr v-for="(r, i) in rows" :key="i">
              <td><InputText v-model="r.nama" size="small" class="w-full" :aria-label="`Nama item ${i + 1}`" /></td>
              <td><InputText v-model="r.wilayah" size="small" class="w-full" :aria-label="`Wilayah item ${i + 1}`" /></td>
              <td><InputNumber v-model="r.qty" :min="0" :max-fraction-digits="4" size="small" input-style="width: 5rem" :aria-label="`Qty item ${i + 1}`" /></td>
              <td><InputText v-model="r.satuan" size="small" style="width: 5rem" :aria-label="`Satuan item ${i + 1}`" /></td>
              <td><InputNumber v-model="r.harga_satuan" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" input-style="width: 9rem" :aria-label="`Harga satuan item ${i + 1}`" /></td>
              <td>{{ formatRupiah((Number(r.qty) || 0) * (Number(r.harga_satuan) || 0)) }}</td>
              <td><Button icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus baris ${i + 1}`" @click="hapus(i)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </AppFormDialog>
</template>
