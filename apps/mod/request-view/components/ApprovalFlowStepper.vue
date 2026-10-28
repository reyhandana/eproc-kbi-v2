<script setup>
/**
 * Stepper horizontal alur persetujuan (mockup detail PR).
 */
import { computed } from 'vue';

const props = defineProps({
  /** Hasil approval dari request_get: { status, alur_nama, steps: [...] }. */
  approval: { type: Object, default: null },
});

/** Label status langkah. */
const STEP_LABEL = {
  diajukan: 'Diajukan',
  menunggu: 'Menunggu',
  tertunda: 'Menunggu',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
  dilewati: 'Dilewati',
};

/** Nada visual per status langkah. */
const STEP_TONE = {
  diajukan: 'done',
  menunggu: 'current',
  tertunda: 'pending',
  disetujui: 'done',
  ditolak: 'danger',
  dikembalikan: 'danger',
  dilewati: 'pending',
};

/** Langkah alur berurutan. */
const steps = computed(() => (Array.isArray(props.approval?.steps) ? props.approval.steps : []));
</script>

<template>
  <div class="rv-flow">
    <p v-if="approval?.alur_nama" class="rv-flow-alur">{{ approval.alur_nama }}</p>
    <p v-if="!steps.length" class="rv-flow-empty">
      Belum ada alur persetujuan. Ajukan request untuk memulai.
    </p>
    <ol v-else class="rv-flow-steps">
      <li
        v-for="(s, i) in steps"
        :key="s.approval_tugas_id || i"
        class="rv-flow-step"
        :class="`rv-flow-step--${STEP_TONE[s.status] || 'pending'}`"
      >
        <div class="rv-flow-node" aria-hidden="true">
          <span class="rv-flow-dot">
            <i v-if="s.status === 'disetujui' || s.status === 'diajukan'" class="pi pi-check" />
            <i v-else-if="s.status === 'ditolak'" class="pi pi-times" />
            <i v-else-if="s.status === 'dikembalikan'" class="pi pi-replay" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <span v-if="i < steps.length - 1" class="rv-flow-line" />
        </div>
        <div class="rv-flow-body">
          <strong class="rv-flow-title">{{ s.langkah || `Langkah ${s.urutan || i + 1}` }}</strong>
          <span class="rv-flow-status">{{ STEP_LABEL[s.status] || s.status }}</span>
          <span v-if="s.approver_nama" class="rv-flow-who">{{ s.approver_nama }}</span>
        </div>
      </li>
    </ol>
  </div>
</template>
