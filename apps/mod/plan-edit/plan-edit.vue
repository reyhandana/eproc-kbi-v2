<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import RefStatusTag from './components/RefStatusTag.vue';
import { evaluateForm, validateForSave } from './form-rules.ts';
import './plan-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule (tambah tanpa plan_item_id, ubah dengan plan_item_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'plan-edit';

// Dispatcher API + toast + formatter + store tab
const { module } = useApi();
const {
  jabatanOptions,
  withWorkContext,
  loadJabatanOptions,
  workContextError,
  activeUserJabatanId,
  setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);
function api(option, action, data = {}) {
  return module(MODULE_ID, option, action, withWorkContext(data));
}
const toast = useToast();
const { formatUserFacingError, formatRupiah } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Isian form paket RUP. */
const form = reactive({
  plan_tahun: new Date().getFullYear(),
  organisasi_id: null,
  organisasi_kode: '',
  organisasi_nama: '',
  instansi_id: '',
  plan_item_unit: '',
  plan_item_nama: '',
  plan_item_pic: '',
  jenis_pengadaan_id: null,
  metode_id: null,
  plan_item_sumber_anggaran: '',
  plan_item_pagu: null,
  plan_item_tgl_mulai_pengadaan: null,
  plan_item_tgl_selesai_pengadaan: null,
  plan_item_tgl_target_kontrak: null,
  plan_item_uraian: '',
});
/** Baris paket tersimpan (null = paket baru). */
const row = ref(null);
/** Saldo paket (hanya baca) — pembanding untuk kunci pagu. */
const saldo = ref(null);
/** Pilihan jenis, metode, dan unit pengusul. */
const jenisOptions = ref([]);
const metodeOptions = ref([]);
/** Sedang memuat data awal. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Galat validasi/simpan yang tampil di atas form. */
const formError = ref('');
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
/** Mode ubah bila paket sudah tersimpan. */
const isEdit = computed(() => Boolean(row.value?.plan_item_id));
/** Judul form. */
const formTitle = computed(() => (isEdit.value ? 'Ubah Paket RUP' : 'Tambah Paket RUP'));
/** Status untuk badge header (draft bila baru). */
const headerStatus = computed(() => row.value?.plan_item_status || 'draft');
/** Hanya draft/revisi yang boleh diubah (selaras server). */
const editable = computed(() => !isEdit.value || String(row.value?.plan_item_status) === 'draft');

/** Opsi tahun: tahun ini −1 … +2, ditambah tahun paket yang diubah. */
const tahunOptions = computed(() => {
  const base = new Date().getFullYear();
  const set = new Set([base - 1, base, base + 1, base + 2]);
  if (form.plan_tahun) set.add(Number(form.plan_tahun));
  return [...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t }));
});

/** Opsi Select Unit Pengusul (jalur hierarki organisasi → akar). */
const unitPengusulOptions = computed(() =>
  jabatanOptions.value.map((j) => ({
    ...j,
    label: String(j.label || j.organisasi_nama || 'Unit'),
  })),
);

