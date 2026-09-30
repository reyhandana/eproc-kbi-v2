<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import { evaluateForm, validateForSave } from '../form-rules.ts';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Baris paket yang diubah; null = tambah baru. */
  row: { type: Object, default: null },
  /** Tahun awal untuk paket baru. */
  defaultTahun: { type: Number, default: () => new Date().getFullYear() },
  /** Pilihan jenis pengadaan [{ label, value }]. */
  jenisOptions: { type: Array, default: () => [] },
  /** Pilihan metode pengadaan [{ label, value }]. */
  metodeOptions: { type: Array, default: () => [] },
  /** Pilihan unit pengusul (Direktorat / Kantor Cabang) [{ label, value }]. */
  unitOptions: { type: Array, default: () => [] },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Pesan galat dari server untuk ditampilkan di dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// ============================================================
// COMPOSABLES
// ============================================================
// Formatter rupiah untuk panel ringkasan
const { formatRupiah } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Isian form paket RUP (11 field wajib pada desain). */
const form = reactive({
  plan_tahun: new Date().getFullYear(),
  plan_item_unit: '',
  plan_item_nama: '',
  plan_item_pic: '',
  jenis_pengadaan_id: null,
  metode_id: null,
  plan_item_sumber_anggaran: '',
  plan_item_pagu: null,
  plan_item_tgl_mulai_pengadaan: null,
  plan_item_tgl_target_kontrak: null,
  plan_item_uraian: '',
});
/** Saldo paket (hanya baca) — pembanding untuk kunci pagu. */
const saldo = ref(null);
/** Pesan validasi lokal. */
const localError = ref('');
/** Bagian kelengkapan yang dibuka (daftar field kosong). */
const openSection = ref({});

/** Ikon PrimeIcons per bagian form. */
const SECTION_ICON = {
  informasi: 'pi pi-file',
  klasifikasi: 'pi pi-clone',
  anggaran: 'pi pi-wallet',
  jadwal: 'pi pi-calendar',
  uraian: 'pi pi-file-edit',
};

// ============================================================
// COMPUTED
// ============================================================
/** Mode edit bila ada baris. */
const isEdit = computed(() => Boolean(props.row?.plan_item_id));
/** Judul dialog. */
const dialogTitle = computed(() => (isEdit.value ? 'Ubah Paket RUP' : 'Tambah Paket RUP'));

/** Opsi tahun: tahun ini −1 … +2, ditambah tahun baris yang diubah. */
const tahunOptions = computed(() => {
  const base = new Date().getFullYear();
  const set = new Set([base - 1, base, base + 1, base + 2]);
  if (form.plan_tahun) set.add(Number(form.plan_tahun));
  return [...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t }));
});

/** Opsi unit; nilai lama di luar daftar (data terdahulu) tetap muncul agar tidak hilang. */
const unitSelectOptions = computed(() => {
  const cur = String(form.plan_item_unit || '').trim();
  if (cur && !props.unitOptions.some((o) => o.value === cur)) {
    return [...props.unitOptions, { label: cur, value: cur }];
  }
  return props.unitOptions;
});

/** Pagu terkunci bila saldo sudah terpakai request. */
const paguLocked = computed(
  () => isEdit.value && form.plan_item_pagu != null && saldo.value != null && Number(form.plan_item_pagu) !== Number(saldo.value),
);

/** Kelengkapan isian (per bagian + persen). */
const completeness = computed(() => evaluateForm({ ...form }));

/** Label pilihan terpilih dari daftar opsi. */
function labelOf(options, value) {
  return options.find((o) => o.value === value)?.label ?? '';
}

