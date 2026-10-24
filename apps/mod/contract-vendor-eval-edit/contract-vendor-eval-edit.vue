<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { KIND_LABEL, REVIEW_ICON, REVIEW_LABEL, REVIEW_TONE } from './components/evalStatus.js';
import { evaluateForm, previewReviewTotal, validateForSave } from './form-rules.ts';
import './contract-vendor-eval-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload tab: mode, contract_id, dan id penilaian bila ubah atau revisi. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-vendor-eval-edit';

/** Dispatcher API, hak akses, toast, dan tab form. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Sedang memuat indikator atau penilaian. */
const loading = ref(false);
/** Sedang menyimpan skor. */
const saving = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Galat simpan di halaman. */
const saveError = ref('');
/** Judul kontrak dari payload atau baris yang dimuat. */
const contractTitle = ref('');
/** Nama penyedia pada penilaian yang sudah ada. */
const vendorNama = ref('');
/** Bagian kelengkapan yang dibuka. */
const openSection = reactive({});
/** Isian skor berbobot. */
const form = reactive({
  vendor_performance_review_id: '',
  contract_id: '',
  review_jenis: 'final',
  periode_mulai: null,
  periode_selesai: null,
  score_scale: '0-100',
  nilai_lulus: 70,
  catatan: '',
  bukti: '',
  revision_reason: '',
  status: 'draft',
  scores: [],
});

/** Pilihan jenis penilaian. */
const kindOptions = [
  { label: 'Per tonggak', value: 'milestone' },
  { label: 'Berkala', value: 'periodic' },
  { label: 'Final', value: 'final' },
];

/** Pilihan skala nilai. */
const scaleOptions = [
  { label: '0–100', value: '0-100' },
  { label: '1–5', value: '1-5' },
];

// ============================================================
// COMPUTED
// ============================================================
/** Skor boleh diubah pada draf baru atau revisi penilaian final. */
const editable = computed(() => {
  if (!can('review_upsert')) return false;
  return !form.status || form.status === 'draft' || form.status === 'finalized';
});
/** Judul header menurut mode. */
const formTitle = computed(() => {
  if (form.status === 'finalized') return 'Revisi penilaian final';
  if (form.vendor_performance_review_id) return 'Ubah penilaian';
  return 'Buat penilaian';
});
/** Subjudul: judul kontrak bila ada. */
const formSubtitle = computed(() => contractTitle.value || 'Nilai tiap indikator. Total adalah skor kali bobot.');
/** Nilai form untuk aturan kelengkapan. */
const ruleValues = computed(() => ({ ...form }));
/** Persen dan checklist bagian. */
const completeness = computed(() => evaluateForm(ruleValues.value));
/** Total berbobot yang sedang diisi. */
const liveTotal = computed(() => previewReviewTotal(form));
/** Batas atas isian sesuai skala. */
const scoreMax = computed(() => (form.score_scale === '1-5' ? 5 : 100));
/** Batas bawah isian sesuai skala. */
const scoreMin = computed(() => (form.score_scale === '1-5' ? 1 : 0));
/** Baris ringkasan live di panel kanan. */
const summaryRows = computed(() => [
  { icon: 'pi pi-file', label: 'Kontrak', value: contractTitle.value },
  { icon: 'pi pi-building', label: 'Penyedia', value: vendorNama.value },
  { icon: 'pi pi-tag', label: 'Jenis', value: KIND_LABEL[form.review_jenis] || '' },
  { icon: 'pi pi-percentage', label: 'Skala', value: form.score_scale === '1-5' ? '1–5' : '0–100' },
  { icon: 'pi pi-star', label: 'Total', value: liveTotal.value == null ? '' : String(liveTotal.value) },
  { icon: 'pi pi-flag', label: 'Ambang', value: form.nilai_lulus == null ? '' : String(form.nilai_lulus) },
]);

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Tanggal form menjadi YYYY-MM-DD lokal. */
function toIso(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return String(value ?? '').trim().slice(0, 10);
}