/** v-model Unit Pengusul = organisasi_id. */
const unitPengusulModel = computed({
  get: () => form.organisasi_id || null,
  set: (id) => {
    applyUnitPengusul(id);
  },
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

/** Label Unit Pengusul = nama organisasi. */
function unitPengusulLabel() {
  const id = String(form.organisasi_id || '').trim();
  const opt = unitPengusulOptions.value.find((j) => String(j.organisasi_id) === id);
  if (opt?.label) return opt.label;
  return String(form.organisasi_nama || form.plan_item_unit || '').trim();
}

/** Pastikan opsi Select memuat unit yang sudah tersimpan. */
function ensureUnitOption(row) {
  const organisasiId = String(row?.organisasi_id ?? '').trim();
  if (!organisasiId) return;
  if (jabatanOptions.value.some((o) => String(o.organisasi_id) === organisasiId)) return;
  jabatanOptions.value = [
    {
      actor_user_jabatan_id: String(row.user_jabatan_id || activeUserJabatanId.value || ''),
      user_jabatan_id: String(row.user_jabatan_id || activeUserJabatanId.value || ''),
      organisasi_id: organisasiId,
      organisasi_nama: String(row.organisasi_nama || row.plan_item_unit || 'Unit'),
      organisasi_kode: String(row.organisasi_kode || ''),
      instansi_id: String(row.instansi_id || row.plan_instansi_id || ''),
      label: String(row.organisasi_nama || row.plan_item_unit || 'Unit'),
    },
    ...jabatanOptions.value,
  ];
}

/** Terapkan Unit Pengusul ke instansi_id / organisasi_*. */
function applyUnitPengusul(organisasiId) {
  const id = String(organisasiId ?? '').trim();
  if (!id) {
    form.organisasi_id = null;
    form.organisasi_kode = '';
    form.organisasi_nama = '';
    form.plan_item_unit = '';
    return;
  }
  const opt = jabatanOptions.value.find((j) => String(j.organisasi_id) === id);
  form.organisasi_id = id;
  form.organisasi_kode = opt ? String(opt.organisasi_kode || '') : String(form.organisasi_kode || '');
  form.organisasi_nama = opt ? String(opt.organisasi_nama || '') : String(form.organisasi_nama || '');
  form.instansi_id = opt ? String(opt.instansi_id || '') : String(form.instansi_id || '');
  form.plan_item_unit = form.organisasi_nama;
  const actorUj = String(opt?.actor_user_jabatan_id || opt?.user_jabatan_id || activeUserJabatanId.value || '');
  if (actorUj) setActiveUserJabatanId(actorUj);
}

/** Default Unit Pengusul: tersimpan → unit actor → opsi pertama. */
function applyDefaultUnitPengusul() {
  const saved = String(form.organisasi_id || '').trim();
  if (saved) {
    ensureUnitOption({
      organisasi_id: form.organisasi_id,
      organisasi_nama: form.organisasi_nama || form.plan_item_unit,
      organisasi_kode: form.organisasi_kode,
      instansi_id: form.instansi_id,
    });
    applyUnitPengusul(saved);
    return;
  }
  const first = jabatanOptions.value[0];
  if (first?.organisasi_id) applyUnitPengusul(first.organisasi_id);
}

/** Baris panel Ringkasan Paket (ikon, label, nilai live). */
const summaryRows = computed(() => [
  { icon: 'pi pi-calendar', label: 'Tahun Anggaran', value: form.plan_tahun ? String(form.plan_tahun) : '' },
  { icon: 'pi pi-sitemap', label: 'Unit Pengusul', value: unitPengusulLabel() },
  { icon: 'pi pi-file', label: 'Nama Paket', value: form.plan_item_nama },
  { icon: 'pi pi-clone', label: 'Jenis Pengadaan', value: labelOf(jenisOptions.value, form.jenis_pengadaan_id) },
  { icon: 'pi pi-cog', label: 'Saran Metode Pengadaan', value: labelOf(metodeOptions.value, form.metode_id) },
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

/** Tutup tab form ini. */
function closeForm() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Beritahu modul daftar RUP agar memuat ulang (dan membuka detail bila diminta). */
function notifySaved(itemId, openDetail) {
  window.dispatchEvent(new CustomEvent('fw:plan-saved', { detail: { plan_item_id: itemId, open_detail: openDetail } }));
}

// ============================================================
// HANDLERS
// ============================================================
/** Isi form dari paket tersimpan. */
function applyRow(r) {
  row.value = r;
  form.plan_tahun = r?.plan_tahun ?? form.plan_tahun;
  form.organisasi_id = r?.organisasi_id ?? null;
  form.organisasi_kode = r?.organisasi_kode ?? '';
  form.organisasi_nama = r?.organisasi_nama ?? r?.plan_item_unit ?? '';
  form.instansi_id = r?.plan_instansi_id ?? r?.instansi_id ?? '';
  form.plan_item_unit = r?.organisasi_nama ?? r?.plan_item_unit ?? '';
  form.plan_item_nama = r?.plan_item_nama ?? '';
  form.plan_item_pic = r?.plan_item_pic ?? '';
  form.jenis_pengadaan_id = r?.jenis_pengadaan_id ?? null;
  form.metode_id = r?.metode_id ?? null;
  form.plan_item_sumber_anggaran = r?.plan_item_sumber_anggaran ?? '';
  form.plan_item_pagu = r?.plan_item_pagu != null ? Number(r.plan_item_pagu) : null;
  form.plan_item_tgl_mulai_pengadaan = fromIsoDate(r?.plan_item_tgl_mulai_pengadaan);
  form.plan_item_tgl_selesai_pengadaan = fromIsoDate(r?.plan_item_tgl_selesai_pengadaan);
  form.plan_item_tgl_target_kontrak = fromIsoDate(r?.plan_item_tgl_target_kontrak);
  form.plan_item_uraian = r?.plan_item_uraian ?? '';
  saldo.value = r?.plan_item_saldo != null ? Number(r.plan_item_saldo) : null;
}

/** Muat pilihan jenis dan metode. Unit pengusul dari hierarki jabatan. */
async function loadPicklists() {
  const [jenisRes, metodeRes] = await Promise.all([
    api('plan', 'jenis_picklist', {}),
    api('plan', 'metode_picklist', {}),
  ]);
  jenisOptions.value = unwrapList(jenisRes.result).map((r) => ({ label: r.jenis_pengadaan_nama, value: r.jenis_pengadaan_id }));
  metodeOptions.value = unwrapList(metodeRes.result).map((r) => ({ label: r.metode_nama || r.metode_kode, value: r.metode_id }));
}

/** Boot: picklist + muat paket bila mode ubah. */
async function boot() {
  loading.value = true;
  pageError.value = '';
  try {
    await loadJabatanOptions({ flag: 'hierarchy' });
    if (workContextError.value) {
      pageError.value = workContextError.value;
      return;
    }
    await loadPicklists();
    const id = String(props.payload?.plan_item_id ?? '').trim();
    if (id) {
      const res = await api('plan', 'get', { plan_item_id: id });
      applyRow(res?.result ?? res);
    }
    applyDefaultUnitPengusul();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Buka/tutup daftar field kosong pada satu bagian kelengkapan. */
function toggleSection(key) {
  openSection.value = { ...openSection.value, [key]: !openSection.value[key] };
}

/**
 * Validasi sesuai mode lalu simpan. `draft` → tetap di form; `lanjut` → tutup form,
 * kembali ke RUP dan buka detail paket.
 */
async function handleSave(mode) {
  formError.value = '';
  const err = validateForSave({ ...form }, mode);
  if (err) {
    formError.value = err;
    return;
  }
  saving.value = true;
  try {
    const payload = {
      plan_item_id: row.value?.plan_item_id ?? null,
      plan_tahun: form.plan_tahun,
      organisasi_id: form.organisasi_id,
      organisasi_kode: form.organisasi_kode,
      organisasi_nama: form.organisasi_nama,
      instansi_id: form.instansi_id,
      plan_item_unit: String(form.organisasi_nama || form.plan_item_unit || '').trim(),
      plan_item_nama: String(form.plan_item_nama ?? '').trim(),
      plan_item_pic: String(form.plan_item_pic ?? '').trim(),
      jenis_pengadaan_id: form.jenis_pengadaan_id,
      metode_id: form.metode_id,
      plan_item_sumber_anggaran: String(form.plan_item_sumber_anggaran ?? '').trim(),
      plan_item_pagu: form.plan_item_pagu,
      plan_item_tgl_mulai_pengadaan: toIsoDate(form.plan_item_tgl_mulai_pengadaan),
      plan_item_tgl_selesai_pengadaan: toIsoDate(form.plan_item_tgl_selesai_pengadaan),
      plan_item_tgl_target_kontrak: toIsoDate(form.plan_item_tgl_target_kontrak),
      plan_item_uraian: String(form.plan_item_uraian ?? '').trim(),
    };
    const res = await api('plan', isEdit.value ? 'update' : 'insert', payload);
    toast.success(res.message || 'Paket disimpan.');
    const id = payload.plan_item_id || res?.result?.plan_item_id;
    if (mode === 'lanjut') {
      closeForm();
      notifySaved(id, true);
      await modulesStore.openModule('plan');
      return;
    }
    // Draft: tetap di form; muat ulang agar status/saldo/kode terbaru terbaca.
    if (id) {
      const fresh = await api('plan', 'get', { plan_item_id: id });
      applyRow(fresh?.result ?? fresh);
    }
    notifySaved(id, false);
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(boot);
</script>

<template>
  <div class="module-plan-edit">
    <!-- ── Header form ── -->
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-clipboard" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ formTitle }}</h1>
        <p class="re-subtitle">Lengkapi informasi paket untuk rencana pengadaan tahun berjalan.</p>
      </div>
      <RefStatusTag :status="headerStatus" class="re-head-status" />
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="re-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
      <Message v-if="!editable" severity="info" :closable="false">
        Paket sedang diproses atau sudah diputuskan sehingga tidak dapat diubah.
      </Message>

      <div v-if="!loading" class="pld-grid">
      <!-- ── Kolom kiri: bagian form ── -->
      <div class="pld-main">
        <section class="pld-card">
          <h2 class="pld-card-title"><i :class="SECTION_ICON.informasi" aria-hidden="true"></i>Informasi Paket</h2>
          <div class="pld-fields pld-fields--2">
            <div class="pld-field">
              <label for="pl-tahun">Tahun Anggaran <span class="pld-req">*</span></label>
              <Select id="pl-tahun" v-model="form.plan_tahun" :options="tahunOptions" option-label="label" option-value="value" size="small" class="w-full" />
            </div>
            <div class="pld-field">
              <label for="pl-unit">Unit Pengusul <span class="pld-req">*</span></label>
              <Select
                id="pl-unit"
                v-model="unitPengusulModel"
                :options="unitPengusulOptions"
                option-label="label"
                option-value="organisasi_id"
                filter
                show-clear
                placeholder="Pilih unit kerja"
                size="small" class="w-full"
                :disabled="!editable"
              />
            </div>
            <div class="pld-field">
              <label for="pl-nama">Nama Paket <span class="pld-req">*</span></label>
              <InputText id="pl-nama" v-model="form.plan_item_nama" maxlength="255" size="small" class="w-full" />
            </div>
            <div class="pld-field">
              <label for="pl-pic">Penanggung Jawab <span class="pld-req">*</span></label>
              <InputText id="pl-pic" v-model="form.plan_item_pic" maxlength="255" size="small" class="w-full" />
            </div>
          </div>
        </section>

        <section class="pld-card">
          <h2 class="pld-card-title"><i :class="SECTION_ICON.klasifikasi" aria-hidden="true"></i>Klasifikasi Pengadaan</h2>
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
                size="small" class="w-full"
              />
            </div>
            <div class="pld-field">
              <label for="pl-metode">Saran Metode Pengadaan <span class="pld-req">*</span></label>
              <Select
                id="pl-metode"
                v-model="form.metode_id"
                :options="metodeOptions"
                option-label="label"
                option-value="value"
                filter
                show-clear
                placeholder="Pilih metode"
                size="small" class="w-full"
              />
            </div>
            <div class="pld-field">
              <label for="pl-sumber">Sumber Anggaran <span class="pld-req">*</span></label>
              <InputText id="pl-sumber" v-model="form.plan_item_sumber_anggaran" maxlength="255" placeholder="Mis. RKAP 2026" size="small" class="w-full" />
            </div>
          </div>
        </section>

        <section class="pld-card">
          <h2 class="pld-card-title"><i :class="SECTION_ICON.anggaran" aria-hidden="true"></i>Anggaran</h2>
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
          <h2 class="pld-card-title"><i :class="SECTION_ICON.jadwal" aria-hidden="true"></i>Jadwal Pengadaan</h2>
          <div class="pld-fields pld-fields--3">
            <div class="pld-field">
              <label for="pl-mulai">Target Mulai Pengadaan <span class="pld-req">*</span></label>
              <DatePicker id="pl-mulai" v-model="form.plan_item_tgl_mulai_pengadaan" date-format="dd MM yy" show-icon icon-display="input" fluid />
            </div>
            <div class="pld-field">
              <label for="pl-selesai">Target Selesai Pengadaan <span class="pld-req">*</span></label>
              <DatePicker id="pl-selesai" v-model="form.plan_item_tgl_selesai_pengadaan" date-format="dd MM yy" show-icon icon-display="input" fluid />
            </div>
            <div class="pld-field">
              <label for="pl-kontrak">Target Kontrak <span class="pld-req">*</span></label>
              <DatePicker id="pl-kontrak" v-model="form.plan_item_tgl_target_kontrak" date-format="dd MM yy" show-icon icon-display="input" fluid />
            </div>
          </div>
        </section>

        <section class="pld-card">
          <h2 class="pld-card-title"><i :class="SECTION_ICON.uraian" aria-hidden="true"></i>Uraian Kebutuhan</h2>
          <div class="pld-field">
            <label for="pl-uraian">Uraian Singkat <span class="pld-req">*</span></label>
            <div class="pld-textarea">
              <Textarea id="pl-uraian" v-model="form.plan_item_uraian" rows="3" maxlength="1000" auto-resize size="small" class="w-full" />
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
    </div>

    <!-- ── Footer aksi ── -->
    <footer class="re-footer">
      <Button label="Batal" severity="secondary" outlined size="small" @click="closeForm" />
      <Button v-if="editable" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
      <Button v-if="editable" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
    </footer>
  </div>
</template>
