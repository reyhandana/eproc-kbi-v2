<script setup>
/**
 * Timeline persetujuan request: satu baris per langkah (ikon status, pil, approver, waktu, catatan).
 */
import { useUtils } from '@/composables/useUtils';
import UserAvatar from './UserAvatar.vue';

defineProps({
  /** Hasil approval dari request_get: { status, alur_nama, steps: [...] }. */
  approval: { type: Object, default: null },
});

const { formatDate } = useUtils();

/** Label status langkah. */
const STEP_LABEL = {
  diajukan: 'Diajukan',
  menunggu: 'Menunggu',
  tertunda: 'Belum giliran',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
  dilewati: 'Dilewati',
};

/** Nada warna per status langkah. */
const STEP_TONE = {
  diajukan: 'active',
  menunggu: 'warn',
  tertunda: 'inactive',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'danger',
  dilewati: 'inactive',
};

/** Ikon status langkah pada lingkaran. */
const STEP_ICON = {
  diajukan: 'pi pi-check',
  menunggu: 'pi pi-clock',
  tertunda: 'pi pi-minus',
  disetujui: 'pi pi-check',
  ditolak: 'pi pi-times',
  dikembalikan: 'pi pi-replay',
  dilewati: 'pi pi-minus',
};
</script>

<template>
  <div class="ap-timeline">
    <p v-if="approval?.alur_nama" class="ap-timeline-alur">Alur: {{ approval.alur_nama }}</p>
    <p v-if="!approval?.steps?.length" class="ap-timeline-empty">
      Belum ada riwayat persetujuan. Ajukan request untuk memulai persetujuan.
    </p>
    <ol v-else class="ap-timeline-list">
      <li v-for="s in approval.steps" :key="s.approval_tugas_id" class="ap-timeline-item">
        <span class="ap-dot" :class="`ap-dot--${STEP_TONE[s.status] || 'inactive'}`" aria-hidden="true">
          <i :class="STEP_ICON[s.status] || 'pi pi-minus'"></i>
        </span>
        <div class="ap-timeline-body">
          <div class="ap-timeline-head">
            <strong>{{ s.langkah || `Langkah ${s.urutan}` }}</strong>
            <span class="drc-status-tag" :class="`drc-status-tag--${STEP_TONE[s.status] || 'inactive'}`">
              {{ STEP_LABEL[s.status] || s.status }}
            </span>
          </div>
          <div class="ap-timeline-who">
            <UserAvatar :name="s.approver_nama || s.approver_user_id" size="md" />
            <div>
              <span class="ap-timeline-name">{{ s.approver_nama || s.approver_user_id }}</span>
              <span v-if="s.approver_jabatan_nama" class="ap-timeline-jabatan">{{ s.approver_jabatan_nama }}</span>
              <span v-if="s.diputuskan_pada" class="ap-timeline-meta">{{ formatDate(s.diputuskan_pada, 'HARI_DMY_JAM') }}</span>
            </div>
          </div>
          <div v-if="s.catatan" class="ap-timeline-note">“{{ s.catatan }}”</div>
        </div>
      </li>
    </ol>
  </div>
</template>
