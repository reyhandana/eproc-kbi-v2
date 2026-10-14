<script setup>
/**
 * Dialog penilaian satu penyedia (AppFormDialog): nilai per kriteria (atau skor manual bila tahap belum punya kriteria).
 */
import { computed, reactive, ref, watch } from 'vue';
import InputNumber from 'primevue/inputnumber';
import Textarea from 'primevue/textarea';
import { HASIL, hitungSkor, sarankanHasil } from './kualStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Baris peserta (hasil get → peserta[]). */
  row: { type: Object, default: null },
  /** Kriteria penilaian tahap ini. */
  kriteria: { type: Array, default: () => [] },
  /** Ambang lulus pengaturan ini. */
  grade: { type: Number, default: 70 },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Nilai per id kriteria dan catatan per id kriteria. */
const nilai = reactive({});
const catatanKriteria = reactive({});
/** Skor manual (dipakai bila tahap belum punya kriteria) + catatan umum. */
const skorManual = ref(null);
const catatan = ref('');

/** Isi ulang dari penilaian sebelumnya tiap dialog dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    for (const k of props.kriteria) {
      const n = (props.row?.nilai ?? []).find((x) => String(x.kriteria_evaluasi_id) === String(k.kriteria_evaluasi_id));
      nilai[k.kriteria_evaluasi_id] = n ? Number(n.nilai) : null;
      catatanKriteria[k.kriteria_evaluasi_id] = n?.catatan ?? '';
    }
    skorManual.value = props.row?.skor != null ? Number(props.row.skor) : null;
    catatan.value = props.row?.catatan ?? '';
  },
);

/** Tahap punya kriteria penilaian. */
const adaKriteria = computed(() => props.kriteria.length > 0);
/** Skor akhir sementara: hanya bila semua kriteria sudah bernilai (selaras server). */
const skorSementara = computed(() => {
  if (!adaKriteria.value) return skorManual.value;
  const semua = props.kriteria.every((k) => nilai[k.kriteria_evaluasi_id] != null);
  return semua ? hitungSkor(props.kriteria.map((k) => ({ nilai: nilai[k.kriteria_evaluasi_id], bobot: k.kriteria_bobot }))) : null;
});
/** Saran keputusan dari skor sementara. */
const saran = computed(() => sarankanHasil(skorSementara.value, props.grade));
/** Valid: minimal satu kriteria bernilai, atau skor manual terisi. */
const valid = computed(() => (adaKriteria.value ? props.kriteria.some((k) => nilai[k.kriteria_evaluasi_id] != null) : skorManual.value != null));
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Penyedia', value: props.row?.vendor_nama },
  { icon: 'pi pi-chart-bar', label: 'Skor akhir', value: skorSementara.value != null ? String(skorSementara.value) : 'Lengkapi semua kriteria' },
  { icon: 'pi pi-percentage', label: 'Ambang lulus', value: String(props.grade) },
  { icon: 'pi pi-flag', label: 'Saran', value: HASIL[saran.value]?.label },
]);

/** Kirim payload ke induk (nilai hanya untuk kriteria yang diisi). */
function onSave() {
  emit('save', {
    vendor_id: props.row.vendor_id,
    nilai: props.kriteria.filter((k) => nilai[k.kriteria_evaluasi_id] != null).map((k) => ({ kriteria_evaluasi_id: k.kriteria_evaluasi_id, nilai: nilai[k.kriteria_evaluasi_id], catatan: catatanKriteria[k.kriteria_evaluasi_id] })),
    skor: skorManual.value,
    catatan: catatan.value,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-star"
    title="Penilaian Penyedia"
    badge="Panitia"
    :subtitle="row?.vendor_nama || ''"
    save-label="Simpan Penilaian"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Skor akhir dihitung otomatis dari nilai per kriteria (berbobot). Mengubah skor membatalkan keputusan sebelumnya."
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section v-if="row?.dokumen?.length" class="afd-section sph-dlg">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-paperclip"></i></span>
        <div><h3 class="afd-section-title">Dokumen dari penyedia</h3><p class="afd-section-hint">Rujukan penilaian.</p></div>
      </div>
      <ul class="pd-list">
        <li v-for="d in row.dokumen" :key="d.kualifikasi_dokumen_id"><a :href="d.url" target="_blank" rel="noopener">{{ d.nama }}</a><span v-if="d.jenis"> · {{ d.jenis }}</span></li>
      </ul>
    </section>

    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-list-check"></i></span>
        <div><h3 class="afd-section-title">{{ adaKriteria ? 'Nilai per kriteria' : 'Skor' }}</h3><p class="afd-section-hint">{{ adaKriteria ? 'Skala 0–100 per kriteria.' : 'Tahap ini belum punya kriteria; isi skor akhir langsung (0–100).' }}</p></div>
      </div>
      <template v-if="adaKriteria">
        <div v-for="k in kriteria" :key="k.kriteria_evaluasi_id" class="afd-grid" style="margin-bottom: 0.5rem">
          <div class="afd-field">
            <label :for="`kq-n-${k.kriteria_evaluasi_id}`">{{ k.kriteria_nama }}<small v-if="k.kriteria_bobot != null"> · bobot {{ Number(k.kriteria_bobot) }}</small></label>
            <InputNumber v-model="nilai[k.kriteria_evaluasi_id]" :input-id="`kq-n-${k.kriteria_evaluasi_id}`" :min="0" :max="100" :max-fraction-digits="2" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label :for="`kq-c-${k.kriteria_evaluasi_id}`">Catatan</label>
            <Textarea :id="`kq-c-${k.kriteria_evaluasi_id}`" v-model="catatanKriteria[k.kriteria_evaluasi_id]" rows="1" auto-resize size="small" class="w-full" />
          </div>
        </div>
      </template>
      <div v-else class="afd-field">
        <label for="kq-skor">Skor akhir (0–100) <span class="afd-req">*</span></label>
        <InputNumber v-model="skorManual" input-id="kq-skor" :min="0" :max="100" :max-fraction-digits="2" size="small" class="w-full" />
      </div>
      <div class="afd-field">
        <label for="kq-cat-umum">Catatan penilaian</label>
        <Textarea id="kq-cat-umum" v-model="catatan" rows="3" size="small" class="w-full" />
      </div>
    </section>
  </AppFormDialog>
</template>
