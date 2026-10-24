<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppDocumentPreview from '@/components/ui/AppDocumentPreview.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import {
  bastJenisLabel,
  bastStatusLabel,
  bastStatusSeverity,
  handoverStatusLabel,
} from '../_shared/eprocBastHelpers.ts';
import './contract-bast-view.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule — sumber bast_id multi-instance. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-bast-view';
/** Daftar tujuan tombol kembali. */
const LIST_MODULE_ID = 'contract-bast';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** PK dari payload tab. */
const bastId = computed(() => String(props.payload?.bast_id ?? '').trim());
/** Sedang memuat detail. */
const loading = ref(false);
/** Sedang menyimpan keputusan. */
const saving = ref(false);
/** Error muat atau keputusan. */
const pageError = ref('');
/** Payload bast_get. */
const detail = ref(null);
/** Catatan saat setujui atau tolak. */
const note = ref('');

/** Label lingkup untuk tampilan. */
const LINGKUP = {
  partial: 'Parsial',
  final: 'Final',
  milestone: 'Milestone',
  pho: 'PHO',
  fho: 'FHO',
};

// ============================================================
// COMPUTED
// ============================================================
/** Tab dibuka tanpa id. */
const showNotFound = computed(() => !loading.value && !bastId.value);
/** Status yang masih menunggu keputusan. */
const canDecideUi = computed(() => {
  const st = detail.value?.bast_status;
  return st === 'submitted' || st === 'awaiting_approval';
});
/** Ringkasan serah terima bila BAST merujuknya. */
const handover = computed(() => detail.value?.handover ?? null);
/** Nama berkas dari URL dokumen. */
const fileName = computed(() => {
  const url = String(detail.value?.bast_dokumen_url ?? '');
  const parts = url.split(/[/\\?#]/).filter(Boolean);
  return parts.pop() || 'Dokumen BAST';
});

// ============================================================
// HELPERS
// ============================================================
/** Tanggal singkat atau strip. */
function tgl(value) {
  if (!value) return '—';
  try {
    return formatDate(value, 'DM3Y');
  } catch {
    return String(value).slice(0, 10);
  }
}

/** Label lingkup atau strip. */
function lingkupLabel(value) {
  if (!value) return '—';
  return LINGKUP[value] || value;
}

/** Tutup tab ini lalu buka daftar BAST. */
async function goBack() {
  const from = String(props.payload?.from_module_id ?? '').trim() || LIST_MODULE_ID;
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(from);
}

// ============================================================
// MUAT & KEPUTUSAN
// ============================================================
/** Muat satu BAST. */
async function loadDetail() {
  if (!bastId.value) {
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'get', { bast_id: bastId.value });
    const row = res.result?.result ?? res.result;
    detail.value = row && typeof row === 'object' ? row : null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    detail.value = null;
  } finally {
    loading.value = false;
  }
}

/** Setujui dokumen yang sedang diajukan. */
async function approveBast() {
  if (!can('bast_approve') || !detail.value?.bast_id) return;
  const ok = await confirm(
    'Setujui BAST?',
    'BAST penutupan akan menandai kontrak selesai. BAST pelaksanaan tidak mengubah status kontrak.',
  );
  if (!ok) return;
  saving.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'approve', {
      bast_id: detail.value.bast_id,
      note: note.value || undefined,
    });
    toast.success(res.message || 'BAST disetujui');
    await loadDetail();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Tolak dokumen yang sedang diajukan. */
async function rejectBast() {
  if (!can('bast_reject') || !detail.value?.bast_id) return;
  const ok = await confirm('Tolak BAST?', 'Pengaju dapat memperbaiki dokumen dan mengajukan ulang.');
  if (!ok) return;
  saving.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'reject', {
      bast_id: detail.value.bast_id,
      note: note.value || undefined,
    });
    toast.success(res.message || 'BAST ditolak');
    await loadDetail();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

watch(bastId, () => {
  note.value = '';
  void loadDetail();
}, { immediate: true });
</script>

<template>
  <div class="module-contract-bast-view">
    <div class="bv-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <nav class="bv-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <span>Contract Management</span>
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>BAST</span>
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>Detail</span>
      </nav>

      <div v-if="loading" class="bv-loading">
        <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
      </div>
      <p v-else-if="showNotFound" class="bv-empty">Buka detail dari daftar BAST.</p>
      <p v-else-if="!detail" class="bv-empty">Dokumen tidak ditemukan.</p>

      <template v-else>
        <header class="bv-hero">
          <div>
            <h1 class="bv-title">{{ detail.bast_nomor || 'BAST' }}</h1>
            <p class="bv-sub">
              {{ detail.contract_nomor || '—' }}
              <template v-if="detail.vendor_nama"> · {{ detail.vendor_nama }}</template>
              <template v-if="detail.paket_judul"> · {{ detail.paket_judul }}</template>
            </p>
            <Tag
              class="mt-2"
              :value="bastStatusLabel(detail.bast_status)"
              :severity="bastStatusSeverity(detail.bast_status)"
            />
          </div>
          <div class="bv-actions">
            <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="goBack" />
            <Button
              v-if="can('bast_approve') && canDecideUi"
              label="Setujui"
              icon="pi pi-check"
              severity="success"
              size="small"
              :loading="saving"
              @click="approveBast"
            />
            <Button
              v-if="can('bast_reject') && canDecideUi"
              label="Tolak"
              icon="pi pi-times"
              severity="danger"
              outlined
              size="small"
              :loading="saving"
              @click="rejectBast"
            />
          </div>
        </header>

        <div class="bv-grid">
          <section class="bv-card">
            <h2>Informasi</h2>
            <dl class="bv-dl">
              <dt>Jenis</dt>
              <dd>{{ bastJenisLabel(detail.bast_jenis) }}</dd>
              <dt>Lingkup</dt>
              <dd>{{ lingkupLabel(detail.bast_lingkup) }}</dd>
              <dt>Diajukan</dt>
              <dd>{{ tgl(detail.bast_dikirim_pada) }}</dd>
              <dt>Versi</dt>
              <dd>{{ detail.bast_versi || '—' }}</dd>
              <dt>Pemeriksa</dt>
              <dd>{{ detail.bast_pemeriksa_user_id || '—' }}</dd>
              <dt>Serah terima</dt>
              <dd>
                <template v-if="handover">
                  {{ handover.handover_request_tipe || '—' }} · {{ handoverStatusLabel(handover.handover_request_status) }}
                </template>
                <template v-else>{{ detail.handover_request_id || '—' }}</template>
              </dd>
            </dl>
            <div v-if="canDecideUi && (can('bast_approve') || can('bast_reject'))" class="bv-note">
              <label for="bv-note">Catatan keputusan</label>
              <InputText id="bv-note" v-model="note" size="small" class="w-full" />
            </div>
          </section>

          <section class="bv-card">
            <h2>Dokumen</h2>
            <AppDocumentPreview
              :url="detail.bast_dokumen_url || ''"
              :file-name="fileName"
              :mime-or-ext="detail.bast_dokumen_url || ''"
            />
          </section>
        </div>
      </template>
    </div>
  </div>
</template>
