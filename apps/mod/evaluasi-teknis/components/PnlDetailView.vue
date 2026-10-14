<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { angkaNilai, rankPenyedia, romawi, skorSub, templateHargaPenawaran, totalBobot, totalSkor } from '../../_shared/eprocPenilaianMath.ts';
import RefStatusTag from './RefStatusTag.vue';
import { paketAktif as isPaketAktif } from './pnlStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap evaluasi_teknis yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module } = useApi();
const { can: canRbac } = useRbac(props.moduleId);
/** Klien API modul ini: semua aksi = option `evaluasi_teknis` (action_id evaluasi_teknis_{aksi}). */
const stageApi = {
  call: (action, payload = {}) => module(props.moduleId, 'evaluasi_teknis', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }),
};
/** Hak UI: nama aksi pendek → action_id modul ini. */
const can = (name) => canRbac(`evaluasi_teknis_${String(name).replace(/^penilaian_/, '')}`);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil penilaian get (status, peserta, dll.). */
const data = ref(null);
/** Salinan yang diedit: parameter + sub, dan peta nilai. */
const heads = ref([]);
const nilai = reactive({});
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Ada perubahan belum disimpan. */
const dirty = ref(false);
/** Sedang menyimpan / finalisasi. */
const saving = ref(false);
/** Penghitung id sementara untuk baris baru. */
let seq = 0;

// ============================================================
// COMPUTED
// ============================================================
/** Paket sudah diumumkan dan belum selesai/dibatalkan. */
const paketAktif = computed(() => isPaketAktif(data.value?.paket?.paket_status));
/** Peserta (penyedia yang dinilai). */
const peserta = computed(() => data.value?.peserta ?? []);
/** Sudah final → hanya baca. */
const final = computed(() => data.value?.status === 'final');
/** Boleh mengubah data: draf, paket aktif, dan punya hak simpan. */
const editable = computed(() => !final.value && props.paketAktif && can('penilaian_simpan'));
/** Total bobot parameter + selisih dari 100. */
const bobot = computed(() => totalBobot(heads.value));
/** Total + peringkat per penyedia (dihitung ulang di browser dengan rumus server). */
const totals = computed(() => peserta.value.map((p) => ({ vendor_id: p.vendor_id, total: totalSkor(heads.value, p.vendor_id, nilai) })));
const ranks = computed(() => rankPenyedia(totals.value));

// ============================================================
// HELPERS
// ============================================================
/** Id sementara untuk baris baru. */
function tmpId() {
  seq += 1;
  return `new-${Date.now()}-${seq}`;
}

/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Total untuk satu penyedia (teks) atau strip. */
function totalText(vendorId) {
  const t = totals.value.find((x) => x.vendor_id === vendorId)?.total;
  return t == null ? '-' : t.toFixed(2);
}

/** Skor sub untuk satu penyedia (teks) atau strip. */
function skorText(head, sub, vendorId) {
  const s = skorSub(head, angkaNilai(nilai[`${sub.id}_${vendorId}`]));
  return s == null ? '-' : s.toFixed(2);
}

