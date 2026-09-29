<script setup>
/**
 * Timeline persetujuan paket RUP: satu baris per langkah (approver, status, catatan, waktu).
 */
import { useUtils } from '@/composables/useUtils';

defineProps({
  /** Hasil approval dari plan_get: { status, alur_nama, steps: [...] }. */
  approval: { type: Object, default: null },
});

const { formatDate } = useUtils();

/** Label status langkah. */
const STEP_LABEL = {
  menunggu: 'Menunggu',
  tertunda: 'Belum giliran',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Dikembalikan',
  dilewati: 'Dilewati',
};

/** Nada warna titik timeline. */
const STEP_TONE = {
  menunggu: 'warn',
  tertunda: 'inactive',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'info',
  dilewati: 'inactive',
};
</script>

<template>
  <div class="ap-timeline">
    <p v-if="approval?.alur_nama" class="ap-timeline-alur">Alur: {{ approval.alur_nama }}</p>
    <p v-if="!approval?.steps?.length" class="ap-timeline-empty">
      Belum ada riwayat persetujuan. Ajukan paket untuk memulai persetujuan.
    </p>
    <ol v-else class="ap-timeline-list">
      <li v-for="s in approval.steps" :key="s.approval_tugas_id" class="ap-timeline-item">
        <span class="ap-dot" :class="`ap-dot--${STEP_TONE[s.status] || 'inactive'}`" aria-hidden="true"></span>
        <div class="ap-timeline-body">
          <div class="ap-timeline-head">
            <strong>{{ s.langkah || `Langkah ${s.urutan}` }}</strong>
            <span class="drc-status-tag" :class="`drc-status-tag--${STEP_TONE[s.status] || 'inactive'}`">
              {{ STEP_LABEL[s.status] || s.status }}
            </span>
          </div>
          <div class="ap-timeline-meta">
            {{ s.approver_nama || s.approver_user_id }}
            <template v-if="s.diputuskan_pada"> · {{ formatDate(s.diputuskan_pada, 'HARI_DMY_JAM') }}</template>
          </div>
          <div v-if="s.catatan" class="ap-timeline-note">"{{ s.catatan }}"</div>
        </div>
      </li>
    </ol>
  </div>
</template>
