<script setup>
/**
 * Badge aktif / nonaktif untuk alur dan langkah (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';

const props = defineProps({
  /** 1 / true = aktif; lainnya nonaktif. */
  active: { type: [Number, Boolean, String], default: 1 },
});

/** True bila status dianggap aktif. */
const isActive = computed(() => props.active === true || Number(props.active) === 1);
</script>

<template>
  <span class="drc-status-tag" :class="isActive ? 'drc-status-tag--active' : 'drc-status-tag--inactive'">
    {{ isActive ? 'Aktif' : 'Nonaktif' }}
  </span>
</template>