/** Salin hasil get ke state edit. */
function applyData(d) {
  data.value = d;
  heads.value = JSON.parse(JSON.stringify(d.heads ?? []));
  for (const k of Object.keys(nilai)) delete nilai[k];
  Object.assign(nilai, d.nilai ?? {});
  dirty.value = false;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat penilaian paket. */
async function load() {
  loadError.value = '';
  try {
    applyData(unwrap(await stageApi.call('get', { paket_tahap_id: props.paketTahapId })));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Tambah parameter kosong. */
function addHead() {
  heads.value.push({ id: tmpId(), penilaian_text: '', bobot_pct: 0, subs: [{ id: tmpId(), penilaian_text: '', nilai_ref: null }] });
  dirty.value = true;
}

/** Tambah parameter dari template Harga Penawaran. */
function addTemplate() {
  heads.value.push(templateHargaPenawaran(tmpId()));
  dirty.value = true;
}

/** Hapus parameter ke-i beserta nilainya. */
function removeHead(i) {
  for (const s of heads.value[i].subs) for (const p of peserta.value) delete nilai[`${s.id}_${p.vendor_id}`];
  heads.value.splice(i, 1);
  dirty.value = true;
}

/** Tambah sub pada parameter. */
function addSub(head) {
  head.subs.push({ id: tmpId(), penilaian_text: '', nilai_ref: null });
  dirty.value = true;
}

/** Hapus sub ke-i pada parameter beserta nilainya. */
function removeSub(head, i) {
  for (const p of peserta.value) delete nilai[`${head.subs[i].id}_${p.vendor_id}`];
  head.subs.splice(i, 1);
  dirty.value = true;
}

/** Isi nilai satu sub untuk satu penyedia. */
function setNilai(sub, vendorId, v) {
  nilai[`${sub.id}_${vendorId}`] = v ?? null;
  dirty.value = true;
}

/** Simpan sebagai draf. */
async function simpan() {
  saving.value = true;
  try {
    const kirim = {};
    for (const [k, v] of Object.entries(nilai)) if (angkaNilai(v) !== null) kirim[k] = angkaNilai(v);
    const res = await stageApi.call('simpan', { paket_tahap_id: props.paketTahapId, heads: heads.value, nilai: kirim });
    toast.success(res?.message || 'Penilaian disimpan');
    await load();
    emit('changed');
    return true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return false;
  } finally {
    saving.value = false;
  }
}

/** Finalisasi: simpan dulu bila ada perubahan, lalu kunci dan salin ke hasil evaluasi. */
async function finalisasi() {
  const ok = await confirm('Finalisasi penilaian?', 'Penilaian akan dikunci dan peringkat disalin ke hasil evaluasi untuk penetapan pemenang.', 'Ya, finalkan');
  if (!ok) return;
  if (dirty.value && !(await simpan())) return;
  saving.value = true;
  try {
    const res = await stageApi.call('final', { paket_tahap_id: props.paketTahapId });
    toast.success(res?.message || 'Penilaian difinalkan');
    await load();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka kembali penilaian final setelah konfirmasi. */
async function bukaKembali() {
  const ok = await confirm('Buka kembali penilaian?', 'Hasil evaluasi dari penilaian ini dihapus dan data dapat diubah lagi.', 'Ya, buka kembali');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await stageApi.call('buka', { paket_tahap_id: props.paketTahapId });
    toast.success(res?.message || 'Penilaian dibuka kembali');
    await load();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Ekspor rekap penilaian ke CSV (BOM UTF-8 agar terbaca Excel). */
function exportCsv() {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head1 = ['Penilaian', 'Bobot %', 'Nilai ref', ...peserta.value.flatMap((p) => [`${p.vendor_nama} - Nilai`, `${p.vendor_nama} - Score`])];
  const rows = [head1];
  for (const h of heads.value) {
    rows.push([h.penilaian_text, h.bobot_pct, '', ...peserta.value.flatMap(() => ['', ''])]);
    for (const s of h.subs) {
      rows.push([`  ${s.penilaian_text}`, '', s.nilai_ref ?? '', ...peserta.value.flatMap((p) => [nilai[`${s.id}_${p.vendor_id}`] ?? '', skorText(h, s, p.vendor_id).replace('-', '')])]);
    }
  }
  rows.push(['Hasil Akhir', 100, '', ...peserta.value.flatMap((p) => ['', totalText(p.vendor_id).replace('-', '')])]);
  rows.push(['Rekomendasi', '', '', ...peserta.value.flatMap((p) => ['', romawi(ranks.value[p.vendor_id] ?? null).replace('-', '')])]);
  const blob = new Blob([`﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'penilaian-teknis.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Evaluasi Teknis</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="data?.paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-star" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ data.paket.paket_judul }}</h1>
          <p v-if="data.paket.paket_kode" class="pl-d-kode">{{ data.paket.paket_kode }}</p>
          <p class="pl-d-sub">Evaluasi Teknis</p>
          <RefStatusTag :status="data.status" />
        </div>
      </div>
      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
        </div>
      </div>
    </section>

    <section class="pl-d-card">
  <div class="pnl">
    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <!-- ── Toolbar ── -->
      <div class="pd-panel-head">
        <p class="pd-sub" style="margin: 0">
          Penilaian Teknis
          <span class="drc-status-tag" :class="final ? 'drc-status-tag--active' : 'drc-status-tag--warn'">{{ final ? 'Final' : 'Draf' }}</span>
          <template v-if="final && data.difinalkan_pada"> · {{ formatDate(data.difinalkan_pada, 'HARI_DMY_JAM') }}</template>
        </p>
        <div class="pd-panel-actions">
          <Button v-if="editable" label="Tambah Parameter" icon="pi pi-plus" severity="secondary" outlined size="small" @click="addHead" />
          <Button v-if="editable" label="Template: Harga Penawaran" icon="pi pi-file" severity="secondary" outlined size="small" @click="addTemplate" />
          <Button label="Refresh" icon="pi pi-refresh" severity="secondary" outlined size="small" :disabled="saving" @click="load" />
          <Button label="Ekspor CSV" icon="pi pi-download" severity="secondary" outlined size="small" :disabled="!heads.length" @click="exportCsv" />
          <Button v-if="editable" label="Simpan" icon="pi pi-save" size="small" :loading="saving" :disabled="!dirty" @click="simpan" />
          <Button v-if="editable && can('penilaian_final')" label="Finalisasi" icon="pi pi-lock" size="small" :loading="saving" :disabled="!heads.length" @click="finalisasi" />
          <Button v-if="final && can('penilaian_buka') && !data.sudah_ditetapkan" label="Buka Kembali" icon="pi pi-lock-open" severity="secondary" outlined size="small" :loading="saving" @click="bukaKembali" />
        </div>
      </div>
      <Message v-if="!paketAktif && !final" severity="info" :closable="false">Penilaian dapat diisi setelah paket diumumkan.</Message>
      <Message v-if="heads.length && Math.abs(bobot - 100) > 0.01" severity="warn" :closable="false">Total bobot parameter {{ bobot }}% — harus 100% sebelum finalisasi.</Message>
      <Message v-if="final && data.sudah_ditetapkan" severity="info" :closable="false">Pemenang sudah ditetapkan, penilaian tidak dapat dibuka kembali.</Message>
      <Message v-if="!peserta.length" severity="info" :closable="false">Belum ada penyedia yang dapat dinilai. Penyedia muncul setelah mengirim penawaran dan tidak dinyatakan tidak lengkap pada pemeriksaan SPH.</Message>

      <!-- ── Matriks penilaian ── -->
      <p v-if="peserta.length > 5" class="pd-empty"><i class="pi pi-arrows-h" aria-hidden="true"></i> {{ peserta.length }} penyedia — geser tabel ke kanan untuk melihat kolom lainnya.</p>
      <div class="pnl-wrap">
        <table class="pnl-table">
          <thead>
            <tr>
              <th class="pnl-col-text" rowspan="2">Penilaian</th>
              <th class="pnl-col-num" rowspan="2">Bobot %</th>
              <th class="pnl-col-num" rowspan="2">Nilai (ref)</th>
              <th v-for="p in peserta" :key="p.vendor_id" colspan="2" class="pnl-vendor" :title="p.vendor_nama">{{ p.vendor_nama }}</th>
            </tr>
            <tr>
              <template v-for="p in peserta" :key="p.vendor_id"><th class="pnl-col-num">Nilai</th><th class="pnl-col-num">Score</th></template>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!heads.length"><td :colspan="3 + peserta.length * 2" class="pd-empty pnl-empty">Belum ada parameter. Klik <strong>Tambah Parameter</strong> atau pakai template, lalu tambahkan sub-penilaian dan isi nilai tiap penyedia.</td></tr>
            <template v-for="(h, hi) in heads" :key="h.id">
              <tr class="pnl-head-row">
                <td class="pnl-col-text">
                  <div class="pnl-cell">
                    <InputText v-model="h.penilaian_text" size="small" class="w-full" placeholder="Nama parameter" :disabled="!editable" :aria-label="`Nama parameter ${hi + 1}`" @input="dirty = true" />
                    <Button v-if="editable" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus parameter ${hi + 1}`" @click="removeHead(hi)" />
                  </div>
                </td>
                <td class="pnl-col-num"><InputNumber v-model="h.bobot_pct" :min="0" :max="100" :max-fraction-digits="2" size="small" input-style="width: 5rem" :disabled="!editable" :aria-label="`Bobot parameter ${hi + 1}`" @update:model-value="dirty = true" /></td>
                <td class="pnl-col-num"></td>
                <td :colspan="peserta.length * 2"></td>
              </tr>
              <tr v-for="(s, si) in h.subs" :key="s.id" class="pnl-sub-row">
                <td class="pnl-col-text pnl-indent">
                  <div class="pnl-cell">
                    <InputText v-model="s.penilaian_text" size="small" class="w-full" placeholder="Sub-penilaian" :disabled="!editable" :aria-label="`Sub-penilaian ${si + 1} parameter ${hi + 1}`" @input="dirty = true" />
                    <Button v-if="editable" icon="pi pi-times" text rounded size="small" severity="secondary" :aria-label="`Hapus sub-penilaian ${si + 1}`" @click="removeSub(h, si)" />
                  </div>
                </td>
                <td class="pnl-col-num pnl-muted">{{ h.bobot_pct }}%</td>
                <td class="pnl-col-num"><InputNumber v-model="s.nilai_ref" :max-fraction-digits="2" size="small" input-style="width: 5rem" :disabled="!editable" :aria-label="`Nilai referensi sub ${si + 1}`" @update:model-value="dirty = true" /></td>
                <template v-for="p in peserta" :key="p.vendor_id">
                  <td class="pnl-col-num"><InputNumber :model-value="angkaNilai(nilai[`${s.id}_${p.vendor_id}`])" :min="0" :max="100" :max-fraction-digits="2" size="small" input-style="width: 5rem" :disabled="!editable" :aria-label="`Nilai ${p.vendor_nama} untuk ${s.penilaian_text || 'sub-penilaian'}`" @update:model-value="(v) => setNilai(s, p.vendor_id, v)" /></td>
                  <td class="pnl-col-num pnl-muted">{{ skorText(h, s, p.vendor_id) }}</td>
                </template>
              </tr>
              <tr v-if="editable" class="pnl-add-row">
                <td class="pnl-col-text"><Button label="Tambah Sub" icon="pi pi-plus" text size="small" @click="addSub(h)" /></td>
                <td :colspan="2 + peserta.length * 2"></td>
              </tr>
            </template>
            <tr v-if="heads.length" class="pnl-total-row">
              <td class="pnl-col-text">Hasil Akhir</td><td class="pnl-col-num">100%</td><td></td>
              <td v-for="p in peserta" :key="p.vendor_id" colspan="2" class="pnl-vendor-sum">{{ totalText(p.vendor_id) }}</td>
            </tr>
            <tr v-if="heads.length" class="pnl-rank-row">
              <td class="pnl-col-text">Rekomendasi</td><td></td><td></td>
              <td v-for="p in peserta" :key="p.vendor_id" colspan="2" class="pnl-vendor-sum">{{ romawi(ranks[p.vendor_id] ?? null) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
    </section>
  </div>
</template>