/** Tanggal tersimpan menjadi Date lokal untuk DatePicker. */
function parseDay(value) {
  if (!value) return null;
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

/** Tutup tab form ini. */
function closeWizard() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Beri tahu daftar agar memuat ulang. Tidak ada modul detail terpisah. */
function notifySaved(openDetail) {
  window.dispatchEvent(new CustomEvent('fw:vendor-eval-saved', {
    detail: {
      vendor_performance_review_id: form.vendor_performance_review_id,
      contract_id: form.contract_id,
      open_detail: openDetail,
    },
  }));
}

/** Buka atau tutup rincian isian kosong satu bagian. */
function toggleSection(key) {
  openSection[key] = !openSection[key];
}

/** Kosongkan skor dari katalog aktif. */
function blankScores(criteria) {
  return criteria.map((row) => ({
    criterion_id: row.vendor_performance_criterion_id,
    nama: row.criterion_nama,
    bobot: Number(row.criterion_bobot),
    nilai: null,
    catatan: '',
  }));
}

/** Isi form dari satu penilaian yang sudah tersimpan. */
function applyReview(row, criteria) {
  form.vendor_performance_review_id = row.vendor_performance_review_id;
  form.contract_id = row.contract_id || form.contract_id;
  form.review_jenis = row.review_jenis || 'final';
  form.periode_mulai = parseDay(row.review_periode_mulai);
  form.periode_selesai = parseDay(row.review_periode_selesai);
  form.score_scale = row.score_scale || '0-100';
  form.nilai_lulus = row.nilai_lulus ?? 70;
  form.catatan = row.review_catatan || '';
  form.bukti = row.review_bukti || '';
  form.revision_reason = '';
  form.status = row.review_status || 'draft';
  contractTitle.value = row.contract_title || contractTitle.value;
  vendorNama.value = row.vendor_nama || '';
  const saved = new Map((row.scores ?? []).map((score) => [score.vendor_performance_criterion_id, score]));
  const base = criteria.length
    ? criteria
    : (row.scores ?? []).map((score) => ({
      vendor_performance_criterion_id: score.vendor_performance_criterion_id,
      criterion_nama: score.criterion_nama,
      criterion_bobot: score.bobot,
    }));
  form.scores = base.map((item) => {
    const score = saved.get(item.vendor_performance_criterion_id);
    return {
      criterion_id: item.vendor_performance_criterion_id,
      nama: item.criterion_nama || score?.criterion_nama,
      bobot: Number(score?.bobot ?? item.criterion_bobot),
      nilai: score?.nilai ?? null,
      catatan: score?.catatan || '',
    };
  });
}

// ============================================================
// MUAT DATA
// ============================================================
/** Indikator aktif organisasi. */
async function loadCriteria() {
  const res = await module(MODULE_ID, 'criterion', 'list', {});
  return unwrapList(res.result);
}

/** Muat penilaian yang sedang diubah. */
async function loadReview(reviewId, criteria) {
  const res = await module(MODULE_ID, 'review', 'get', { vendor_performance_review_id: reviewId });
  const row = res.result?.result ?? res.result;
  if (!row?.vendor_performance_review_id) {
    pageError.value = 'Penilaian tidak ditemukan.';
    return;
  }
  applyReview(row, criteria);
}

/** Siapkan form baru pada kontrak tab ini. */
function resetCreate(criteria) {
  form.vendor_performance_review_id = '';
  form.review_jenis = 'final';
  form.periode_mulai = null;
  form.periode_selesai = null;
  form.score_scale = '0-100';
  form.nilai_lulus = 70;
  form.catatan = '';
  form.bukti = '';
  form.revision_reason = '';
  form.status = 'draft';
  form.scores = blankScores(criteria);
  vendorNama.value = '';
}

/** Boot form dari payload tab. */
async function boot() {
  pageError.value = '';
  saveError.value = '';
  const contractId = String(props.payload?.contract_id ?? '').trim();
  const reviewId = String(props.payload?.vendor_performance_review_id ?? '').trim();
  contractTitle.value = String(props.payload?.contract_title ?? props.payload?.title ?? '').trim();
  form.contract_id = contractId;
  if (!contractId) {
    pageError.value = 'Buka form ini dari daftar penilaian.';
    return;
  }
  loading.value = true;
  try {
    const criteria = await loadCriteria();
    if (!criteria.length && !reviewId) {
      pageError.value = 'Indikator penilaian belum tersedia.';
      form.scores = [];
      return;
    }
    if (reviewId) await loadReview(reviewId, criteria);
    else resetCreate(criteria);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

// ============================================================
// HANDLERS
// ============================================================
/** Simpan skor. Draf tetap di form; lanjutkan menutup tab dan menyegarkan daftar. */
async function handleSave(mode) {
  const message = validateForSave({
    ...form,
    periode_mulai: toIso(form.periode_mulai),
    periode_selesai: toIso(form.periode_selesai),
  }, mode);
  if (message) {
    saveError.value = message;
    return;
  }
  if (!editable.value) {
    saveError.value = 'Penilaian pada status ini tidak dapat diubah.';
    return;
  }
  saving.value = true;
  saveError.value = '';
  try {
    const res = await module(MODULE_ID, 'review', 'upsert', {
      vendor_performance_review_id: form.vendor_performance_review_id || undefined,
      contract_id: form.contract_id,
      review_jenis: form.review_jenis,
      periode_mulai: toIso(form.periode_mulai) || undefined,
      periode_selesai: toIso(form.periode_selesai) || undefined,
      score_scale: form.score_scale,
      nilai_lulus: form.nilai_lulus,
      catatan: form.catatan,
      bukti: form.bukti,
      revision_reason: form.revision_reason || undefined,
      scores: form.scores.map((row) => ({
        criterion_id: row.criterion_id,
        nilai: row.nilai,
        catatan: row.catatan,
      })),
    });
    const savedId = res.result?.vendor_performance_review_id || form.vendor_performance_review_id;
    form.vendor_performance_review_id = savedId;
    toast.success(res.message || 'Penilaian disimpan.');
    notifySaved(mode === 'lanjut');
    if (mode === 'draft' && savedId) {
      const criteria = form.scores.map((row) => ({
        vendor_performance_criterion_id: row.criterion_id,
        criterion_nama: row.nama,
        criterion_bobot: row.bobot,
      }));
      await loadReview(savedId, criteria);
      return;
    }
    closeWizard();
  } catch (e) {
    saveError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(
  () => [props.payload?.contract_id, props.payload?.vendor_performance_review_id, props.payload?.mode],
  () => {
    void boot();
  },
  { immediate: true },
);
</script>

<template>
  <div class="module-contract-vendor-eval-edit">
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-star" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ formTitle }}</h1>
        <p class="re-subtitle">{{ formSubtitle }}</p>
      </div>
      <span
        v-if="form.status"
        class="drc-status-tag re-head-status"
        :class="`drc-status-tag--${REVIEW_TONE[form.status] || 'inactive'}`"
      >
        <i :class="REVIEW_ICON[form.status] || 'pi pi-circle'" aria-hidden="true"></i>
        {{ REVIEW_LABEL[form.status] || 'Draf' }}
      </span>
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="vee-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <Message v-else-if="form.contract_id && !editable && !pageError" severity="info" :closable="false">
        Penilaian pada status ini tidak dapat diubah. Pengajuan dan pengesahan dilakukan dari daftar.
      </Message>

      <div v-if="form.contract_id && !loading && !pageError" class="pld-grid">
        <div class="pld-main">
          <Message v-if="saveError" severity="error" :closable="false">{{ saveError }}</Message>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-tag" aria-hidden="true"></i>Identitas penilaian</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="vee-jenis">Jenis <span class="pld-req">*</span></label>
                <Select id="vee-jenis" v-model="form.review_jenis" :options="kindOptions" option-label="label" option-value="value" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="vee-skala">Skala <span class="pld-req">*</span></label>
                <Select id="vee-skala" v-model="form.score_scale" :options="scaleOptions" option-label="label" option-value="value" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="vee-lulus">Ambang lulus <span class="pld-req">*</span></label>
                <InputNumber id="vee-lulus" v-model="form.nilai_lulus" :min="0" :max="100" size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Periode</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="vee-mulai">Periode mulai</label>
                <DatePicker id="vee-mulai" v-model="form.periode_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="vee-selesai">Periode selesai</label>
                <DatePicker id="vee-selesai" v-model="form.periode_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
            <span class="pld-hint">Isi keduanya, atau kosongkan bila penilaian tidak terikat periode.</span>
          </section>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-chart-bar" aria-hidden="true"></i>Skor indikator</h2>
            <p v-if="!form.scores.length" class="pld-hint">Indikator penilaian belum tersedia.</p>
            <article v-for="(row, index) in form.scores" :key="row.criterion_id || index" class="vee-score">
              <div class="pld-field">
                <label>Indikator <span class="pld-req">*</span></label>
                <strong>{{ row.nama }}</strong>
                <span class="pld-hint">Bobot {{ row.bobot }}%</span>
              </div>
              <div class="pld-field">
                <label :for="`vee-nilai-${index}`">Nilai <span class="pld-req">*</span></label>
                <InputNumber :id="`vee-nilai-${index}`" v-model="row.nilai" :min="scoreMin" :max="scoreMax" :max-fraction-digits="2" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label :for="`vee-catatan-${index}`">Komentar</label>
                <InputText :id="`vee-catatan-${index}`" v-model="row.catatan" size="small" class="w-full" :disabled="!editable" />
              </div>
            </article>
          </section>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-comment" aria-hidden="true"></i>Catatan</h2>
            <div class="pld-fields">
              <div class="pld-field">
                <label for="vee-bukti">Bukti atau catatan pendukung</label>
                <Textarea id="vee-bukti" v-model="form.bukti" rows="3" auto-resize class="w-full" :disabled="!editable" />
              </div>
              <div v-if="form.status === 'finalized'" class="pld-field">
                <label for="vee-alasan">Alasan revisi <span class="pld-req">*</span></label>
                <Textarea id="vee-alasan" v-model="form.revision_reason" rows="3" auto-resize class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>
        </div>

        <aside class="pld-side">
          <section class="pld-card">
            <div class="pld-summary-head">
              <span class="pld-tile"><i class="pi pi-star" aria-hidden="true"></i></span>
              <div>
                <h3 class="pld-summary-title">Ringkasan nilai</h3>
                <p class="pld-summary-sub">Total skala 0–100. Skor tidak menonaktifkan penyedia.</p>
              </div>
            </div>
            <dl class="pld-summary-list">
              <div v-for="row in summaryRows" :key="row.label" class="pld-summary-row">
                <dt><i :class="row.icon" aria-hidden="true"></i>{{ row.label }}</dt>
                <dd>{{ row.value || '—' }}</dd>
              </div>
            </dl>
          </section>

          <section class="pld-card">
            <div class="pld-progress-head">
              <h3>Kelengkapan Informasi</h3>
              <strong>{{ completeness.percent }}%</strong>
            </div>
            <div class="pld-bar" role="progressbar" :aria-valuenow="completeness.percent" aria-valuemin="0" aria-valuemax="100">
              <span :style="{ width: `${completeness.percent}%` }"></span>
            </div>
            <ul class="pld-checks">
              <li v-for="section in completeness.sections" :key="section.key">
                <button type="button" class="pld-check-row" :aria-expanded="Boolean(openSection[section.key])" @click="toggleSection(section.key)">
                  <span class="pld-check-dot" :class="{ 'pld-check-dot--ok': section.complete }">
                    <i :class="section.complete ? 'pi pi-check' : 'pi pi-minus'" aria-hidden="true"></i>
                  </span>
                  <span class="pld-check-name">{{ section.title }}</span>
                  <span class="pld-check-count">{{ section.filled }}/{{ section.total }}</span>
                  <i :class="openSection[section.key] ? 'pi pi-angle-up' : 'pi pi-angle-down'" aria-hidden="true"></i>
                </button>
                <p v-if="openSection[section.key]" class="pld-check-detail">
                  {{ section.missing.length ? `Belum diisi: ${section.missing.join(', ')}` : 'Semua isian sudah lengkap.' }}
                </p>
              </li>
            </ul>
            <div class="pld-doc-warn">
              <i class="pi pi-info-circle" aria-hidden="true"></i>
              <div>
                <strong>Nilai tidak memblokir penyedia.</strong>
                <span>Termasuk nilai di bawah ambang lulus.</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>

    <footer class="re-footer">
      <Button label="Batal" severity="secondary" outlined size="small" @click="closeWizard" />
      <Button v-if="editable" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
      <Button v-if="editable" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
    </footer>
  </div>
</template>