/** Baris panel Ringkasan Paket (ikon, label, nilai live). */
const summaryRows = computed(() => [
  { icon: 'pi pi-calendar', label: 'Tahun Anggaran', value: form.plan_tahun ? String(form.plan_tahun) : '' },
  { icon: 'pi pi-sitemap', label: 'Unit Pengusul', value: form.plan_item_unit },
  { icon: 'pi pi-file', label: 'Nama Paket', value: form.plan_item_nama },
  { icon: 'pi pi-clone', label: 'Jenis Pengadaan', value: labelOf(props.jenisOptions, form.jenis_pengadaan_id) },
  { icon: 'pi pi-cog', label: 'Metode Pengadaan', value: labelOf(props.metodeOptions, form.metode_id) },
  { icon: 'pi pi-credit-card', label: 'Sumber Anggaran', value: form.plan_item_sumber_anggaran },
  {
    icon: 'pi pi-money-bill',
    label: 'Pagu',
    value: form.plan_item_pagu != null && form.plan_item_pagu !== '' ? formatRupiah(Number(form.plan_item_pagu)) : '',
  },
]);

// ============================================================
// HELPERS
// ============================================================
/** DatePicker → YYYY-MM-DD. */
function toIsoDate(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(val).trim();
  return text ? text.slice(0, 10) : null;
}

