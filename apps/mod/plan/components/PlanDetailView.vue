<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';
import { canDeleteStatus, canEditStatus, canSubmitStatus } from './planStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul modul untuk breadcrumb. */
  moduleTitle: { type: String, default: '' },
  /** Detail paket dari plan_get (termasuk `approval`). */
  row: { type: Object, required: true },
  /** Sedang menjalankan aksi (kirim/hapus). */
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'edit', 'submit', 'delete']);

// ============================================================
// COMPOSABLES
// ============================================================
// RBAC modul ini + formatter tampilan
const { can } = useRbac(props.moduleId);
const { formatDate, formatRupiah } = useUtils();

// ============================================================
// COMPUTED
// ============================================================
/** Status paket saat ini. */
const status = computed(() => String(props.row.plan_item_status ?? ''));
/** Izin tombol menurut status + hak akses. */
const showEdit = computed(() => can('plan_update') && canEditStatus(status.value));
const showSubmit = computed(() => can('plan_submit') && canSubmitStatus(status.value));
const showDelete = computed(() => can('plan_delete') && canDeleteStatus(status.value));

/** Pagu yang sudah dipakai permintaan pengadaan. */
const terpakai = computed(() => Number(props.row.plan_item_pagu ?? 0) - Number(props.row.plan_item_saldo ?? 0));

/** Catatan approver terakhir bila paket dikembalikan atau ditolak. */
const catatanApprover = computed(() => {
  if (status.value !== 'dikembalikan' && status.value !== 'ditolak') return '';
  const steps = props.row.approval?.steps ?? [];
  const last = [...steps].reverse().find((s) => s.catatan && (s.status === 'dikembalikan' || s.status === 'ditolak'));
  return last ? `${last.approver_nama || 'Approver'}: ${last.catatan}` : '';
});

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Tanggal atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}
</script>

<template>
  <div class="drc-list-root">
    <div class="drc-shell">
      <!-- ── Header detail: kembali + breadcrumb + aksi ── -->
      <header class="drc-shell-header">
        <div class="drc-shell-header-text min-w-0">
          <div class="pl-topbar">
            <Button
              label="Kembali"
              icon="pi pi-arrow-left"
              severity="secondary"
              outlined
              size="small"
              @click="emit('back')"
            />
            <nav class="pl-breadcrumb" aria-label="Breadcrumb">
              <button type="button" class="pl-crumb-link" @click="emit('back')">{{ moduleTitle }}</button>
              <span aria-hidden="true">/</span>
              <span class="pl-crumb-current">Detail paket</span>
            </nav>
          </div>
        </div>
        <div class="drc-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" severity="secondary" outlined size="small" @click="emit('edit')" />
          <Button
            v-if="showSubmit"
            :label="status === 'dikembalikan' ? 'Ajukan ulang' : 'Kirim approval'"
            icon="pi pi-send"
            size="small"
            :loading="busy"
            @click="emit('submit')"
          />
          <Button v-if="showDelete" label="Hapus" icon="pi pi-trash" severity="danger" outlined size="small" @click="emit('delete')" />
        </div>
      </header>

      <!-- ── Body ── -->
      <div class="drc-shell-body drc-shell-body--scroll">
        <section class="drc-card pl-hero">
          <div class="pl-hero-main">
            <h2 class="pl-hero-title">{{ row.plan_item_nama }}</h2>
            <p class="pl-hero-sub">
              {{ row.plan_item_unit || 'Unit belum diisi' }} · Tahun {{ row.plan_tahun }}
            </p>
            <RefStatusTag :status="status" />
          </div>
          <div class="pl-hero-stats">
            <div>
              <span class="pl-stat-label">Pagu</span>
              <strong class="pl-stat-value">{{ money(row.plan_item_pagu) }}</strong>
            </div>
            <div>
              <span class="pl-stat-label">Saldo</span>
              <strong class="pl-stat-value">{{ money(row.plan_item_saldo) }}</strong>
            </div>
            <div>
              <span class="pl-stat-label">Terpakai</span>
              <strong class="pl-stat-value">{{ money(terpakai) }}</strong>
            </div>
          </div>
        </section>

        <Message v-if="catatanApprover" severity="warn" :closable="false">
          {{ status === 'ditolak' ? 'Paket ditolak.' : 'Paket dikembalikan untuk revisi.' }} {{ catatanApprover }}
        </Message>
        <Message v-else-if="status === 'menunggu_approval'" severity="info" :closable="false">
          Paket sedang menunggu persetujuan dan tidak dapat diubah sampai ada keputusan.
        </Message>

        <div class="pl-detail-grid">
          <section class="drc-card pl-block">
            <h3 class="pl-block-title">Informasi paket</h3>
            <dl class="pl-dl">
              <dt>Jenis pengadaan</dt><dd>{{ row.jenis_pengadaan_nama || '—' }}</dd>
              <dt>Metode</dt><dd>{{ row.metode_nama || '—' }}</dd>
              <dt>Sumber anggaran</dt><dd>{{ row.plan_item_sumber_anggaran || '—' }}</dd>
              <dt>Penanggung jawab</dt><dd>{{ row.plan_item_pic || '—' }}</dd>
              <dt>Target mulai pengadaan</dt><dd>{{ tgl(row.plan_item_tgl_mulai_pengadaan) }}</dd>
              <dt>Target kontrak</dt><dd>{{ tgl(row.plan_item_tgl_target_kontrak) }}</dd>
            </dl>
            <template v-if="row.plan_item_uraian">
              <h4 class="pl-block-sub">Uraian</h4>
              <p class="pl-text">{{ row.plan_item_uraian }}</p>
            </template>
            <template v-if="row.plan_item_catatan">
              <h4 class="pl-block-sub">Catatan</h4>
              <p class="pl-text">{{ row.plan_item_catatan }}</p>
            </template>
          </section>

          <section class="drc-card pl-block">
            <h3 class="pl-block-title">Riwayat persetujuan</h3>
            <ApprovalTimeline :approval="row.approval" />
          </section>
        </div>
      </div>
    </div>
  </div>
</template>
