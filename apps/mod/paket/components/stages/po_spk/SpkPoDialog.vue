<script setup>
/**
 * Dialog PO/SPK (AppFormDialog): nominal, status, ruang lingkup, dan tabel termin pembayaran (hanya untuk grup berhak).
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import '../stage-dialog.css';
import { PO_OPTIONS } from './spkStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** PO/SPK saat ini (null = baru) dan termin tersimpan. */
  po: { type: Object, default: null },
  termin: { type: Array, default: () => [] },
  /** Nilai kontrak + lingkup paket untuk isian awal. */
  nilaiKontrak: { type: Number, default: null },
  lingkupPaket: { type: String, default: '' },
  /** Pengguna boleh mengubah termin. */
  bisaUbahTermin: { type: Boolean, default: false },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatRupiah } = useUtils();

/** Nilai form + baris termin. */
const nominal = ref(null);
const status = ref('draft');
const lingkup = ref('');
const rows = ref([]);

/** Isi ulang saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  nominal.value = props.po?.nominal != null ? Number(props.po.nominal) : props.nilaiKontrak;
  status.value = props.po?.status || 'draft';
  lingkup.value = props.po?.ruang_lingkup ?? props.lingkupPaket ?? '';
  rows.value = props.termin.map((t) => ({ nama: t.nama, persen: t.persen, nominal: t.nominal, tanggal: t.tanggal ? new Date(t.tanggal) : null, keterangan: t.keterangan ?? '' }));
});

/** Total persen/nominal termin (live) dan selisih dengan nominal PO/SPK. */
const totalPersen = computed(() => Math.round(rows.value.reduce((a, r) => a + (Number(r.persen) || 0), 0) * 100) / 100);
const totalNominal = computed(() => Math.round(rows.value.reduce((a, r) => a + (Number(r.nominal) || 0), 0) * 100) / 100);
const lebihPersen = computed(() => totalPersen.value > 100.01);
const lebihNominal = computed(() => nominal.value != null && totalNominal.value - nominal.value > 1);
/** Valid bila nama termin terisi dan total tidak melebihi batas. */
const valid = computed(() => rows.value.every((r) => String(r.nama ?? '').trim() !== '') && !lebihPersen.value && !lebihNominal.value);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-wallet', label: 'Nominal PO/SPK', value: nominal.value != null ? formatRupiah(nominal.value) : '' },
  { icon: 'pi pi-flag', label: 'Status', value: PO_OPTIONS.find((o) => o.value === status.value)?.label },
  { icon: 'pi pi-list', label: 'Jumlah termin', value: String(rows.value.length) },
  { icon: 'pi pi-percentage', label: 'Total persen termin', value: `${totalPersen.value}%` },
  { icon: 'pi pi-calculator', label: 'Total nominal termin', value: formatRupiah(totalNominal.value) },
]);

/** Tambah / hapus baris termin. */
function tambah() {
  rows.value.push({ nama: '', persen: null, nominal: null, tanggal: null, keterangan: '' });
}
function hapus(i) {
  rows.value.splice(i, 1);
}

/** Hitung nominal baris dari persen × nominal PO/SPK bila nominal baris kosong. */
function isiNominal(r) {
  if (r.persen != null && nominal.value != null && r.nominal == null) {
    r.nominal = Math.round((nominal.value * r.persen) / 100 * 100) / 100;
  }
}

/** Kirim data ke induk; termin hanya dikirim bila pengguna berhak. */
function save() {
  const ymd = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
  const payload = { po_spk_nominal: nominal.value, po_spk_status: status.value, po_spk_ruang_lingkup: lingkup.value };
  if (props.bisaUbahTermin) {
    payload.po_spk_termin = rows.value.map((r) => ({ nama: r.nama, persen: r.persen, nominal: r.nominal, tanggal: ymd(r.tanggal), keterangan: r.keterangan }));
  }
  emit('save', payload);
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-file"
    title="PO/SPK"
    :badge="po ? 'Ubah Data' : 'Data Baru'"
    subtitle="Nominal, lingkup pekerjaan, dan termin pembayaran"
    save-label="Simpan PO/SPK"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Menyimpan PO/SPK menaikkan status kontrak dari Draf menjadi Berjalan."
    width="min(76rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="save"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="sp-nominal">Nominal PO/SPK</label>
          <InputNumber v-model="nominal" input-id="sp-nominal" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sp-status">Status</label>
          <Select v-model="status" input-id="sp-status" :options="PO_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="sp-lingkup">Ruang lingkup pekerjaan</label>
          <Textarea id="sp-lingkup" v-model="lingkup" rows="4" size="small" class="w-full" />
        </div>
      </div>
    </section>

    <section class="afd-section sph-dlg">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-calendar"></i></span>
        <div><h3 class="afd-section-title">Termin Pembayaran</h3><p class="afd-section-hint">Jadwal pembayaran sesuai PO/SPK.</p></div>
      </div>
      <p v-if="!bisaUbahTermin" class="pd-empty">Hanya tim pengadaan yang dapat mengubah termin pembayaran.</p>
      <div v-else class="pd-panel-head">
        <span class="pd-empty">Total {{ totalPersen }}% · {{ formatRupiah(totalNominal) }}</span>
        <Button label="Tambah Termin" icon="pi pi-plus" size="small" @click="tambah" />
      </div>
      <p v-if="lebihPersen" class="pd-empty" style="color: #b91c1c">Total persen termin melebihi 100%.</p>
      <p v-if="lebihNominal" class="pd-empty" style="color: #b91c1c">Total nominal termin melebihi nominal PO/SPK.</p>
      <p v-if="!rows.length" class="pd-empty">Belum ada termin.</p>
      <div v-else class="pl-table-scroll">
        <table class="pd-table">
          <thead><tr><th>Termin</th><th>Persen</th><th>Nominal</th><th>Jatuh tempo</th><th>Keterangan</th><th></th></tr></thead>
          <tbody>
            <tr v-for="(r, i) in rows" :key="i">
              <td><InputText v-model="r.nama" size="small" class="w-full" :disabled="!bisaUbahTermin" :aria-label="`Nama termin ${i + 1}`" /></td>
              <td><InputNumber v-model="r.persen" :min="0" :max="100" :max-fraction-digits="2" size="small" input-style="width: 5rem" :disabled="!bisaUbahTermin" :aria-label="`Persen termin ${i + 1}`" @blur="isiNominal(r)" /></td>
              <td><InputNumber v-model="r.nominal" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" input-style="width: 9rem" :disabled="!bisaUbahTermin" :aria-label="`Nominal termin ${i + 1}`" /></td>
              <td><DatePicker v-model="r.tanggal" date-format="dd MM yy" show-clear size="small" input-class="w-full" :disabled="!bisaUbahTermin" :aria-label="`Jatuh tempo termin ${i + 1}`" /></td>
              <td><InputText v-model="r.keterangan" size="small" class="w-full" :disabled="!bisaUbahTermin" :aria-label="`Keterangan termin ${i + 1}`" /></td>
              <td><Button v-if="bisaUbahTermin" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus termin ${i + 1}`" @click="hapus(i)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </AppFormDialog>
</template>
