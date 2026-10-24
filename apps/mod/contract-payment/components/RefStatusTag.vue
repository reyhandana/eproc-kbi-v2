<script setup>
/**
 * Pil status termin, tagihan, atau pembayaran.
 */
import { computed } from 'vue';
import {
  INVOICE_ICON,
  INVOICE_LABEL,
  INVOICE_TONE,
  PAYMENT_ICON,
  PAYMENT_LABEL,
  PAYMENT_TONE,
  TERM_ICON,
  TERM_LABEL,
  TERM_TONE,
} from './paymentStatus.js';

const props = defineProps({
  /** Nilai status mentah. */
  status: { type: [String, null], default: null },
  /** term, invoice, atau payment. */
  kind: { type: String, default: 'term' },
});

/** Peta label, nada, dan ikon sesuai jenis. */
const pack = computed(() => {
  if (props.kind === 'invoice') return { label: INVOICE_LABEL, tone: INVOICE_TONE, icon: INVOICE_ICON };
  if (props.kind === 'payment') return { label: PAYMENT_LABEL, tone: PAYMENT_TONE, icon: PAYMENT_ICON };
  return { label: TERM_LABEL, tone: TERM_TONE, icon: TERM_ICON };
});
</script>

<template>
  <span v-if="status" class="cpm-status-tag" :class="`cpm-status-tag--${pack.tone[status] || 'inactive'}`">
    <i :class="pack.icon[status] || 'pi pi-circle'" aria-hidden="true"></i>{{ pack.label[status] || status }}
  </span>
  <span v-else>—</span>
</template>