/** YYYY-MM-DD → Date lokal. */
function fromIsoDate(val) {
  if (!val) return null;
  const d = new Date(`${String(val).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ============================================================
// HANDLERS
// ============================================================
/** Isi form dari baris yang diubah, atau kosongkan untuk paket baru. */
function resetForm() {
  const r = props.row;
  localError.value = '';
  openSection.value = {};
  form.plan_tahun = r?.plan_tahun ?? props.defaultTahun;
  form.plan_item_unit = r?.plan_item_unit ?? '';
  form.plan_item_nama = r?.plan_item_nama ?? '';
  form.plan_item_pic = r?.plan_item_pic ?? '';
  form.jenis_pengadaan_id = r?.jenis_pengadaan_id ?? null;
  form.metode_id = r?.metode_id ?? null;
  form.plan_item_sumber_anggaran = r?.plan_item_sumber_anggaran ?? '';
  form.plan_item_pagu = r?.plan_item_pagu != null ? Number(r.plan_item_pagu) : null;
  form.plan_item_tgl_mulai_pengadaan = fromIsoDate(r?.plan_item_tgl_mulai_pengadaan);
  form.plan_item_tgl_target_kontrak = fromIsoDate(r?.plan_item_tgl_target_kontrak);
  form.plan_item_uraian = r?.plan_item_uraian ?? '';
  saldo.value = r?.plan_item_saldo != null ? Number(r.plan_item_saldo) : null;
}

/** Buka/tutup daftar field kosong pada satu bagian kelengkapan. */
function toggleSection(key) {
  openSection.value = { ...openSection.value, [key]: !openSection.value[key] };
}

/** Validasi sesuai mode lalu kirim payload ke induk; server tetap memvalidasi ulang. */
function submit(mode) {
  localError.value = '';
  const err = validateForSave({ ...form }, mode);
  if (err) {
    localError.value = err;
    return;
  }
  emit(
    'save',
    {
      plan_item_id: props.row?.plan_item_id ?? null,
      plan_tahun: form.plan_tahun,
      plan_item_unit: String(form.plan_item_unit ?? '').trim(),
      plan_item_nama: String(form.plan_item_nama ?? '').trim(),
      plan_item_pic: String(form.plan_item_pic ?? '').trim(),
      jenis_pengadaan_id: form.jenis_pengadaan_id,
      metode_id: form.metode_id,
      plan_item_sumber_anggaran: String(form.plan_item_sumber_anggaran ?? '').trim(),
      plan_item_pagu: form.plan_item_pagu,
      plan_item_tgl_mulai_pengadaan: toIsoDate(form.plan_item_tgl_mulai_pengadaan),
      plan_item_tgl_target_kontrak: toIsoDate(form.plan_item_tgl_target_kontrak),
      plan_item_uraian: String(form.plan_item_uraian ?? '').trim(),
    },
    mode,
  );
}

// ============================================================
// WATCHERS
// ============================================================
watch(
  () => props.visible,
  (v) => {
    if (v) resetForm();
  },
);
</script>

<template>
  <AppModalDialog
    :key="String(row?.plan_item_id ?? 'baru')"
    :visible="visible"
    variant="primary"
    icon="pi pi-clipboard"
    :title="dialogTitle"
    subtitle="Lengkapi informasi paket untuk rencana pengadaan tahun berjalan."
    width="min(66rem, 96vw)"
    dialog-class="pl-dialog"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <Message v-if="localError || error" severity="error" class="mb-3" :closable="false">
      {{ localError || error }}
    </Message>

    <div class="pld-grid">
      <!-- ── Kolom kiri: bagian form ── -->
      <div class="pld-main">
        <section class="pld-card">
          <h3 class="pld-card-title"><i :class="SECTION_ICON.informasi" aria-hidden="true"></i>Informasi Paket</h3>
          <div class="pld-fields pld-fields--2">
            <div class="pld-field">
              <label for="pl-tahun">Tahun Anggaran <span class="pld-req">*</span></label>
              <Select id="pl-tahun" v-model="form.plan_tahun" :options="tahunOptions" option-label="label" option-value="value" class="w-full" />
            </div>
            <div class="pld-field">
              <label for="pl-unit">Unit Pengusul <span class="pld-req">*</span></label>
              <Select
                id="pl-unit"
                v-model="form.plan_item_unit"
                :options="unitSelectOptions"
                option-label="label"
                option-value="value"
                filter
                show-clear
                placeholder="Pilih unit pengusul"
                class="w-full"
              />
            </div>
            <div class="pld-field">
              <label for="pl-nama">Nama Paket <span class="pld-req">*</span></label>
              <InputText id="pl-nama" v-model="form.plan_item_nama" maxlength="255" class="w-full" />
            </div>
            <div class="pld-field">
              <label for="pl-pic">Penanggung Jawab <span class="pld-req">*</span></label>
              <InputText id="pl-pic" v-model="form.plan_item_pic" maxlength="255" class="w-full" />
            </div>
          </div>
        </section>

        <section class="pld-card">
          <h3 class="pld-card-title"><i :class="SECTION_ICON.klasifikasi" aria-hidden="true"></i>Klasifikasi Pengadaan</h3>
          <div class="pld-fields pld-fields--3">
            <div class="pld-field">
              <label for="pl-jenis">Jenis Pengadaan <span class="pld-req">*</span></label>
              <Select
                id="pl-jenis"
                v-model="form.jenis_pengadaan_id"
                :options="jenisOptions"
                option-label="label"
                option-value="value"
                filter
                show-clear
                placeholder="Pilih jenis"
                class="w-full"
              />
            </div>
            <div class="pld-field">
              <label for="pl-metode">Metode Pengadaan <span class="pld-req">*</span></label>
              <Select
                id="pl-metode"
                v-model="form.metode_id"
                :options="metodeOptions"
                option-label="label"
                option-value="value"
                filter
                show-clear
                placeholder="Pilih metode"
                class="w-full"
              />
            </div>
            <div class="pld-field">
              <label for="pl-sumber">Sumber Anggaran <span class="pld-req">*</span></label>
              <InputText id="pl-sumber" v-model="form.plan_item_sumber_anggaran" maxlength="255" placeholder="Mis. RKAP 2026" class="w-full" />
            </div>
          </div>
        </section>

        <section class="pld-card">
          <h3 class="pld-card-title"><i :class="SECTION_ICON.anggaran" aria-hidden="true"></i>Anggaran</h3>
          <div class="pld-field">
            <label for="pl-pagu">Pagu (Rp) <span class="pld-req">*</span></label>
            <InputGroup>
              <InputGroupAddon>Rp</InputGroupAddon>
              <InputNumber
                id="pl-pagu"
                v-model="form.plan_item_pagu"
                locale="id-ID"
                :min="0"
                :max-fraction-digits="0"
                :disabled="paguLocked"
                fluid
              />
            </InputGroup>
            <small v-if="paguLocked" class="pld-hint">Pagu tidak dapat diubah karena sebagian sudah dipakai oleh permintaan pengadaan.</small>
          </div>
        </section>

        <section class="pld-card">
          <h3 class="pld-card-title"><i :class="SECTION_ICON.jadwal" aria-hidden="true"></i>Jadwal Pengadaan</h3>
          <div class="pld-fields pld-fields--2">
            <div class="pld-field">
              <label for="pl-mulai">Target Mulai Pengadaan <span class="pld-req">*</span></label>
              <DatePicker id="pl-mulai" v-model="form.plan_item_tgl_mulai_pengadaan" date-format="dd MM yy" show-icon icon-display="input" fluid />
            </div>
            <div class="pld-field">
              <label for="pl-kontrak">Target Kontrak <span class="pld-req">*</span></label>
              <DatePicker id="pl-kontrak" v-model="form.plan_item_tgl_target_kontrak" date-format="dd MM yy" show-icon icon-display="input" fluid />
            </div>
          </div>
        </section>

        <section class="pld-card">
          <h3 class="pld-card-title"><i :class="SECTION_ICON.uraian" aria-hidden="true"></i>Uraian Kebutuhan</h3>
          <div class="pld-field">
            <label for="pl-uraian">Uraian Singkat <span class="pld-req">*</span></label>
            <div class="pld-textarea">
              <Textarea id="pl-uraian" v-model="form.plan_item_uraian" rows="3" maxlength="1000" auto-resize class="w-full" />
              <span class="pld-counter">{{ String(form.plan_item_uraian ?? '').length }}/1000</span>
            </div>
          </div>
        </section>
      </div>

      <!-- ── Kolom kanan: ringkasan + kelengkapan ── -->
      <aside class="pld-side">
        <section class="pld-card pld-summary">
          <div class="pld-summary-head">
            <span class="pld-tile"><i class="pi pi-clipboard" aria-hidden="true"></i></span>
            <div>
              <h3 class="pld-summary-title">Ringkasan Paket</h3>
              <p class="pld-summary-sub">Pastikan informasi sudah sesuai sebelum disimpan.</p>
            </div>
          </div>
          <dl class="pld-summary-list">
            <div v-for="r in summaryRows" :key="r.label" class="pld-summary-row">
              <dt><i :class="r.icon" aria-hidden="true"></i>{{ r.label }}</dt>
              <dd>{{ r.value || '—' }}</dd>
            </div>
          </dl>
        </section>

        <section class="pld-card pld-progress">
          <div class="pld-progress-head">
            <h3>Kelengkapan Informasi</h3>
            <strong>{{ completeness.percent }}%</strong>
          </div>
          <div class="pld-bar" role="progressbar" :aria-valuenow="completeness.percent" aria-valuemin="0" aria-valuemax="100">
            <span :style="{ width: `${completeness.percent}%` }"></span>
          </div>
          <ul class="pld-checks">
            <li v-for="s in completeness.sections" :key="s.key">
              <button type="button" class="pld-check-row" :aria-expanded="Boolean(openSection[s.key])" @click="toggleSection(s.key)">
                <span class="pld-check-dot" :class="{ 'pld-check-dot--ok': s.complete }">
                  <i :class="s.complete ? 'pi pi-check' : 'pi pi-minus'" aria-hidden="true"></i>
                </span>
                <span class="pld-check-name">{{ s.title }}</span>
                <span class="pld-check-count">{{ s.filled }}/{{ s.total }}</span>
                <i :class="openSection[s.key] ? 'pi pi-angle-up' : 'pi pi-angle-down'" aria-hidden="true"></i>
              </button>
              <p v-if="openSection[s.key]" class="pld-check-detail">
                {{ s.missing.length ? `Belum diisi: ${s.missing.join(', ')}` : 'Semua isian sudah lengkap.' }}
              </p>
            </li>
          </ul>
          <div class="pld-doc-warn">
            <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
            <div>
              <strong>Dokumen pendukung belum dilampirkan.</strong>
              <span>Lengkapi dokumen pendukung setelah menyimpan paket.</span>
            </div>
            <i class="pi pi-angle-right" aria-hidden="true"></i>
          </div>
        </section>
      </aside>
    </div>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined @click="emit('update:visible', false)" />
      <Button label="Simpan Draft" icon="pi pi-file" outlined :loading="saving" @click="submit('draft')" />
      <Button label="Simpan & Lanjutkan" icon="pi pi-arrow-right" :loading="saving" @click="submit('lanjut')" />
    </template>
  </AppModalDialog>
</template>
