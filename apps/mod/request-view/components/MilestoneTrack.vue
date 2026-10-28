<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed } from 'vue';
import { useUtils } from '@/composables/useUtils';
import { REQUEST_MILESTONE_STEPS, milestoneStepStates } from '../requestMilestone.ts';

// ============================================================
// PROPS
// ============================================================
const props = defineProps({
  /** Indeks tahap aktif (0–5). */
  activeIndex: { type: Number, default: 1 },
  /** Tanggal ISO per tahap (selaras REQUEST_MILESTONE_STEPS). */
  dates: { type: Array, default: () => [] },
  /** PR punya ikatan paket RUP (tahap Rencana Pengadaan). */
  hasRencanaPlan: { type: Boolean, default: false },
  /** Target View per tahap (selaras REQUEST_MILESTONE_STEPS), null bila belum ada. */
  views: { type: Array, default: () => [] },
});

const emit = defineEmits(['view']);

// ============================================================
// COMPOSABLES
// ============================================================
const { formatDate } = useUtils();

// ============================================================
// COMPUTED
// ============================================================
/** Baris milestone + status visual + tautan View. */
const rows = computed(() => {
  const states = milestoneStepStates(props.activeIndex);
  const rawDates = Array.isArray(props.dates) ? props.dates : [];
  const views = Array.isArray(props.views) ? props.views : [];
  return REQUEST_MILESTONE_STEPS.map((step, i) => {
    const state = states[i];
    const raw = rawDates[i];
    const showDate = (state === 'done' || state === 'active') && raw;
    const emptyRencana = step.id === 'rencana' && !props.hasRencanaPlan;
    const viewTarget = views[i] || null;
    const showView = Boolean(viewTarget) && (state === 'done' || state === 'active');
    return {
      ...step,
      state,
      dateLabel: showDate ? formatDate(raw, 'DM3Y') : '',
      emptyHint: emptyRencana ? 'Tidak ada.' : '',
      viewTarget: showView ? viewTarget : null,
    };
  });
});

// ============================================================
// HANDLERS
// ============================================================
/** Buka target View tahap yang sudah ada. */
function openView(row) {
  if (!row?.viewTarget) return;
  emit('view', row.viewTarget);
}
</script>

<template>
  <section class="pl-d-card rv-milestone-card" aria-label="Milestone pengadaan">
    <h2 class="pl-d-card-title"><i class="pi pi-flag" aria-hidden="true"></i>Milestone</h2>
    <ol class="rv-milestone-list">
      <li
        v-for="row in rows"
        :key="row.id"
        class="rv-milestone-item"
        :class="{
          'rv-milestone-item--done': row.state === 'done',
          'rv-milestone-item--active': row.state === 'active',
          'rv-milestone-item--upcoming': row.state === 'upcoming',
        }"
      >
        <span class="rv-milestone-dot" aria-hidden="true">
          <i v-if="row.state === 'done'" class="pi pi-check" />
          <i v-else-if="row.state === 'active'" class="pi pi-circle-fill" />
        </span>
        <span class="rv-milestone-row">
          <span class="rv-milestone-head">
            <span class="rv-milestone-label">{{ row.label }}</span>
            <button
              v-if="row.viewTarget"
              type="button"
              class="rv-milestone-view"
              @click="openView(row)"
            >
              View
            </button>
          </span>
          <span v-if="row.dateLabel" class="rv-milestone-date">{{ row.dateLabel }}</span>
          <span v-else-if="row.emptyHint" class="rv-milestone-empty">{{ row.emptyHint }}</span>
        </span>
      </li>
    </ol>
  </section>
</template>
