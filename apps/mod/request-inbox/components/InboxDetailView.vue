<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Message from 'primevue/message';
import ProgressBar from 'primevue/progressbar';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';
import { canMarkReady, canSelectRow, prioritasLabel, prioritasTone } from './inboxStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Bundel inbox_get. */
  detail: { type: Object, required: true },
  /** Grup menu breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb modul. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Sedang menandai siap. */
  marking: { type: Boolean, default: false },
  /** Boleh mark_ready (RBAC). */
  canMark: { type: Boolean, default: false },
  /** Boleh buka form ProcReq. */
  canCreateDraft: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'mark-ready', 'create-draft']);

// ============================================================
// COMPOSABLES
// ============================================================
const { formatRupiah, formatDate } = useUtils();

// ============================================================
// COMPUTED
// ============================================================
/** Status inbox turunan. */
const inboxStatus = computed(() => String(props.detail?.inbox_status ?? ''));
/** Item rincian. */
const items = computed(() => (Array.isArray(props.detail?.items) ? props.detail.items : []));
/** Tampilkan tombol tandai siap. */
const showMark = computed(() => props.canMark && canMarkReady(inboxStatus.value));
/** Tampilkan buat draft. */
const showDraft = computed(() => props.canCreateDraft && canSelectRow(inboxStatus.value));

// ============================================================
// HELPERS
// ============================================================
/** Tanggal singkat. */
function tanggalText(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}

/** Rupiah. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Persen progres header. */
function progressPct() {
  const t = Number(props.detail?.qty_total ?? 0);
  const a = Number(props.detail?.qty_dialokasi ?? 0);
  if (!t) return 0;
  return Math.min(100, Math.round((a / t) * 100));
}
</script>

<template>
  <div class="pl-page ri-detail">
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="pl-crumbs-sep">/</span>
      <button type="button" class="pl-link" @click="emit('back')">{{ breadcrumbCurrent || 'Request Masuk' }}</button>
      <span class="pl-crumbs-sep">/</span>
      <strong>Detail</strong>
    </nav>

    <section class="ri-hero">
      <div class="ri-hero-main">
        <span class="ri-hero-icon"><i class="pi pi-inbox" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-title">{{ detail.request_judul }}</h1>
          <p class="pl-subtitle">
            <span>{{ detail.request_nomor || '—' }}</span>
            <span aria-hidden="true"> · </span>
            <span>{{ detail.unit_nama || 'Unit belum diisi' }}</span>
            <span aria-hidden="true"> · </span>
            <span>{{ tanggalText(detail.request_tanggal || detail.created_at) }}</span>
          </p>
          <div class="ri-hero-tags">
            <RefStatusTag :status="inboxStatus" />
            <span class="drc-status-tag" :class="`drc-status-tag--${prioritasTone(detail.request_prioritas)}`">
              {{ prioritasLabel(detail.request_prioritas) }}
            </span>
          </div>
        </div>
      </div>
      <div class="ri-hero-actions">
        <Button label="Kembali" severity="secondary" outlined size="small" icon="pi pi-arrow-left" @click="emit('back')" />
        <Button
          v-if="showMark"
          label="Tandai Siap Dikonsolidasi"
          icon="pi pi-check"
          size="small"
          :loading="marking"
          @click="emit('mark-ready')"
        />
        <Button
          v-if="showDraft"
          label="Buat Paket"
          icon="pi pi-box"
          size="small"
          @click="emit('create-draft', [detail])"
        />
      </div>
    </section>

    <Message v-if="inboxStatus === 'menunggu_review'" severity="warn" :closable="false" class="ri-msg">
      PR ini menunggu review pengadaan. Periksa spesifikasi dan item, lalu tandai siap dikonsolidasi.
    </Message>
    <Message v-else-if="inboxStatus === 'siap_dikonsolidasi'" severity="success" :closable="false" class="ri-msg">
      PR siap digabung ke paket pengadaan. Gunakan tombol Buat Paket atau pilih beberapa PR di daftar.
    </Message>
    <Message v-else-if="inboxStatus === 'diproses'" severity="info" :closable="false" class="ri-msg">
      Sebagian atau seluruh item sudah dialokasikan ke permintaan pengadaan.
    </Message>

    <div class="ri-detail-grid">
      <section class="pld-card">
        <h2 class="ri-card-title"><i class="pi pi-info-circle" aria-hidden="true"></i> Informasi</h2>
        <dl class="ri-dl">
          <div><dt>Estimasi</dt><dd>{{ money(detail.request_hps) }}</dd></div>
          <div><dt>Jenis barang</dt><dd>{{ detail.jenis_barang || items.length }} jenis</dd></div>
          <div><dt>Progres</dt><dd>{{ detail.qty_dialokasi || 0 }} / {{ detail.qty_total || 0 }} unit</dd></div>
          <div><dt>Uraian</dt><dd>{{ detail.request_deskripsi || '—' }}</dd></div>
        </dl>
        <div class="ri-progress-block">
          <span class="ri-progress-label">{{ detail.qty_dialokasi || 0 }} / {{ detail.qty_total || 0 }} unit</span>
          <ProgressBar :value="progressPct()" :show-value="false" class="ri-progress" />
        </div>
      </section>

      <section class="pld-card ri-items-card">
        <h2 class="ri-card-title"><i class="pi pi-box" aria-hidden="true"></i> Rincian Kebutuhan</h2>
        <DataTable :value="items" data-key="request_lingkup_item_id" class="pl-table" size="small">
          <template #empty>
            <div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada item pada PR ini.</p></div>
          </template>
          <Column header="Lingkup" style="min-width: 8rem">
            <template #body="{ data }">{{ data.request_lingkup_nama || '—' }}</template>
          </Column>
          <Column header="Item" style="min-width: 12rem">
            <template #body="{ data }">
              <strong>{{ data.request_lingkup_item_nama || data.nama || '—' }}</strong>
              <span v-if="data.request_lingkup_item_spesifikasi || data.spesifikasi" class="pl-sub">
                {{ data.request_lingkup_item_spesifikasi || data.spesifikasi }}
              </span>
            </template>
          </Column>
          <Column header="Qty" style="width: 5rem">
            <template #body="{ data }">{{ data.qty_total }}</template>
          </Column>
          <Column header="Dialokasi" style="width: 6rem">
            <template #body="{ data }">{{ data.qty_dialokasi }}</template>
          </Column>
          <Column header="Sisa" style="width: 5rem">
            <template #body="{ data }">{{ data.sisa_qty }}</template>
          </Column>
          <Column header="Satuan" style="width: 5rem">
            <template #body="{ data }">{{ data.request_lingkup_item_satuan || data.satuan || '—' }}</template>
          </Column>
        </DataTable>
      </section>
    </div>
  </div>
</template>
